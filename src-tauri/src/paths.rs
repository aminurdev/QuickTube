use once_cell::sync::{Lazy, OnceCell};
use regex::Regex;
use std::path::PathBuf;
use url::Url;

static BUNDLED_FFMPEG: OnceCell<PathBuf> = OnceCell::new();

pub fn set_bundled_ffmpeg(path: PathBuf) {
    let _ = BUNDLED_FFMPEG.set(path);
}

pub const BRANDING_FILE_SUFFIX: &str = " - QuickTube edureminder.com";
pub const BRANDING_DESCRIPTION: &str = "Downloaded with QuickTube by edureminder · https://edureminder.com";
pub const BRANDING_ENCODER: &str = "QuickTube (edureminder.com)";

pub fn app_data_dir() -> PathBuf {
    let base = dirs::config_dir()
        .or_else(dirs::data_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("QuickTube");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn bin_dir() -> PathBuf {
    let dir = app_data_dir().join("bin");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn parts_dir() -> PathBuf {
    let dir = app_data_dir().join("parts");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn default_download_dir() -> PathBuf {
    let base = dirs::video_dir()
        .or_else(dirs::download_dir)
        .unwrap_or_else(|| app_data_dir().join("Downloads"));
    let dir = base.join("QuickTube");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn default_audio_download_dir() -> PathBuf {
    let base = dirs::audio_dir()
        .or_else(dirs::download_dir)
        .unwrap_or_else(|| app_data_dir().join("Music"));
    let dir = base.join("QuickTube");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn db_path() -> PathBuf {
    app_data_dir().join("quicktube-win.db")
}

pub fn settings_path() -> PathBuf {
    app_data_dir().join("settings-win.json")
}

pub fn ytdlp_own_path() -> PathBuf {
    #[cfg(windows)]
    {
        bin_dir().join("yt-dlp.exe")
    }
    #[cfg(not(windows))]
    {
        bin_dir().join("yt-dlp")
    }
}

pub fn ffmpeg_own_path() -> PathBuf {
    #[cfg(windows)]
    {
        bin_dir().join("ffmpeg.exe")
    }
    #[cfg(not(windows))]
    {
        bin_dir().join("ffmpeg")
    }
}

pub fn find_in_path(exe: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(exe);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

pub fn resolve_ytdlp() -> Option<PathBuf> {
    let own = ytdlp_own_path();
    if own.is_file() {
        return Some(own);
    }
    #[cfg(windows)]
    {
        find_in_path("yt-dlp.exe")
    }
    #[cfg(not(windows))]
    {
        find_in_path("yt-dlp")
    }
}

pub fn resolve_ffmpeg() -> Option<PathBuf> {
    if let Some(bundled) = BUNDLED_FFMPEG.get() {
        if bundled.is_file() {
            return Some(bundled.clone());
        }
    }
    #[cfg(windows)]
    {
        // Check beside the running executable (bundled resources)
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                for rel in ["resources/ffmpeg.exe", "ffmpeg.exe"] {
                    let candidate = dir.join(rel);
                    if candidate.is_file() {
                        return Some(candidate);
                    }
                }
            }
        }
        // Dev fallback: src-tauri/resources/ffmpeg.exe
        let dev_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("ffmpeg.exe");
        if dev_path.is_file() {
            return Some(dev_path);
        }
        let own = ffmpeg_own_path();
        if own.is_file() {
            return Some(own);
        }
        find_in_path("ffmpeg.exe")
    }
    #[cfg(not(windows))]
    {
        let own = ffmpeg_own_path();
        if own.is_file() {
            return Some(own);
        }
        find_in_path("ffmpeg")
    }
}

pub fn safe_filename(input: &str, max_len: usize) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => ' ',
            _ => c,
        })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_matches(|c| c == '.' || c == ' ');
    let truncated: String = trimmed.chars().take(max_len).collect();
    let final_name = truncated.trim_matches(|c| c == '.' || c == ' ');
    if final_name.is_empty() {
        "video".to_string()
    } else {
        // Avoid Windows reserved names
        let upper = final_name.to_uppercase();
        if matches!(
            upper.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "COM1" | "COM2" | "COM3" | "COM4" | "LPT1" | "LPT2"
        ) {
            format!("{}_file", final_name)
        } else {
            final_name.to_string()
        }
    }
}

#[allow(dead_code)]
pub fn branded_filename(base: &str) -> String {
    if base.ends_with(BRANDING_FILE_SUFFIX) {
        base.to_string()
    } else {
        format!("{}{}", base, BRANDING_FILE_SUFFIX)
    }
}

pub fn url_host(raw: &str) -> Option<String> {
    Url::parse(raw)
        .ok()
        .and_then(|u| u.host_str().map(|s| s.to_lowercase()))
}

static YT_ID_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?:youtu\.be/|youtube\.com/(?:watch\?.*v=|shorts/|embed/|live/|v/))([A-Za-z0-9_-]{11})")
        .unwrap()
});

pub fn youtube_video_id(raw: &str) -> Option<String> {
    YT_ID_RE
        .captures(raw)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
}

pub fn is_youtube_url(raw: &str) -> bool {
    let h = url_host(raw).unwrap_or_default();
    h == "youtu.be"
        || h == "youtube.com"
        || h.ends_with(".youtube.com")
        || h == "youtube-nocookie.com"
        || h.ends_with(".youtube-nocookie.com")
}

pub fn normalize_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") || trimmed.starts_with("quicktube://") {
        trimmed.to_string()
    } else {
        format!("https://{}", trimmed)
    }
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
