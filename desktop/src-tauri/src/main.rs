// DA-0 supervisor only. Repository operations remain in the JS prototype until
// a final native ownership implementation is validated under ADR 007.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
mod auth;
mod credentials;
mod legacy_data;
mod memory;
mod problem_view;
mod lifecycle;
use lifecycle::Lifecycle;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

/// A console program (node.exe, taskkill) started from this GUI-subsystem app would
/// otherwise get its own visible console window on Windows; its children inherit
/// the hidden console.
fn console_hidden(command: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// The engine's stdin carries "shutdown" and the answers to its credential requests.
type EngineInput = Arc<Mutex<Option<ChildStdin>>>;
struct Supervisor(Mutex<Option<Child>>, EngineInput);
impl Supervisor {
    fn stop(&self) {
        if let Ok(mut guard) = self.0.lock() {
            if let Some(mut child) = guard.take() {
                if let Some(mut stdin) = self.1.lock().ok().and_then(|mut input| input.take()) {
                    let _ = stdin.write_all(b"shutdown\n");
                }
                let deadline = Instant::now() + Duration::from_secs(8);
                loop {
                    if matches!(child.try_wait(), Ok(Some(_))) {
                        break;
                    }
                    if Instant::now() > deadline {
                        #[cfg(windows)]
                        {
                            let _ = console_hidden(&mut Command::new("taskkill"))
                                .args(["/PID", &child.id().to_string(), "/T", "/F"])
                                .status();
                        }
                        let _ = child.kill();
                        let _ = child.wait();
                        break;
                    }
                    thread::sleep(Duration::from_millis(30));
                }
            }
        }
    }
}
impl Drop for Supervisor {
    fn drop(&mut self) {
        self.stop();
    }
}

fn environment_path(name: &str, fallback: PathBuf) -> PathBuf {
    std::env::var_os(name)
        .map(PathBuf::from)
        .unwrap_or(fallback)
}
/// Which program and code to run. The installed app ignores the environment: whoever started it could otherwise name
/// a program of their own, and that program could ask this process for the GitHub token without a keychain dialog.
fn development_path(name: &str, fallback: PathBuf) -> PathBuf {
    if cfg!(debug_assertions) { environment_path(name, fallback) } else { fallback }
}
/// Node reads these before any of our code and would load what they name.
fn bundled_node(node: &Path) -> Command {
    let mut command = Command::new(node);
    for name in ["NODE_OPTIONS", "NODE_PATH", "NODE_REPL_EXTERNAL_MODULE", "NODE_V8_COVERAGE"] {
        command.env_remove(name);
    }
    command
}
/// Answers one engine request {"type":"credential-request","id","key"} from the in-memory store,
/// so the keychain is read once per session by this process instead of once per engine fetch.
fn answer_credential(input: &EngineInput, request: &serde_json::Value) {
    let Some(id) = request["id"].as_u64() else { return };
    let key = request["key"].as_str().filter(|key| credentials::KEYS.contains(key));
    // Git asks for "github": the token may need a refresh first (this thread only answers requests).
    let answer = key.map(|key| match key {
        "github" => tauri::async_runtime::block_on(auth::access_token()),
        key => credentials::get(key, false).map_err(|_| "unavailable".into()),
    });
    let reply = match answer {
        Some(Ok(value)) => serde_json::json!({"type":"credential","id":id,"value":value}),
        _ => serde_json::json!({"type":"credential","id":id,"error":true}),
    };
    if let Ok(mut guard) = input.lock() {
        if let Some(stdin) = guard.as_mut() {
            let _ = writeln!(stdin, "{reply}").and_then(|()| stdin.flush());
        }
    }
}
fn bootstrap(
    node: &Path,
    script: &Path,
    root: &Path,
    data: &Path,
) -> Result<(Child, EngineInput, String), Box<dyn std::error::Error>> {
    let mut child = console_hidden(&mut bundled_node(node))
        .arg(script)
        .env("DESKTOP_SPIKE_ROOT", root)
        .env("DESKTOP_APP_DATA", data)
        .env("DESKTOP_CREDENTIAL_CHANNEL", "stdio")
        .env(
            "DESKTOP_PACKAGED",
            if cfg!(debug_assertions) { "0" } else { "1" },
        )
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let stdout = child.stdout.take().ok_or("prototype stdout unavailable")?;
    let input: EngineInput = Arc::new(Mutex::new(child.stdin.take()));
    let (send, recv) = mpsc::channel();
    // Requests are answered on their own thread: a first read can wait on the approval dialog, and the
    // reader must keep draining the engine's stdout meanwhile.
    let (requests, queue) = mpsc::channel::<serde_json::Value>();
    let answers = input.clone();
    thread::spawn(move || {
        for request in queue {
            answer_credential(&answers, &request);
        }
    });
    thread::spawn(move || {
        let mut ready = Some(send);
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.len() > 65536 {
                continue;
            }
            let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
            match value["type"].as_str() {
                Some("ready") => {
                    if let Some(send) = ready.take() {
                        let _ = send.send(value["url"].as_str().unwrap_or("").to_owned());
                    }
                }
                Some("credential-request") => {
                    let _ = requests.send(value);
                }
                _ => {}
            }
        }
    });
    match recv.recv_timeout(Duration::from_secs(30)) {
        Ok(url) => Ok((child, input, url)),
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            Err(Box::new(error))
        }
    }
}
fn credential_smoke() -> Result<(), Box<dyn std::error::Error>> {
    if !cfg!(any(target_os = "macos", target_os = "windows")) {
        return Err("OS credential store unsupported".into());
    }
    let id = format!(
        "aldy-smoke-{}-{:?}",
        std::process::id(),
        std::time::SystemTime::now()
    );
    let entry = keyring::Entry::new(credentials::SERVICE, &id)?;
    entry.set_password("authored-credential-fixture")?;
    let result = (|| -> Result<(), Box<dyn std::error::Error>> {
        if entry.get_password()? != "authored-credential-fixture" {
            return Err("credential mismatch".into());
        }
        entry.delete_credential()?;
        if !matches!(entry.get_password(), Err(keyring::Error::NoEntry)) {
            return Err("credential delete mismatch".into());
        }
        Ok(())
    })();
    let _ = entry.delete_credential();
    result
}
fn copy_existing(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
) -> Result<bool, Box<dyn std::error::Error>> {
    let (_, root, node, data) = candidate_paths(app)?;
    if app.state::<Lifecycle>().is_stopping() {
        return Ok(false);
    }
    let file = app
        .dialog()
        .file()
        .set_parent(window)
        .set_title("기존 학습 SQLite 선택")
        .add_filter("SQLite", &["sqlite3", "sqlite", "db"])
        .blocking_pick_file();
    if app.state::<Lifecycle>().is_stopping() {
        return Ok(false);
    }
    let Some(file) = file else { return Ok(false) };
    let path = file
        .into_path()
        .map_err(|_| "local database path required")?;
    let confirmed = app
        .dialog()
        .message("선택한 기록을 앱 데이터 폴더에 복사합니다. 원본 파일은 보존됩니다.")
        .title("학습 기록 복사 확인")
        .parent(window)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "복사".into(),
            "취소".into(),
        ))
        .blocking_show();
    if !confirmed || app.state::<Lifecycle>().is_stopping() {
        return Ok(false);
    }
    let mut child = console_hidden(&mut bundled_node(&node))
        .arg(root.join("desktop/import.mjs"))
        .arg("--source")
        .arg(path)
        .arg("--app-data")
        .arg(data)
        .arg("--confirm")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        if let Some(status) = child.try_wait()? {
            if !status.success() {
                return Err("learner copy failed".into());
            }
            return Ok(!app.state::<Lifecycle>().is_stopping());
        }
        if app.state::<Lifecycle>().is_stopping() || Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err("learner copy cancelled or timed out".into());
        }
        thread::sleep(Duration::from_millis(30));
    }
}
#[tauri::command]
async fn first_run_choose(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    choice: String,
) -> Result<bool, String> {
    if window.label() != "onboarding" || !matches!(choice.as_str(), "new" | "copy" | "cancel") {
        return Err("invalid startup request".into());
    }
    if choice == "cancel" {
        app.state::<Lifecycle>().stop();
        app.exit(0);
        return Ok(false);
    }
    app.state::<Lifecycle>().begin().map_err(str::to_owned)?;
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<bool, String> {
        if choice == "copy"
            && !copy_existing(&handle, &window).map_err(|_| "learner copy failed")?
        {
            return Ok(false);
        }
        if handle.state::<Lifecycle>().is_stopping() {
            return Ok(false);
        }
        launch(&handle).map_err(|_| "startup failed")?;
        if handle.state::<Lifecycle>().is_stopping() {
            if let Some(supervisor) = handle.try_state::<Supervisor>() {
                supervisor.stop();
            }
            return Ok(false);
        }
        // Destroy bypasses a user CloseRequested event: the new main window now owns the app.
        window
            .destroy()
            .map_err(|_| "could not close startup window")?;
        Ok(true)
    })
    .await
    .map_err(|_| "startup worker failed".to_owned());
    app.state::<Lifecycle>().finish();
    result?
}
/// Repository folders come from a native picker so learners never type absolute paths.
#[tauri::command]
async fn pick_folder(app: tauri::AppHandle, window: tauri::Webview) -> Result<Option<String>, String> {
    if window.label() != "main" {
        return Err("unsupported window".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window.window())
            .set_title("폴더 선택")
            .blocking_pick_folder()
            .and_then(|folder| folder.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| "folder picker failed".to_owned())
}
// Keep native traffic lights and the standard content inset. A transparent native
// title bar reveals the window's neutral surface; this is not an HTML toolbar.
#[tauri::command]
fn set_appearance(window: tauri::Webview, appearance: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("unsupported window".into());
    }
    let theme = match appearance.as_str() {
        "system" => None,
        "light" => Some(tauri::Theme::Light),
        "dark" => Some(tauri::Theme::Dark),
        _ => return Err("invalid appearance".into()),
    };
    let window = window.window();
    window.set_theme(theme).map_err(|e| e.to_string())?;
    let dark = matches!(
        theme.or_else(|| window.theme().ok()),
        Some(tauri::Theme::Dark)
    );
    window
        .set_background_color(Some(if dark {
            tauri::window::Color(38, 38, 40, 255)
        } else {
            tauri::window::Color(229, 229, 229, 255)
        }))
        .map_err(|e| e.to_string())?;
    if std::env::var("DESKTOP_SPIKE_SMOKE").ok().as_deref() == Some("1") {
        println!(
            "{}",
            serde_json::json!({"type":"appearance-applied","mode":appearance,"dark":dark})
        );
    }
    Ok(())
}

fn native_window_chrome<'a, M: Manager<tauri::Wry>>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, M>,
) -> WebviewWindowBuilder<'a, tauri::Wry, M> {
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Transparent);
    builder
}

/// Main window only: on macOS the web content extends under the title bar (traffic lights stay native); the shell
/// draws its status bar there (connected platform accounts) and marks it as the drag region.
fn main_window_chrome<'a, M: Manager<tauri::Wry>>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, M>,
) -> WebviewWindowBuilder<'a, tauri::Wry, M> {
    #[cfg(target_os = "macos")]
    let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let builder = native_window_chrome(builder);
    builder
}

fn show_onboarding(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    app.add_capability(
        tauri::ipc::CapabilityBuilder::new("startup-local-only")
            .window("onboarding")
            .local(true)
            .permission("allow-first-run-choose"),
    )?;
    native_window_chrome(WebviewWindowBuilder::new(
        app,
        "onboarding",
        WebviewUrl::App("onboarding.html".into()),
    ))
    .title("ALDY · 학습 기록 시작")
    .inner_size(510.0, 470.0)
    .resizable(false)
    .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost"))
    .on_page_load(|window, payload| {
        if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
            println!(
                "{}",
                serde_json::json!({"type":"onboarding-ready","pid":std::process::id()})
            );
            match std::env::var("DESKTOP_ONBOARDING_SMOKE").ok().as_deref() {
                Some("close") => {
                    let _ = window.close();
                }
                Some("cancel") => {
                    let _ = window.eval("document.getElementById('cancel').click()");
                }
                Some("new") => {
                    let _ = window.eval("document.getElementById('new').click()");
                }
                _ => {}
            }
        }
    })
    .build()?;
    Ok(())
}
fn candidate_paths(
    app: &tauri::AppHandle,
) -> Result<(PathBuf, PathBuf, PathBuf, PathBuf), Box<dyn std::error::Error>> {
    let resources = app.path().resource_dir()?;
    let root = development_path(
        "DESKTOP_SPIKE_ROOT",
        if cfg!(debug_assertions) {
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
        } else {
            resources.join("prototype")
        },
    );
    let node = development_path(
        "DESKTOP_SPIKE_NODE",
        resources
            .join("runtime-node")
            .join(if cfg!(windows) { "node.exe" } else { "node" }),
    );
    let data = environment_path("DESKTOP_APP_DATA", app_data(app)?);
    Ok((resources, root, node, data))
}
/// The app data folder; data from the pre-0.1.0 identifier is copied over on first use.
fn app_data(app: &tauri::AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    let data = app.path().app_data_dir()?;
    legacy_data::migrate(&data)?;
    Ok(data)
}
fn external_link_allowed(url: &url::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some(
                "github.com"
                    | "leetcode.com"
                    | "www.leetcode.com"
                    | "codeforces.com"
                    | "www.codeforces.com"
                    | "atcoder.jp"
                    | "www.acmicpc.net"
                    | "acmicpc.net"
                    | "solved.ac"
                    | "backstage.solved.ac"
                    | "hun-bot.dev"
                    | "aldy.hun-bot.dev"
            )
        )
}
fn open_external(url: &url::Url) -> bool {
    if !external_link_allowed(url) {
        return false;
    }
    #[cfg(target_os = "macos")]
    let opened = Command::new("open").arg(url.as_str()).spawn().is_ok();
    #[cfg(windows)]
    let opened = Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url.as_str()])
        .spawn()
        .is_ok();
    #[cfg(not(any(target_os = "macos", windows)))]
    let opened = false;
    opened
}
/// A link the learner clicked in the main window: a Baekjoon problem goes to the main page,
/// which opens it in the problem pane (display only, see problem_view.rs); other allowlisted
/// links go to the OS browser.
fn open_link(app: &tauri::AppHandle, url: &url::Url) {
    if let Some(problem) = problem_view::problem_url(url) {
        let detail = serde_json::to_string(problem.as_str()).unwrap_or_default();
        let shown = app.get_webview("main").is_some_and(|main| {
            main.eval(format!("window.dispatchEvent(new CustomEvent('aldy:problem-link',{{detail:{detail}}}))")).is_ok()
        });
        if !shown {
            let _ = open_external(&problem);
        }
        return;
    }
    let _ = open_external(url);
}
fn launch(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    if app.state::<Lifecycle>().is_stopping() {
        return Err("application is closing".into());
    }
    let resources = app.path().resource_dir()?;
    let root = development_path(
        "DESKTOP_SPIKE_ROOT",
        if cfg!(debug_assertions) {
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
        } else {
            resources.join("prototype")
        },
    );
    let node = development_path(
        "DESKTOP_SPIKE_NODE",
        resources
            .join("runtime-node")
            .join(if cfg!(windows) { "node.exe" } else { "node" }),
    );
    let script = if cfg!(debug_assertions) {
        root.join("desktop/runtime/bootstrap.mjs")
    } else {
        resources.join("runtime/bootstrap.mjs")
    };
    let data = environment_path("DESKTOP_APP_DATA", app_data(app)?);
    if !cfg!(debug_assertions) {
        if std::env::var_os("DESKTOP_CATALOG_ROOT").is_none() {
            std::env::set_var("DESKTOP_CATALOG_ROOT", resources.join("datasets"));
        }
        if std::env::var_os("DESKTOP_COMPANY_ROOT").is_none() {
            std::env::set_var("DESKTOP_COMPANY_ROOT", resources.join("datasets"));
        }
    }
    let (child, input, address) = bootstrap(&node, &script, &root, &data)?;
    let adapter_pid = child.id();
    if app.state::<Lifecycle>().is_stopping() {
        Supervisor(Mutex::new(Some(child)), input).stop();
        return Err("application is closing".into());
    }
    let supervisor = Supervisor(Mutex::new(Some(child)), input);
    let url = url::Url::parse(&address)?;
    if url.scheme() != "http" || url.host_str() != Some("127.0.0.1") {
        supervisor.stop();
        return Err("invalid prototype URL".into());
    }
    let origin = url.origin();
    // Without the key that opens the first page.
    let ready_address = origin.ascii_serialization();
    let handle = app.clone();
    let (links, new_window_links) = (app.clone(), app.clone());
    app.manage(supervisor);
    app.manage(auth::AuthState::new(origin.ascii_serialization()));
    app.add_capability(
        tauri::ipc::CapabilityBuilder::new("native-auth-only")
            .window("main")
            .local(false)
            .remote(format!("{}/*", origin.ascii_serialization()))
            .permission("allow-auth-begin")
            .permission("allow-auth-complete")
            .permission("allow-auth-status")
            .permission("allow-auth-sign-out")
            .permission("allow-smoke-probe")
            .permission("allow-set-appearance")
            .permission("allow-pick-folder")
            .permission("allow-github-repositories")
            .permission("allow-solvedac-key-status")
            .permission("allow-solvedac-key-save")
            .permission("allow-solvedac-key-delete")
            .permission("allow-app-memory")
            .permission("allow-problem-view-show")
            .permission("allow-problem-view-bounds")
            .permission("allow-problem-view-close")
            .permission("allow-problem-view-browser")
            .permission("core:window:allow-start-dragging")
            .permission("core:window:allow-internal-toggle-maximize"),
    )?;
    let (width, height) = main_window_size(app);
    main_window_chrome(WebviewWindowBuilder::new(app,"main",WebviewUrl::External(url))).title("ALDY — Algorithm Daily")
            .inner_size(width,height).center().on_new_window(move |url,_| {
                open_link(&new_window_links,&url);
                tauri::webview::NewWindowResponse::Deny
            }).initialization_script(String::from("if(window===window.top){const invoke=window.__TAURI_INTERNALS__.invoke;document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>invoke('smoke_probe',{input:{title:document.title,bridge:typeof window.algorithmNativeAuth==='object',signin_disabled:document.querySelector('#github-sign-in')?.disabled??true,auth_status:document.querySelector('#github-status')?.textContent??''}}).catch(()=>{}),300));Object.defineProperty(window,'algorithmNativeAuth',{value:Object.freeze({begin:input=>invoke('auth_begin',{input}),complete:input=>invoke('auth_complete',{input}),status:(input={})=>invoke('auth_status',input),signOut:()=>invoke('auth_sign_out'),appearance:appearance=>invoke('set_appearance',{appearance}),pickFolder:()=>invoke('pick_folder'),githubRepositories:()=>invoke('github_repositories'),solvedacKeyStatus:()=>invoke('solvedac_key_status'),solvedacKeySave:(clientId,clientSecret)=>invoke('solvedac_key_save',{clientId,clientSecret}),solvedacKeyDelete:()=>invoke('solvedac_key_delete'),appMemory:()=>invoke('app_memory'),problemViewShow:(url,bounds)=>invoke('problem_view_show',{url,bounds}),problemViewBounds:bounds=>invoke('problem_view_bounds',{bounds}),problemViewClose:()=>invoke('problem_view_close'),problemViewBrowser:url=>invoke('problem_view_browser',{url}),githubClientId:")+&serde_json::to_string(&option_env!("ALDY_GITHUB_CLIENT_ID")).unwrap()+"})});}").on_page_load(move |_,payload| {
                if matches!(payload.event(),tauri::webview::PageLoadEvent::Finished) {
                    close_splash(&handle);
                    // Smoke only: once startup dialogs are up, close them and open a problem link the way a click does.
                    if let Some(link) = std::env::var("DESKTOP_PROBLEM_SMOKE").ok().and_then(|s| url::Url::parse(&s).ok()) {
                        let handle=handle.clone();
                        thread::spawn(move ||{
                            thread::sleep(Duration::from_secs(4));
                            if let Some(main)=handle.get_webview("main") {let _=main.eval("document.querySelectorAll('dialog[open]').forEach(d=>d.close())");}
                            open_link(&handle,&link);
                        });
                    }
                    println!("{}",serde_json::json!({"type":"shell-ready","candidate":"tauri","shell_pid":std::process::id(),"adapter_pid":adapter_pid,"url":ready_address}));
                    if std::env::var("DESKTOP_SPIKE_SMOKE").ok().as_deref()==Some("1") || std::env::var("DESKTOP_ONBOARDING_SMOKE").ok().as_deref()==Some("new") {
                        let handle=handle.clone();thread::spawn(move ||{let hold=std::env::var("DESKTOP_SPIKE_HOLD_MS").ok().and_then(|s|s.parse::<u64>().ok()).unwrap_or(800).clamp(800,300000);thread::sleep(Duration::from_millis(hold));handle.exit(0);});
                    }
                }
            }).on_navigation(move |next| {
                // WebKit asks this handler before createWebView for target=_blank links, so
                // allowlisted external pages must be handed to the OS browser here.
                if next.origin()==origin {return true;}
                open_link(&links,next);
                false
            }).build()?;
    Ok(())
}
const SOLVEDAC_ENTRY: &str = "solvedac";
/// Whether a solved.ac client key is stored in the OS keychain (the secret never leaves the store here).
/// Keychain calls may wait on the macOS approval dialog: async commands on a blocking thread, so the
/// window never freezes (a sync Tauri command would run on the main thread).
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> keyring::Result<T> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "OS credential store unavailable".to_string())?
        .map_err(|_| "OS credential store unavailable".to_string())
}
#[tauri::command]
async fn solvedac_key_status(window: tauri::Webview) -> Result<bool, String> {
    problem_view::main_only(&window)?;
    blocking(|| credentials::get(SOLVEDAC_ENTRY, false).map(|value| value.is_some())).await
}
/// Stores the solved.ac client id + secret as one keychain entry; the engine reads it through --credential-read solvedac.
#[tauri::command]
async fn solvedac_key_save(window: tauri::Webview, client_id: String, client_secret: String) -> Result<(), String> {
    problem_view::main_only(&window)?;
    let (id, secret) = (client_id.trim(), client_secret.trim());
    let valid = |v: &str| !v.is_empty() && v.len() <= 512 && !v.chars().any(char::is_control);
    if !valid(id) || !valid(secret) { return Err("invalid solved.ac client key".into()); }
    let value = serde_json::json!({"id": id, "secret": secret}).to_string();
    blocking(move || credentials::set(SOLVEDAC_ENTRY, Some(&value))).await
}
#[tauri::command]
async fn solvedac_key_delete(window: tauri::Webview) -> Result<(), String> {
    problem_view::main_only(&window)?;
    blocking(|| credentials::set(SOLVEDAC_ENTRY, None)).await
}
/// Memory of this app (window process, Node engine, web content) for the status bar.
#[tauri::command]
fn app_memory(app: tauri::AppHandle, window: tauri::Webview) -> Result<memory::AppMemory, String> {
    problem_view::main_only(&window)?;
    let engine = app.try_state::<Supervisor>().and_then(|supervisor| {
        supervisor.0.lock().ok().and_then(|child| child.as_ref().map(Child::id))
    });
    Ok(memory::summarize(&memory::processes()?, std::process::id(), engine))
}
/// The main window fits the monitor work area (taskbar and dock excluded), so the status bar stays visible.
fn fit_window(work_width: f64, work_height: f64) -> (f64, f64) {
    let fit = |preferred: f64, available: f64| {
        if available.is_finite() && available > 0.0 {
            preferred.min((available * 0.94).floor())
        } else {
            preferred
        }
    };
    (fit(1440.0, work_width), fit(1000.0, work_height))
}
fn main_window_size(app: &tauri::AppHandle) -> (f64, f64) {
    match app.primary_monitor() {
        Ok(Some(monitor)) => {
            let scale = monitor.scale_factor();
            let area = monitor.work_area();
            fit_window(area.size.width as f64 / scale, area.size.height as f64 / scale)
        }
        _ => (1440.0, 1000.0),
    }
}
/// Shown while Node starts (several seconds on a cold start), so opening the app always shows a window.
fn show_splash(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    native_window_chrome(WebviewWindowBuilder::new(
        app,
        "splash",
        WebviewUrl::App("index.html".into()),
    ))
    .title("ALDY")
    .inner_size(360.0, 320.0)
    .resizable(false)
    .center()
    .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost"))
    .build()?;
    Ok(())
}
/// Destroy bypasses the CloseRequested handler, which would otherwise quit the app.
fn close_splash(app: &tauri::AppHandle) {
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.destroy();
    }
}
fn main() {
    if std::env::args().any(|arg| arg == "--credential-smoke") {
        match credential_smoke() {Ok(())=>println!("{{\"type\":\"credential-smoke\",\"candidate\":\"tauri\",\"write\":true,\"read\":true,\"delete\":true}}"),Err(_)=>{eprintln!("OS credential smoke failed");std::process::exit(1);}}
        return;
    }
    let app = tauri::Builder::default()
        .manage(Lifecycle::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            auth::auth_begin,
            auth::auth_complete,
            auth::auth_status,
            auth::auth_sign_out,
            auth::github_repositories,
            auth::smoke_probe,
            set_appearance,
            pick_folder,
            first_run_choose,
            solvedac_key_status,
            solvedac_key_save,
            solvedac_key_delete,
            app_memory,
            problem_view::problem_view_show,
            problem_view::problem_view_bounds,
            problem_view::problem_view_close,
            problem_view::problem_view_browser
        ])
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                window.state::<Lifecycle>().stop();
                window.app_handle().exit(0);
            }
        })
        .setup(|app| {
            let (_, _, _, data) = candidate_paths(app.handle())?;
            if !data.join("learner.sqlite3").exists()
                && std::env::var("DESKTOP_SPIKE_SMOKE").ok().as_deref() != Some("1")
            {
                show_onboarding(app.handle())
            } else {
                show_splash(app.handle())?;
                let handle = app.handle().clone();
                thread::spawn(move || {
                    if launch(&handle).is_err() && !handle.state::<Lifecycle>().is_stopping() {
                        close_splash(&handle);
                        handle
                            .dialog()
                            .message("ALDY를 시작하지 못했습니다. 앱을 다시 실행해 주세요.")
                            .title("ALDY")
                            .kind(MessageDialogKind::Error)
                            .blocking_show();
                        handle.exit(1);
                    }
                });
                Ok(())
            }
        })
        .build(tauri::generate_context!())
        .expect("DA-0 candidate setup failed");
    app.run(|handle, event| {
        if matches!(
            event,
            tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit
        ) {
            handle.state::<Lifecycle>().stop();
            if let Some(supervisor) = handle.try_state::<Supervisor>() {
                supervisor.stop();
            }
        }
    });
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn empty_supervisor_stops_idempotently() {
        let supervisor = Supervisor(Mutex::new(None), Arc::new(Mutex::new(None)));
        supervisor.stop();
        supervisor.stop();
    }
    #[test]
    fn explicit_path_preserves_special_characters() {
        let path = PathBuf::from("folder 한 # %/runtime-node/node");
        assert_eq!(environment_path("UNSET_DA0_TEST_PATH", path.clone()), path);
    }
    #[test]
    fn main_window_fits_small_screens() {
        assert_eq!(fit_window(2560.0, 1400.0), (1440.0, 1000.0));
        assert_eq!(fit_window(1536.0, 816.0), (1440.0, 767.0));
        assert_eq!(fit_window(1280.0, 680.0), (1203.0, 639.0));
        assert_eq!(fit_window(0.0, f64::NAN), (1440.0, 1000.0));
    }
    #[test]
    fn external_links_are_https_allowlisted() {
        let ok = |s: &str| external_link_allowed(&url::Url::parse(s).unwrap());
        assert!(ok("https://leetcode.com/problems/two-sum/"));
        assert!(ok("https://codeforces.com/contest/4/problem/A"));
        assert!(ok("https://atcoder.jp/contests/abc300/tasks/abc300_a"));
        assert!(ok("https://www.acmicpc.net/problem/1000"));
        assert!(ok("https://backstage.solved.ac/ko/developer/docs"));
        assert!(ok("https://hun-bot.dev"));
        assert!(ok("https://aldy.hun-bot.dev/en/guide/"));
        assert!(!ok("https://solved.ac.evil.test/"));
        assert!(!ok("http://leetcode.com/problems/two-sum/"));
        assert!(!ok("https://user:pw@leetcode.com/"));
        assert!(!ok("https://leetcode.com.evil.test/"));
        assert!(!ok("https://leetcode.com:8443/"));
        assert!(!ok("file:///etc/passwd"));
    }
}
