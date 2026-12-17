// Native GitHub device flow. Renderer receives only public codes and opaque handles.
use serde_json::{json, Value};
use std::time::{SystemTime, UNIX_EPOCH};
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
    flows: Mutex<HashMap<String, Device>>,
    generation: AtomicU64,
}
impl AuthState {
    pub fn new(origin: String) -> Self {
        Self {
            origin,
            flows: Mutex::new(HashMap::new()),
            generation: AtomicU64::new(0),
        }
    }
}
/// A sign-in through the GitHub App (docs/product.md): the access token works for 8 hours on the repositories
/// the learner chose, and the refresh token buys the next one once. No client secret is needed for tokens
/// that came from the device flow.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
struct Grant {
    client_id: String,
    access_token: String,
    refresh_token: Option<String>,
    expires_at: Option<u64>,
}
impl Grant {
    fn from_response(client_id: &str, response: &Value, now: u64) -> Option<Self> {
        let text = |key: &str| response[key].as_str().filter(|s| !s.is_empty()).map(str::to_owned);
        Some(Self {
            client_id: client_id.into(),
            access_token: text("access_token")?,
            refresh_token: text("refresh_token"),
            expires_at: response["expires_in"].as_u64().map(|seconds| now + seconds),
        })
    }
    /// Versions up to 0.1.4 stored a bare OAuth token that could write every repository. It is not used any more.
    fn parse(stored: &str) -> Option<Self> {
        serde_json::from_str(stored).ok()
    }
    fn due(&self, now: u64) -> bool {
        self.expires_at.is_some_and(|at| now + 300 >= at)
    }
}
/// What a refresh answer means: a new grant, or None when GitHub ended the sign-in.
fn refreshed(grant: &Grant, response: &Value, now: u64) -> Result<Option<Grant>, String> {
    if let Some(next) = Grant::from_response(&grant.client_id, response, now) {
        return Ok(Some(next));
    }
    match response["error"].as_str() {
        Some("bad_refresh_token") => Ok(None),
        _ => Err("GitHub authentication unavailable".into()),
    }
}
fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}
// A refresh token works once, so reading, refreshing and replacing the sign-in happen one at a time.
static GRANT_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
// Cached in the native process (crate::credentials); never exposed to the renderer. A keychain read can
// wait on the macOS approval dialog, so it runs on a blocking thread, never on the async runtime.
async fn stored(explicit: bool) -> Result<Option<Grant>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::credentials::get("github", explicit))
        .await
        .map_err(|_| "OS credential read unavailable".to_string())?
        .map(|value| value.as_deref().and_then(Grant::parse))
        .map_err(|_| "Keychain 확인이 필요합니다. 계정에서 다시 확인을 누르세요.".into())
}
/// The access token for GitHub's API and for Git, refreshed when it is about to end.
pub async fn access_token() -> Result<Option<String>, String> {
    let _guard = GRANT_LOCK.lock().await;
    let Some(grant) = stored(false).await? else { return Ok(None) };
    if !grant.due(now()) {
        return Ok(Some(grant.access_token));
    }
    let next = match &grant.refresh_token {
        Some(token) => {
            let body = json!({"client_id":grant.client_id,"grant_type":"refresh_token","refresh_token":token});
            refreshed(&grant, &post("/login/oauth/access_token", body).await?, now())?
        }
        None => None,
    };
    let value = next.as_ref().and_then(|grant| serde_json::to_string(grant).ok());
    // The old tokens are already dead: when the keychain refuses, the new ones still serve this session.
    let _ = tauri::async_runtime::spawn_blocking(move || crate::credentials::keep("github", value.as_deref())).await;
    Ok(next.map(|grant| grant.access_token))
}
fn check(window: &tauri::Webview, state: &AuthState) -> Result<(), String> {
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
    window: tauri::Webview,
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
    // No scope: what the app may do is fixed in its registration (Contents), on the repositories the learner chose.
    let response = post("/login/device/code", json!({"client_id":input.client_id})).await?;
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
    window: tauri::Webview,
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
        if let Some(grant) = Grant::from_response(&flow.client_id, &response, now()) {
            let _guard = GRANT_LOCK.lock().await;
            if state.generation.load(Ordering::SeqCst) != flow.generation {
                return Err("authentication cancelled".into());
            }
            let token = serde_json::to_string(&grant).map_err(|_| "OS credential write failed")?;
            tauri::async_runtime::spawn_blocking(move || crate::credentials::set("github", Some(&token)))
                .await
                .map_err(|_| "OS credential write failed")?
                .map_err(|_| "OS credential write failed")?;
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
    window: tauri::Webview,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    let _guard = GRANT_LOCK.lock().await;
    // The first read of a session may open the one macOS approval dialog; after a denied read only an
    // explicit retry (interactive) asks again (see crate::credentials).
    Ok(json!({"signedIn":stored(interactive.unwrap_or(false)).await?.is_some()}))
}
#[tauri::command]
pub async fn auth_sign_out(
    window: tauri::Webview,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    state.generation.fetch_add(1, Ordering::SeqCst);
    state
        .flows
        .lock()
        .map_err(|_| "authentication state unavailable")?
        .clear();
    let _guard = GRANT_LOCK.lock().await;
    tauri::async_runtime::spawn_blocking(|| crate::credentials::set("github", None))
        .await
        .map_err(|_| "OS credential delete unavailable".to_string())?
        .map(|()| json!({"signedIn":false}))
        .map_err(|_| "OS credential delete unavailable".into())
}
// Repository metadata only: the token stays in the credential store and never reaches the renderer (NW-4).
async fn api(path: &str) -> Result<Value, String> {
    let token = access_token().await?.ok_or("GitHub에 먼저 로그인하세요.")?;
    let request = client()?
        .get(format!("https://api.github.com{path}"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .header("User-Agent", "ALDY-desktop")
        .bearer_auth(token);
    let response = request.send().await.map_err(|_| "GitHub unavailable")?;
    let status = response.status();
    let text = response.text().await.map_err(|_| "GitHub unavailable")?;
    if text.len() > 4 * 1024 * 1024 {
        return Err("GitHub response too large".into());
    }
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err("GitHub 로그인이 만료되었습니다. 다시 로그인하세요.".into());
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
#[tauri::command]
pub async fn github_repositories(
    window: tauri::Webview,
    state: State<'_, AuthState>,
) -> Result<Value, String> {
    check(&window, &state)?;
    let user = api("/user").await?;
    let installations = api("/user/installations?per_page=100").await?;
    let installed: Vec<u64> = installations["installations"]
        .as_array()
        .ok_or("invalid GitHub response")?
        .iter()
        .filter(|i| i["suspended_at"].is_null())
        .filter_map(|i| i["id"].as_u64())
        .take(10)
        .collect();
    // Only the repositories the learner let the app write; /user/repos would also list every public one.
    let mut repositories = Vec::new();
    for id in &installed {
        for page in 1..=3 {
            let list = match api(&format!("/user/installations/{id}/repositories?per_page=100&page={page}")).await {
                Ok(list) => list,
                // An organisation can block one installation; the others still count.
                Err(error) if error.ends_with("(403)") || error.ends_with("(404)") => break,
                Err(error) => return Err(error),
            };
            let rows = list["repositories"].as_array().ok_or("invalid GitHub response")?;
            repositories.extend(rows.iter().filter(|r| r["permissions"]["push"] == true).filter_map(repository_summary));
            if rows.len() < 100 {
                break;
            }
        }
    }
    repositories.sort_by(|a, b| b["updatedAt"].as_str().cmp(&a["updatedAt"].as_str()));
    let avatar_data_url = match user["id"].as_u64() { Some(id) => avatar(id).await, None => None };
    Ok(json!({"login":user["login"].as_str().unwrap_or(""),"avatar_data_url":avatar_data_url,"installed":!installed.is_empty(),"repositories":repositories}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn client_id_is_bounded() {
        assert!(valid_client("Iv1.fixture"));
        assert!(!valid_client("bad client"));
        assert!(!valid_client(&"a".repeat(121)));
    }
    #[test]
    fn a_grant_is_kept_refreshed_and_ended() {
        let answer = json!({"access_token":"ghu_a","refresh_token":"ghr_a","expires_in":28800});
        let grant = Grant::from_response("Iv1.fixture", &answer, 1000).unwrap();
        assert_eq!(Grant::parse(&serde_json::to_string(&grant).unwrap()), Some(grant.clone()));
        assert!(!grant.due(1000) && !grant.due(29499) && grant.due(29500));
        let next = refreshed(&grant, &json!({"access_token":"ghu_b","refresh_token":"ghr_b","expires_in":28800}), 30000);
        let next = next.unwrap().unwrap();
        assert_eq!((next.access_token.as_str(), next.expires_at), ("ghu_b", Some(58800)));
        assert_eq!(refreshed(&grant, &json!({"error":"bad_refresh_token"}), 30000), Ok(None));
        // Any other failure keeps the sign-in for another try.
        assert!(refreshed(&grant, &json!({"error":"temporarily_unavailable"}), 30000).is_err());
    }
    #[test]
    fn the_old_all_repository_token_is_signed_out() {
        assert_eq!(Grant::parse("gho_fixture"), None);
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
    window: tauri::Webview,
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
