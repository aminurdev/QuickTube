use axum::{
    body::Body,
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use reqwest::Client;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use tokio::fs::File;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio_util::io::ReaderStream;

#[derive(Clone)]
pub struct StreamEntry {
    pub url: String,
    pub headers: HashMap<String, String>,
    pub mime: Option<String>,
}

#[derive(Clone)]
pub struct MediaProxyState {
    pub http: Client,
    pub streams: Arc<RwLock<HashMap<String, StreamEntry>>>,
}

impl MediaProxyState {
    pub fn new(http: Client) -> Self {
        Self {
            http,
            streams: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn register_stream(&self, url: String, headers: HashMap<String, String>, mime: Option<String>) -> String {
        let token = format!(
            "{:x}{:x}",
            crate::paths::now_ms(),
            std::collections::hash_map::RandomState::new()
                .hash_one(&url)
        );
        let mut map = self.streams.write().unwrap();
        if map.len() > 256 {
            map.clear();
        }
        map.insert(token.clone(), StreamEntry { url, headers, mime });
        token
    }
}

pub async fn start_media_proxy(state: MediaProxyState) -> Result<u16, String> {
    let app = Router::new()
        .route("/file", get(serve_local_file))
        .route("/stream", get(proxy_remote_stream))
        .with_state(state);

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind media proxy: {}", e))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();

    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    Ok(port)
}

#[derive(Deserialize)]
struct FileQuery {
    path: String,
}

#[derive(Deserialize)]
struct StreamQuery {
    token: String,
}

fn guess_mime(path: &std::path::Path) -> &'static str {
    match path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_lowercase())
        .as_deref()
    {
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mkv") => "video/x-matroska",
        Some("mov") => "video/quicktime",
        Some("mp3") => "audio/mpeg",
        Some("m4a") => "audio/mp4",
        Some("aac") => "audio/aac",
        Some("opus") | Some("ogg") => "audio/ogg",
        Some("flac") => "audio/flac",
        Some("wav") => "audio/wav",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        _ => "application/octet-stream",
    }
}

async fn serve_local_file(
    Query(q): Query<FileQuery>,
    headers: HeaderMap,
) -> Response {
    let path = PathBuf::from(&q.path);
    let Ok(mut file) = File::open(&path).await else {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap();
    };
    let Ok(meta) = file.metadata().await else {
        return Response::builder()
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .body(Body::empty())
            .unwrap();
    };
    let total = meta.len();
    let mime = guess_mime(&path);

    if let Some(range_val) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if let Some((start, end)) = parse_range(range_val, total) {
            let len = end - start + 1;
            if file.seek(std::io::SeekFrom::Start(start)).await.is_ok() {
                let limited = file.take(len);
                let stream = ReaderStream::with_capacity(limited, 64 * 1024);
                return Response::builder()
                    .status(StatusCode::PARTIAL_CONTENT)
                    .header(header::CONTENT_TYPE, mime)
                    .header(header::ACCEPT_RANGES, "bytes")
                    .header(header::CONTENT_LENGTH, len.to_string())
                    .header(
                        header::CONTENT_RANGE,
                        format!("bytes {}-{}/{}", start, end, total),
                    )
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .body(Body::from_stream(stream))
                    .unwrap();
            }
        }
    }

    let stream = ReaderStream::with_capacity(file, 64 * 1024);
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, total.to_string())
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(Body::from_stream(stream))
        .unwrap()
}

fn parse_range(range: &str, total: u64) -> Option<(u64, u64)> {
    let s = range.strip_prefix("bytes=")?;
    let (a, b) = s.split_once('-')?;
    if total == 0 {
        return None;
    }
    if a.is_empty() {
        let suffix: u64 = b.parse().ok()?;
        let start = total.saturating_sub(suffix);
        Some((start, total - 1))
    } else {
        let start: u64 = a.parse().ok()?;
        let end: u64 = if b.is_empty() {
            total - 1
        } else {
            b.parse::<u64>().ok()?.min(total - 1)
        };
        if start <= end && start < total {
            Some((start, end))
        } else {
            None
        }
    }
}

/// Proxies remote video/audio streams with bounded chunked ranges (prevents YouTube CDN throttling)
/// and injects custom User-Agent / Referer / Cookie headers transparently for WebView2 HTML5 <video>.
async fn proxy_remote_stream(
    State(state): State<MediaProxyState>,
    Query(q): Query<StreamQuery>,
    headers: HeaderMap,
) -> Response {
    let entry = {
        let map = state.streams.read().unwrap();
        map.get(&q.token).cloned()
    };
    let Some(entry) = entry else {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap();
    };

    let mut req = state.http.get(&entry.url);
    let mut has_ua = false;
    for (k, v) in &entry.headers {
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        req = req.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        req = req.header(
            header::USER_AGENT,
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        );
    }

    // Bound open-ended ranges for YouTube CDN so streams don't throttle!
    let is_yt_cdn = entry.url.contains("googlevideo.com");
    if let Some(range_hdr) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if is_yt_cdn && range_hdr.ends_with('-') {
            if let Some(start_str) = range_hdr.strip_prefix("bytes=").and_then(|s| s.strip_suffix('-')) {
                if let Ok(start) = start_str.parse::<u64>() {
                    let end = start + 4 * 1024 * 1024 - 1; // 4 MB chunk
                    req = req.header(header::RANGE, format!("bytes={}-{}", start, end));
                } else {
                    req = req.header(header::RANGE, range_hdr);
                }
            }
        } else {
            req = req.header(header::RANGE, range_hdr);
        }
    } else if is_yt_cdn {
        req = req.header(header::RANGE, "bytes=0-4194303");
    }

    let Ok(resp) = req.send().await else {
        return Response::builder()
            .status(StatusCode::BAD_GATEWAY)
            .body(Body::empty())
            .unwrap();
    };

    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::OK);
    let mut builder = Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCEPT_RANGES, "bytes");

    if let Some(ct) = resp.headers().get(header::CONTENT_TYPE) {
        builder = builder.header(header::CONTENT_TYPE, ct);
    } else if let Some(m) = &entry.mime {
        builder = builder.header(header::CONTENT_TYPE, m.as_str());
    }
    if let Some(cl) = resp.headers().get(header::CONTENT_LENGTH) {
        builder = builder.header(header::CONTENT_LENGTH, cl);
    }
    if let Some(cr) = resp.headers().get(header::CONTENT_RANGE) {
        builder = builder.header(header::CONTENT_RANGE, cr);
    }

    let body = Body::from_stream(resp.bytes_stream());
    builder.body(body).unwrap()
}

use std::hash::BuildHasher;
