//! Baekjoon problem view: the official problem page, shown as is, in the left half of the
//! code workspace while the learner types in the editor on the right.
//!
//! Baekjoon Online Judge allows showing its official problem page inside the app
//! (email, 2026-12-15; docs/legal/boj-terms-2026-12-09.md) on the condition that the
//! app never collects the page's content and never submits solutions. So this view only
//! displays the page: it is a separate child webview with no IPC capability and no
//! initialization script, and the app never reads its DOM, injects input or touches the
//! submit form. The learner reads, logs in or submits there by hand.
//!
//! The page cannot be framed (acmicpc.net sends X-Frame-Options: DENY), so the main page
//! keeps an empty pane and reports its rectangle; the native view is placed over it and
//! hidden whenever a dialog or popover of the main page would be under it.
use tauri::{LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};

pub const LABEL: &str = "boj-problem";

/// The official problem page, https://www.acmicpc.net/problem/<number>, nothing else.
pub fn problem_url(url: &url::Url) -> Option<url::Url> {
    let host_ok = matches!(url.host_str(), Some("www.acmicpc.net" | "acmicpc.net"));
    if url.scheme() != "https" || !host_ok || !url.username().is_empty() || url.password().is_some() || url.port().is_some() {
        return None;
    }
    let id = url.path().strip_prefix("/problem/")?.trim_end_matches('/');
    let valid = !id.is_empty() && id.len() <= 7 && !id.starts_with('0') && id.bytes().all(|b| b.is_ascii_digit());
    valid.then(|| url::Url::parse(&format!("https://www.acmicpc.net/problem/{id}")).ok()).flatten()
}

/// What the problem view may load. On macOS this check also runs for frames, so the
/// login page's reCAPTCHA hosts are allowed; any other host is not loaded in the view.
fn view_may_load(url: &url::Url) -> bool {
    match url.scheme() {
        "about" => matches!(url.path(), "blank" | "srcdoc"),
        "https" => matches!(
            url.host_str(),
            Some("www.acmicpc.net" | "acmicpc.net" | "www.google.com" | "www.gstatic.com" | "www.recaptcha.net")
        ),
        _ => false,
    }
}

/// The pane's rectangle in the main window, CSS pixels. None hides the view.
#[derive(serde::Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}
impl Bounds {
    fn valid(self) -> Option<Self> {
        let ok = |v: f64, lo: f64| v.is_finite() && (lo..=20000.0).contains(&v);
        (ok(self.x, 0.0) && ok(self.y, 0.0) && ok(self.width, 1.0) && ok(self.height, 1.0)).then_some(self)
    }
}

fn main_only(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("unsupported window".into()) }
}
fn place(view: &tauri::Webview, bounds: Option<Bounds>) -> Result<(), String> {
    let result = match bounds.and_then(Bounds::valid) {
        Some(b) => view
            .set_position(LogicalPosition::new(b.x, b.y))
            .and_then(|_| view.set_size(LogicalSize::new(b.width, b.height)))
            .and_then(|_| view.show()),
        None => view.hide(),
    };
    result.map_err(|e| e.to_string())
}

/// Opens (or switches) the problem view to one official problem page over the pane.
#[tauri::command]
pub fn problem_view_show(app: tauri::AppHandle, window: tauri::WebviewWindow, url: String, bounds: Option<Bounds>) -> Result<(), String> {
    main_only(&window)?;
    let url = url::Url::parse(&url).ok().as_ref().and_then(problem_url).ok_or("not a Baekjoon problem page")?;
    if let Some(view) = app.get_webview(LABEL) {
        view.navigate(url).map_err(|e| e.to_string())?;
        return place(&view, bounds);
    }
    let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(url))
        .on_navigation(|next| {
            if view_may_load(next) {
                return true;
            }
            // Links to other sites go to the OS browser (allowlisted hosts only).
            let _ = super::open_external(next);
            false
        })
        .on_new_window(|next, _| {
            let _ = super::open_external(&next);
            tauri::webview::NewWindowResponse::Deny
        })
        .on_page_load(|_, payload| {
            // Smoke output names the page only; the page's content is never read.
            if std::env::var_os("DESKTOP_PROBLEM_SMOKE").is_some() && matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                println!("{}", serde_json::json!({"type": "problem-view-loaded", "url": payload.url().as_str()}));
            }
        });
    let start = bounds.and_then(Bounds::valid);
    let (position, size) = match start {
        Some(b) => (LogicalPosition::new(b.x, b.y), LogicalSize::new(b.width, b.height)),
        None => (LogicalPosition::new(0.0, 0.0), LogicalSize::new(1.0, 1.0)),
    };
    let view = window.as_ref().window().add_child(builder, position, size).map_err(|e| e.to_string())?;
    if start.is_none() {
        view.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Follows the pane: new rectangle, or None while the pane is hidden or covered.
#[tauri::command]
pub fn problem_view_bounds(app: tauri::AppHandle, window: tauri::WebviewWindow, bounds: Option<Bounds>) -> Result<(), String> {
    main_only(&window)?;
    match app.get_webview(LABEL) {
        Some(view) => place(&view, bounds),
        None => Ok(()),
    }
}

#[tauri::command]
pub fn problem_view_close(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    match app.get_webview(LABEL) {
        Some(view) => view.close().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// "브라우저에서 열기": the same official page in the OS browser.
#[tauri::command]
pub fn problem_view_browser(window: tauri::WebviewWindow, url: String) -> Result<(), String> {
    main_only(&window)?;
    let url = url::Url::parse(&url).ok().as_ref().and_then(problem_url).ok_or("not a Baekjoon problem page")?;
    if super::open_external(&url) { Ok(()) } else { Err("could not open the browser".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn parse(s: &str) -> url::Url {
        url::Url::parse(s).unwrap()
    }
    #[test]
    fn only_official_problem_pages_open_in_the_view() {
        let p = |s: &str| problem_url(&parse(s)).map(|u| u.to_string());
        assert_eq!(p("https://www.acmicpc.net/problem/1000").as_deref(), Some("https://www.acmicpc.net/problem/1000"));
        assert_eq!(p("https://acmicpc.net/problem/1874/").as_deref(), Some("https://www.acmicpc.net/problem/1874"));
        assert_eq!(p("https://www.acmicpc.net/problem/1000?x=1#a").as_deref(), Some("https://www.acmicpc.net/problem/1000"));
        assert!(p("https://www.acmicpc.net/problem/0123").is_none());
        assert!(p("https://www.acmicpc.net/problem/12345678").is_none());
        assert!(p("https://www.acmicpc.net/problem/1000/edit").is_none());
        assert!(p("https://www.acmicpc.net/submit/1000").is_none());
        assert!(p("https://www.acmicpc.net/status").is_none());
        assert!(p("http://www.acmicpc.net/problem/1000").is_none());
        assert!(p("https://www.acmicpc.net:8443/problem/1000").is_none());
        assert!(p("https://u:p@www.acmicpc.net/problem/1000").is_none());
        assert!(p("https://www.acmicpc.net.evil.test/problem/1000").is_none());
        assert!(p("https://codeforces.com/problem/1000").is_none());
    }
    #[test]
    fn the_view_loads_baekjoon_and_its_login_check_only() {
        assert!(view_may_load(&parse("https://www.acmicpc.net/submit/1000")));
        assert!(view_may_load(&parse("https://acmicpc.net:443/problem/1000")));
        assert!(view_may_load(&parse("https://www.acmicpc.net/login?next=%2Fproblem%2F1000")));
        assert!(view_may_load(&parse("https://www.google.com/recaptcha/api2/anchor?k=x")));
        assert!(view_may_load(&parse("about:blank")));
        assert!(!view_may_load(&parse("http://www.acmicpc.net/problem/1000")));
        assert!(!view_may_load(&parse("https://googleads.g.doubleclick.net/pagead/ads")));
        assert!(!view_may_load(&parse("https://github.com/")));
        assert!(!view_may_load(&parse("http://127.0.0.1:8787/")));
        assert!(!view_may_load(&parse("file:///etc/passwd")));
    }
    #[test]
    fn pane_bounds_are_checked() {
        let b = |x, y, width, height| Bounds { x, y, width, height }.valid();
        assert!(b(218.0, 96.0, 600.0, 700.0).is_some());
        assert!(b(0.0, 0.0, 0.0, 700.0).is_none());
        assert!(b(-5.0, 0.0, 600.0, 700.0).is_none());
        assert!(b(f64::NAN, 0.0, 600.0, 700.0).is_none());
        assert!(b(0.0, 0.0, 600.0, f64::INFINITY).is_none());
    }
}
