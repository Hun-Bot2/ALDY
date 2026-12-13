// Native GitHub device flow. Renderer receives only public codes and opaque handles.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use tauri::State;

struct Device {
    code: String,
    client_id: String,
    expires: Instant,
    interval: u64,
    generation: u64,
}
pub struct AuthState {
    pub origin: String,
    credential: Mutex<Option<Option<String>>>,
    flows: Mutex<HashMap<String, Device>>,
    generation: AtomicU64,
    write_lock: tokio::sync::Mutex<()>,
}
impl AuthState {
    pub fn new(origin: String) -> Self {
        Self {
            origin,
            credential: Mutex::new(None),
            flows: Mutex::new(HashMap::new()),
            generation: AtomicU64::new(0),
            write_lock: tokio::sync::Mutex::new(()),
        }
    }
}
// Cache only in the native process; never expose credentials to the renderer.
fn credential(state: &AuthState) -> Result<Option<String>, String> {
    let mut cache = state.credential.lock().map_err(|_| "credential state unavailable")?;
    if let Some(value) = cache.as_ref() { return Ok(value.clone()); }
    let value = match entry()?.get_password() {
        Ok(token) => Some(token),
        Err(keyring::Error::NoEntry) => None,
        Err(_) => return Err("OS credential read unavailable".into()),
    };
    *cache = Some(value.clone());
    Ok(value)
}
fn entry() -> Result<keyring::Entry, String> {
    crate::credentials::entry("github").map_err(|_| "OS credential store unavailable".into())
}
fn check(window: &tauri::WebviewWindow, state: &AuthState) -> Result<(), String> {
    if window.label() != "main"
        || window
            .url()
            .map_err(|_| "invalid window")?
            .origin()
            .ascii_serialization()
            != state.origin
    {
        return Err("native authentication request denied".into());
    }
    Ok(())
}
fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "GitHub authentication unavailable".into())
}
async fn post(path: &str, body: Value) -> Result<Value, String> {
    let response = client()?
        .post(format!("https://github.com{path}"))
        .header("Accept", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|_| "GitHub authentication unavailable")?;
    if !response.status().is_success() {
        return Err("GitHub authentication unavailable".into());
    }
    let text = response
        .text()
        .await
        .map_err(|_| "GitHub authentication unavailable")?;
    if text.len() > 65536 {
        return Err("invalid authentication response".into());
    }
    serde_json::from_str(&text).map_err(|_| "invalid authentication response".into())
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Begin {
    client_id: String,
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Complete {
    flow_id: String,
}
fn valid_client(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 120
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
}
#[tauri::command]
pub async fn auth_begin(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
    input: Begin,
) -> Result<Value, String> {
    check(&window, &state)?;
    if !valid_client(&input.client_id) {
        return Err("invalid GitHub App Client ID".into());
    }
    let generation = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    state
        .flows
        .lock()
        .map_err(|_| "authentication state unavailable")?
        .clear();
    // OAuth Apps need `repo` for private solution repositories; GitHub Apps ignore the scope.
    let response = post("/login/device/code", json!({"client_id":input.client_id,"scope":"repo"})).await?;
    let code = response["device_code"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("invalid device response")?
        .to_string();
    let user_code = response["user_code"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("invalid device response")?;
    let uri = response["verification_uri"]
        .as_str()
        .ok_or("invalid device response")?;
    let url = url::Url::parse(uri).map_err(|_| "invalid verification URL")?;
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("invalid verification URL".into());
    }
    let expires = response["expires_in"]
        .as_u64()
        .filter(|s| *s > 0 && *s <= 3600)
        .ok_or("invalid device response")?;
    let interval = response["interval"].as_u64().unwrap_or(5).clamp(1, 60);
    let flow_id = uuid::Uuid::new_v4().to_string();
    if state.generation.load(Ordering::SeqCst) != generation {
        return Err("authentication cancelled".into());
    }
    state
        .flows
        .lock()
        .map_err(|_| "authentication state unavailable")?
        .insert(
            flow_id.clone(),
            Device {
                code,
                client_id: input.client_id,
                expires: Instant::now() + Duration::from_secs(expires),
                interval,
                generation,
            },
        );
    Ok(
        json!({"flowId":flow_id,"user_code":user_code,"verification_uri":url.as_str(),"expires_in":expires,"interval":interval}),
    )
}
#[tauri::command]
pub async fn auth_complete(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
    input: Complete,
) -> Result<Value, String> {
    check(&window, &state)?;
    let mut flow = state
        .flows
        .lock()
        .map_err(|_| "authentication state unavailable")?
        .remove(&input.flow_id)
        .ok_or("invalid authentication flow")?;
    while Instant::now() < flow.expires {
        if state.generation.load(Ordering::SeqCst) != flow.generation {
            return Err("authentication cancelled".into());
        }
        tokio::time::sleep(Duration::from_secs(flow.interval)).await;
        if Instant::now() >= flow.expires {
            return Err("expired_token".into());
        }
        let response=post("/login/oauth/access_token",json!({"client_id":flow.client_id,"device_code":flow.code,"grant_type":"urn:ietf:params:oauth:grant-type:device_code"})).await?;
        if let Some(token) = response["access_token"].as_str().filter(|s| !s.is_empty()) {
            let _guard = state.write_lock.lock().await;
            if state.generation.load(Ordering::SeqCst) != flow.generation {
                return Err("authentication cancelled".into());
            }
            entry()?
                .set_password(token)
                .map_err(|_| "OS credential write failed")?;
            *state.credential.lock().map_err(|_| "credential state unavailable")? = Some(Some(token.to_owned()));
            return Ok(json!({"signedIn":true}));
        }
        match response["error"].as_str() {
            Some("authorization_pending") => {}
            Some("slow_down") => flow.interval += 5,
            Some("access_denied") => return Err("access_denied".into()),
            Some("expired_token") => return Err("expired_token".into()),
            _ => return Err("GitHub authentication failed".into()),
        }
    }
    Err("expired_token".into())
}
#[tauri::command]
pub async fn auth_status(
    interactive: Option<bool>,
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    let _guard = state.write_lock.lock().await;
    // Startup restoration must not open OS approval dialogs. Only an explicit retry may do so.
    #[cfg(target_os = "macos")]
    let _interaction = if interactive.unwrap_or(false) { None } else {
        Some(security_framework::os::macos::keychain::SecKeychain::disable_user_interaction()
            .map_err(|_| "Keychain 확인이 필요합니다. 계정에서 다시 확인을 누르세요.")?)
    };
    #[cfg(not(target_os = "macos"))]
    let _ = interactive;
    Ok(json!({"signedIn":credential(&state)?.is_some()}))
}
#[tauri::command]
pub async fn auth_sign_out(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    state.generation.fetch_add(1, Ordering::SeqCst);
    state
        .flows
        .lock()
        .map_err(|_| "authentication state unavailable")?
        .clear();
    let _guard = state.write_lock.lock().await;
    *state.credential.lock().map_err(|_| "credential state unavailable")? = None;
    match crate::credentials::delete("github") {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(json!({"signedIn":false})),
        Err(_) => Err("OS credential delete unavailable".into()),
    }
}
// Repository metadata only: the token stays in the credential store and never reaches the renderer (NW-4).
async fn api(state: &AuthState, method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    let token = credential(state)?.ok_or("GitHub에 먼저 로그인하세요.")?;
    let mut request = client()?
        .request(method, format!("https://api.github.com{path}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .header("User-Agent", "ALDY-desktop")
        .bearer_auth(token);
    if let Some(body) = body {
        request = request.json(&body);
    }
    let response = request.send().await.map_err(|_| "GitHub unavailable")?;
    let status = response.status();
    let text = response.text().await.map_err(|_| "GitHub unavailable")?;
    if text.len() > 4 * 1024 * 1024 {
        return Err("GitHub response too large".into());
    }
    if status == reqwest::StatusCode::UNAUTHORIZED {
        *state.credential.lock().map_err(|_| "credential state unavailable")? = None;
        return Err("GitHub 로그인이 만료되었습니다. 다시 로그인하세요.".into());
    }
    if status == reqwest::StatusCode::UNPROCESSABLE_ENTITY {
        return Err("같은 이름의 저장소가 이미 있거나 이름을 쓸 수 없습니다.".into());
    }
    if !status.is_success() {
        return Err(format!("GitHub request failed ({})", status.as_u16()));
    }
    serde_json::from_str(&text).map_err(|_| "invalid GitHub response".into())
}
// Public GitHub avatar: fixed host, no bearer credential, bounded body, no redirects.
async fn avatar(id: u64) -> Option<String> {
    use base64::Engine;
    if id == 0 { return None; }
    let mut response = client().ok()?.get(format!("https://avatars.githubusercontent.com/u/{id}?v=4&s=128")).send().await.ok()?;
    if !response.status().is_success() { return None; }
    let mime = response.headers().get(reqwest::header::CONTENT_TYPE)?.to_str().ok()?.split(';').next()?.trim().to_owned();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if bytes.len() + chunk.len() > 262144 { return None; }
        bytes.extend_from_slice(&chunk);
    }
    let valid = match mime.as_str() {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(b"\xff\xd8\xff"),
        "image/gif" => bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a"),
        "image/webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        _ => false,
    };
    valid.then(|| format!("data:{mime};base64,{}",base64::engine::general_purpose::STANDARD.encode(bytes)))
}
fn repository_summary(value: &Value) -> Option<Value> {
    let clone_url = value["clone_url"].as_str()?;
    let url = url::Url::parse(clone_url).ok()?;
    if url.scheme() != "https" || url.host_str() != Some("github.com") {
        return None;
    }
    Some(json!({"fullName":value["full_name"].as_str()?,"name":value["name"].as_str()?,"cloneUrl":clone_url,"private":value["private"].as_bool().unwrap_or(false),"updatedAt":value["updated_at"].as_str().unwrap_or("")}))
}
fn valid_repository_name(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 100
        && value != "."
        && value != ".."
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
}
#[tauri::command]
pub async fn github_repositories(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    let user = api(&state, reqwest::Method::GET, "/user", None).await?;
    let list = api(
        &state,
        reqwest::Method::GET,
        "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator",
        None,
    )
    .await?;
    let repositories: Vec<Value> = list
        .as_array()
        .ok_or("invalid GitHub response")?
        .iter()
        .filter_map(repository_summary)
        .collect();
    let avatar_data_url = match user["id"].as_u64() { Some(id) => avatar(id).await, None => None };
    Ok(json!({"login":user["login"].as_str().unwrap_or(""),"avatar_data_url":avatar_data_url,"repositories":repositories}))
}
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateRepository {
    name: String,
    private: bool,
}
#[tauri::command]
pub async fn github_create_repository(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
    input: CreateRepository,
) -> Result<Value, String> {
    check(&window, &state)?;
    if !valid_repository_name(&input.name) {
        return Err("저장소 이름은 영문, 숫자, -, _, . 만 쓸 수 있습니다.".into());
    }
    let created = api(
        &state,
        reqwest::Method::POST,
        "/user/repos",
        Some(json!({"name":input.name,"private":input.private,"description":"ALDY algorithm solutions","auto_init":false})),
    )
    .await?;
    repository_summary(&created).ok_or_else(|| "invalid GitHub response".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_credential_cache_reuses_present_and_absent_values() {
        let state = AuthState::new("http://127.0.0.1".into());
        *state.credential.lock().unwrap() = Some(Some("fixture-only".into()));
        assert_eq!(credential(&state).unwrap().as_deref(), Some("fixture-only"));
        *state.credential.lock().unwrap() = Some(None);
        assert_eq!(credential(&state).unwrap(), None);
    }
    #[test]
    fn client_id_is_bounded() {
        assert!(valid_client("Iv1.fixture"));
        assert!(!valid_client("bad client"));
        assert!(!valid_client(&"a".repeat(121)));
    }
    #[test]
    fn repository_names_are_bounded() {
        assert!(valid_repository_name("algorithm-solution"));
        assert!(!valid_repository_name(".."));
        assert!(!valid_repository_name("bad/name"));
        assert!(!valid_repository_name(&"a".repeat(101)));
    }
    #[test]
    fn repository_summaries_require_github_https() {
        let ok = json!({"full_name":"me/a","name":"a","clone_url":"https://github.com/me/a.git","private":true});
        assert_eq!(repository_summary(&ok).unwrap()["private"], true);
        let bad = json!({"full_name":"me/a","name":"a","clone_url":"http://evil.invalid/a.git"});
        assert!(repository_summary(&bad).is_none());
    }
}

#[tauri::command]
pub fn smoke_probe(
    window: tauri::WebviewWindow,
    state: State<'_, AuthState>,
    input: Value,
) -> Result<(), String> {
    check(&window, &state)?;
    if std::env::var("DESKTOP_SPIKE_SMOKE").ok().as_deref() != Some("1") {
        return Err("probe disabled".into());
    }
    let text = |key: &str| {
        input[key]
            .as_str()
            .unwrap_or("")
            .chars()
            .take(200)
            .collect::<String>()
    };
    println!(
        "{}",
        json!({"type":"ui-smoke","candidate":"tauri","title":text("title"),"bridge":input["bridge"].as_bool().unwrap_or(false),"signin_disabled":input["signin_disabled"].as_bool().unwrap_or(true),"auth_status":text("auth_status")})
    );
    Ok(())
}
