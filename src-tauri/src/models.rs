use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ThemeMode {
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ThemeAccent {
    Mint,
    Ocean,
    Violet,
    Sunset,
    Rose,
    Lime,
    Gold,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum VideoEndMode {
    RepeatAll,
    AutoplayOff,
    RepeatOne,
    Shuffle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub theme_mode: ThemeMode,
    pub accent: ThemeAccent,
    pub amoled: bool,
    pub download_dir: String,
    pub audio_download_dir: String,
    pub max_tasks: i32,
    pub speed_limit_kbps: i32,
    pub speed_limit_enabled: bool,
    pub default_quality: String,
    pub save_subtitles: bool,
    pub auto_subtitles: bool,
    pub play_history: bool,
    pub resume_playback: bool,
    pub playback_speed: f32,
    pub seek_step_sec: i32,
    pub video_end_mode: VideoEndMode,
    pub autoplay_next: bool,
    pub sponsor_block: bool,
    pub show_trending: bool,
    pub content_region: String,
    // MediaHuman-parity preferences
    pub auto_paste_clipboard: bool,
    pub auto_download: bool,
    pub show_filter_panel: bool,
    pub audio_only_mode: bool,
    pub video_output_format: String,
    pub video_quality: String,
    pub audio_output_format: String,
    pub audio_bitrate: i32,
    pub video_filename_template: String,
    pub audio_filename_template: String,
    pub add_track_number: bool,
    pub playlist_subfolder: bool,
    pub skip_existing: bool,
    pub after_download_action: String,
    pub tracking_interval_min: i32,
    pub tracking_auto_add: bool,
    pub proxy_url: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme_mode: ThemeMode::System,
            accent: ThemeAccent::Ocean,
            amoled: false,
            download_dir: String::new(),
            audio_download_dir: String::new(),
            max_tasks: 4,
            speed_limit_kbps: 2048,
            speed_limit_enabled: false,
            default_quality: "BEST".to_string(),
            save_subtitles: false,
            auto_subtitles: false,
            play_history: true,
            resume_playback: true,
            playback_speed: 1.0,
            seek_step_sec: 10,
            video_end_mode: VideoEndMode::RepeatOne,
            autoplay_next: true,
            sponsor_block: true,
            show_trending: false,
            content_region: String::new(),
            auto_paste_clipboard: false,
            auto_download: false,
            show_filter_panel: true,
            audio_only_mode: false,
            video_output_format: "ORIGINAL_MP4".to_string(),
            video_quality: "BEST".to_string(),
            audio_output_format: "MP3".to_string(),
            audio_bitrate: 320,
            video_filename_template: "{Title}".to_string(),
            audio_filename_template: "{Artist} - {Title}".to_string(),
            add_track_number: false,
            playlist_subfolder: true,
            skip_existing: true,
            after_download_action: "NONE".to_string(),
            tracking_interval_min: 60,
            tracking_auto_add: false,
            proxy_url: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ItemKind {
    Video,
    Channel,
    Playlist,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub url: String,
    pub title: String,
    pub thumbnail: Option<String>,
    pub uploader: String,
    pub uploader_url: Option<String>,
    pub uploader_avatar: Option<String>,
    pub duration_sec: i64,
    pub view_count: i64,
    pub upload_date: Option<String>,
    pub is_live: bool,
    pub is_short: bool,
    pub kind: ItemKind,
    pub subscriber_count: i64,
    pub stream_count: i64,
    pub description: Option<String>,
    pub published_at: i64,
}

impl Default for MediaItem {
    fn default() -> Self {
        Self {
            url: String::new(),
            title: String::new(),
            thumbnail: None,
            uploader: String::new(),
            uploader_url: None,
            uploader_avatar: None,
            duration_sec: -1,
            view_count: -1,
            upload_date: None,
            is_live: false,
            is_short: false,
            kind: ItemKind::Video,
            subscriber_count: -1,
            stream_count: -1,
            description: None,
            published_at: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageResult<T> {
    pub items: Vec<T>,
    pub next_page: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum FormatKind {
    Audio,
    Video,
    Image,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StreamProtocol {
    Http,
    Hls,
    Dash,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOption {
    pub id: String,
    pub kind: FormatKind,
    pub title: String,
    pub info: String,
    pub ext: String,
    pub mime_type: String,
    pub url: String,
    pub audio_url: Option<String>,
    pub size_bytes: i64,
    pub audio_size_bytes: i64,
    pub bitrate: i32,
    pub height: i32,
    #[serde(default)]
    pub width: i32,
    #[serde(default)]
    pub fps: i32,
    #[serde(default)]
    pub vcodec: Option<String>,
    #[serde(default)]
    pub dynamic_range: Option<String>,
    pub label: Option<String>,
    pub protocol: StreamProtocol,
    pub extract_audio: bool,
    pub thumbnail: Option<String>,
    pub images: Vec<String>,
}

/// Returns the standard resolution height for a video frame.
/// Portrait videos (e.g. 2160x3840 or 4320x7680) use their shorter side so they map to 2160p/4320p,
/// while landscape/square videos use their height (or estimated 16:9 height when only width is present).
pub fn effective_resolution_height(width: i32, height: i32) -> i32 {
    if width > 0 && height > 0 {
        if height > width {
            width
        } else {
            height
        }
    } else if height > 0 {
        height
    } else if width > 0 {
        ((width as f64) * 9.0 / 16.0).round() as i32
    } else {
        0
    }
}

/// Returns a short tier badge ("16K", "12K", "8K", "6K", "5K", "4K", "2K", "HD")
/// handling standard 16:9, DCI, ultrawide cinema, and vertical/portrait aspect ratios.
pub fn resolution_tier_label(width: i32, height: i32) -> Option<&'static str> {
    let long_side = width.max(height);
    let short_side = if width > 0 && height > 0 {
        width.min(height)
    } else {
        height.max(width)
    };
    if short_side >= 8640 || long_side >= 15000 {
        Some("16K")
    } else if short_side >= 6480 || long_side >= 11500 {
        Some("12K")
    } else if short_side >= 4320 || long_side >= 7200 {
        Some("8K")
    } else if short_side >= 3160 || long_side >= 5760 {
        Some("6K")
    } else if short_side >= 2880 || long_side >= 4800 {
        Some("5K")
    } else if short_side >= 2160 || long_side >= 3600 {
        Some("4K")
    } else if short_side >= 1440 || long_side >= 2400 {
        Some("2K")
    } else if short_side >= 720 || long_side >= 1200 {
        Some("HD")
    } else {
        None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    pub title: String,
    pub start_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    pub language: String,
    pub label: String,
    pub url: String,
    pub mime_type: String,
    pub auto_generated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetails {
    pub item: MediaItem,
    pub description: String,
    pub like_count: i64,
    pub subscriber_count: i64,
    pub upload_date: Option<String>,
    pub playback_url: Option<String>,
    pub playback_mime: Option<String>,
    pub hls_url: Option<String>,
    pub audio_playback_url: Option<String>,
    pub options: Vec<DownloadOption>,
    pub related: Vec<MediaItem>,
    pub subtitles: Vec<SubtitleTrack>,
    pub chapters: Vec<Chapter>,
    pub headers: HashMap<String, String>,
    pub items_mode: bool,
    pub cuttable: bool,
    #[serde(default)]
    pub clip_start_ms: i64,
    #[serde(default)]
    pub clip_end_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelDetails {
    pub item: MediaItem,
    pub banner: Option<String>,
    pub description: Option<String>,
    pub videos: PageResult<MediaItem>,
    pub tabs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistDetails {
    pub item: MediaItem,
    pub videos: PageResult<MediaItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicShelf {
    pub title: String,
    pub style: String,
    pub items: Vec<MediaItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ContentType {
    Video,
    Audio,
    Image,
    Other,
}

impl ContentType {
    pub fn from_mime(mime: &str) -> Self {
        if mime.starts_with("video") {
            Self::Video
        } else if mime.starts_with("audio") {
            Self::Audio
        } else if mime.starts_with("image") {
            Self::Image
        } else {
            Self::Other
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Video => "VIDEO",
            Self::Audio => "AUDIO",
            Self::Image => "IMAGE",
            Self::Other => "OTHER",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "VIDEO" => Self::Video,
            "AUDIO" => Self::Audio,
            "IMAGE" => Self::Image,
            _ => Self::Other,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DownloadStatus {
    Queued,
    Running,
    Paused,
    WaitingNetwork,
    Merging,
    Completed,
    Failed,
}

impl DownloadStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Queued => "QUEUED",
            Self::Running => "RUNNING",
            Self::Paused => "PAUSED",
            Self::WaitingNetwork => "WAITING_NETWORK",
            Self::Merging => "MERGING",
            Self::Completed => "COMPLETED",
            Self::Failed => "FAILED",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "QUEUED" => Self::Queued,
            "RUNNING" => Self::Running,
            "PAUSED" => Self::Paused,
            "WAITING_NETWORK" => Self::WaitingNetwork,
            "MERGING" => Self::Merging,
            "COMPLETED" => Self::Completed,
            "FAILED" => Self::Failed,
            _ => Self::Queued,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: i64,
    pub title: String,
    pub page_url: Option<String>,
    pub source_host: Option<String>,
    pub thumbnail: Option<String>,
    pub url: String,
    pub audio_url: Option<String>,
    pub file_path: String,
    pub mime_type: String,
    pub content_type: ContentType,
    pub quality: Option<String>,
    pub total_bytes: i64,
    pub downloaded_bytes: i64,
    pub audio_total_bytes: i64,
    pub audio_downloaded_bytes: i64,
    pub status: DownloadStatus,
    pub error: Option<String>,
    pub duration_sec: i64,
    pub created_at: i64,
    pub completed_at: i64,
    pub in_vault: bool,
    pub deleted_at: i64,
    pub last_played_position_ms: i64,
    pub speed_bps: i64,
    pub protocol: StreamProtocol,
    pub extract_audio: bool,
    pub clip_start_ms: i64,
    pub clip_end_ms: i64,
    pub start_after: i64,
    pub headers: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadRequest {
    pub title: String,
    pub url: String,
    pub audio_url: Option<String>,
    pub ext: String,
    pub mime_type: String,
    pub page_url: Option<String>,
    pub thumbnail: Option<String>,
    pub quality: Option<String>,
    pub size_bytes: i64,
    pub audio_size_bytes: i64,
    pub duration_sec: i64,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub protocol: StreamProtocol,
    #[serde(default)]
    pub extract_audio: bool,
    #[serde(default)]
    pub clip_start_ms: i64,
    #[serde(default)]
    pub clip_end_ms: i64,
    #[serde(default)]
    pub folder: Option<String>,
    #[serde(default)]
    pub start_after: i64,
    #[serde(default)]
    pub artist: Option<String>,
    #[serde(default)]
    pub album: Option<String>,
    #[serde(default)]
    pub year: Option<String>,
    #[serde(default)]
    pub track_number: Option<i32>,
    #[serde(default)]
    pub custom_filename: Option<String>,
    #[serde(default)]
    pub target_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subscription {
    pub url: String,
    pub name: String,
    pub avatar: Option<String>,
    pub subscribed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayHistoryEntry {
    pub key: String,
    pub title: String,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub opened_at: i64,
    pub thumbnail: Option<String>,
    pub uploader: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedVideo {
    pub url: String,
    pub title: String,
    pub thumbnail: Option<String>,
    pub uploader: String,
    pub duration_sec: i64,
    pub saved_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Site {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub built_in: bool,
    pub position: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPlaylist {
    pub id: i64,
    pub name: String,
    pub is_music: bool,
    pub count: i32,
    pub covers: Vec<String>,
    pub source: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalPlaylistEntry {
    pub id: i64,
    pub item: MediaItem,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkItem {
    pub id: i64,
    pub job_id: i64,
    pub position: i32,
    pub link: String,
    pub title: Option<String>,
    pub status: String,
    pub message: Option<String>,
    pub download_id: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkJob {
    pub id: i64,
    pub name: String,
    pub folder: String,
    pub created_at: i64,
    pub quality: String,
    pub items: Vec<BulkItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolsStatus {
    pub ffmpeg_version: Option<String>,
    pub ffmpeg_path: Option<String>,
    pub ytdlp_version: Option<String>,
    pub ytdlp_path: Option<String>,
    pub app_data_dir: String,
    pub default_download_dir: String,
    pub default_audio_download_dir: String,
    pub proxy_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchProgress {
    pub total: usize,
    pub added: usize,
    pub failed: usize,
    pub running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackedSource {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub kind: String,
    pub avatar: Option<String>,
    pub auto_add: bool,
    pub save_as_audio: bool,
    pub subfolder: String,
    pub interval_min: i32,
    pub last_checked_at: i64,
    pub known_count: i32,
    pub new_items: Vec<MediaItem>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackedSourceInput {
    pub url: String,
    pub title: String,
    pub kind: String,
    pub avatar: Option<String>,
    pub auto_add: bool,
    pub save_as_audio: bool,
    pub subfolder: String,
    pub interval_min: i32,
    #[serde(default)]
    pub known_urls: Vec<String>,
}
