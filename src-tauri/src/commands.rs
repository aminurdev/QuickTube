use crate::db::Database;
use crate::downloader::DownloadEngine;
use crate::media_proxy::MediaProxyState;
use crate::models::*;
use crate::paths;
use crate::yt_innertube::InnertubeClient;
use crate::ytdlp::YtDlpEngine;
use std::collections::HashMap;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::sync::Arc;
use tauri::{AppHandle, State};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct AppState {
    pub db: Arc<Database>,
    pub innertube: Arc<InnertubeClient>,
    pub ytdlp: Arc<YtDlpEngine>,
    pub downloads: Arc<DownloadEngine>,
    pub proxy: MediaProxyState,
    pub proxy_port: u16,
}

// ---------------- Settings & Tools ----------------

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.db.load_settings()
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), String> {
    state.db.save_settings(&settings)
}

#[tauri::command]
pub async fn get_tools_status(state: State<'_, AppState>) -> Result<ToolsStatus, String> {
    let (ffmpeg_version, ytdlp_version) =
        tokio::join!(state.ytdlp.ffmpeg_version(), state.ytdlp.ytdlp_version());
    Ok(ToolsStatus {
        ffmpeg_version,
        ffmpeg_path: paths::resolve_ffmpeg().map(|p| p.to_string_lossy().to_string()),
        ytdlp_version,
        ytdlp_path: paths::resolve_ytdlp().map(|p| p.to_string_lossy().to_string()),
        app_data_dir: paths::app_data_dir().to_string_lossy().to_string(),
        default_download_dir: paths::default_download_dir().to_string_lossy().to_string(),
        default_audio_download_dir: paths::default_audio_download_dir().to_string_lossy().to_string(),
        proxy_port: state.proxy_port,
    })
}

#[tauri::command]
pub async fn update_ytdlp(state: State<'_, AppState>) -> Result<String, String> {
    state.ytdlp.update_ytdlp().await
}

#[tauri::command]
pub async fn install_ffmpeg(state: State<'_, AppState>) -> Result<String, String> {
    state.ytdlp.install_ffmpeg().await
}

#[cfg(windows)]
fn to_explorer_path(p: &std::path::Path) -> String {
    let resolved = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let s = resolved.to_string_lossy().to_string();
    let stripped = s.strip_prefix(r"\\?\").unwrap_or(&s);
    stripped.replace('/', "\\")
}

#[tauri::command]
pub fn show_in_folder(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    let p = std::path::Path::new(trimmed);
    #[cfg(windows)]
    {
        if !trimmed.is_empty() && p.is_file() {
            let clean = to_explorer_path(p);
            std::process::Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{}\"", clean))
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            let dir = if !trimmed.is_empty() && p.is_dir() {
                p.to_path_buf()
            } else if let Some(parent) = p.parent().filter(|x| x.is_dir()) {
                parent.to_path_buf()
            } else {
                paths::default_download_dir()
            };
            let clean = to_explorer_path(&dir);
            std::process::Command::new("explorer.exe")
                .raw_arg(format!("\"{}\"", clean))
                .spawn()
                .map_err(|e| e.to_string())?;
        }
    }
    #[cfg(target_os = "macos")]
    {
        if p.is_file() {
            std::process::Command::new("open")
                .args(["-R", &path])
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            let dir = if p.is_dir() { p.to_path_buf() } else { paths::default_download_dir() };
            std::process::Command::new("open")
                .arg(dir)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = if p.is_dir() {
            p.to_path_buf()
        } else {
            p.parent()
                .map(|x| x.to_path_buf())
                .unwrap_or_else(paths::default_download_dir)
        };
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn open_with_system(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn check_file_exists(path: String) -> bool {
    std::path::Path::new(&path).is_file()
}

#[tauri::command]
pub fn perform_after_download_action(app: AppHandle, action: String) -> Result<(), String> {
    match action.as_str() {
        "QUIT" => {
            app.exit(0);
            Ok(())
        }
        "SLEEP" => {
            #[cfg(windows)]
            {
                let _ = std::process::Command::new("rundll32.exe")
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
            #[cfg(target_os = "macos")]
            {
                let _ = std::process::Command::new("pmset").arg("sleepnow").spawn();
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                let _ = std::process::Command::new("systemctl").arg("suspend").spawn();
            }
            Ok(())
        }
        "SHUTDOWN" => {
            #[cfg(windows)]
            {
                let _ = std::process::Command::new("shutdown")
                    .args(["/s", "/t", "10"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
            #[cfg(target_os = "macos")]
            {
                let _ = std::process::Command::new("osascript")
                    .args(["-e", "tell app \"System Events\" to shut down"])
                    .spawn();
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                let _ = std::process::Command::new("systemctl").arg("poweroff").spawn();
            }
            Ok(())
        }
        _ => Ok(()),
    }
}

// ---------------- Media Proxy Helpers ----------------

#[tauri::command]
pub fn register_stream_url(
    state: State<'_, AppState>,
    url: String,
    headers: HashMap<String, String>,
    mime: Option<String>,
) -> String {
    let token = state.proxy.register_stream(url, headers, mime);
    format!("http://127.0.0.1:{}/stream?token={}", state.proxy_port, token)
}

#[tauri::command]
pub fn local_file_stream_url(state: State<'_, AppState>, path: String) -> String {
    let encoded = url::form_urlencoded::byte_serialize(path.as_bytes()).collect::<String>();
    format!("http://127.0.0.1:{}/file?path={}", state.proxy_port, encoded)
}

// ---------------- YouTube / Discovery / Extraction ----------------

#[tauri::command]
pub async fn get_suggestions(state: State<'_, AppState>, query: String) -> Result<Vec<String>, String> {
    state.innertube.suggestions(&query).await
}

#[tauri::command]
pub async fn search_media(
    state: State<'_, AppState>,
    query: String,
    filter: String,
    continuation: Option<String>,
) -> Result<PageResult<MediaItem>, String> {
    let gl = state.db.load_settings().content_region;
    state
        .innertube
        .search(&query, &filter, continuation.as_deref(), &gl)
        .await
}

#[tauri::command]
pub async fn get_feed(
    state: State<'_, AppState>,
    category: String,
    continuation: Option<String>,
) -> Result<PageResult<MediaItem>, String> {
    let gl = state.db.load_settings().content_region;
    let history = state.db.list_play_history().unwrap_or_default();
    let subs = state.db.list_subscriptions().unwrap_or_default();
    state
        .innertube
        .feed(&category, &history, &subs, continuation.as_deref(), &gl)
        .await
}

#[tauri::command]
pub async fn get_music_mood(state: State<'_, AppState>, mood: usize) -> Result<Vec<MusicShelf>, String> {
    let gl = state.db.load_settings().content_region;
    state.innertube.music_mood(mood, &gl).await
}

#[tauri::command]
pub async fn get_video_details(
    state: State<'_, AppState>,
    url: String,
    force_refresh: Option<bool>,
) -> Result<VideoDetails, String> {
    let gl = state.db.load_settings().content_region;
    let force = force_refresh.unwrap_or(false);
    if paths::is_youtube_url(&url) {
        let (ytdlp_res, next_res) = tokio::join!(
            state.ytdlp.extract(&url, force),
            state.innertube.video_next(&url, &gl)
        );
        let mut details = ytdlp_res?;
        if let Ok(next) = next_res {
            if details.item.title.is_empty() && !next.title.is_empty() {
                details.item.title = next.title;
            }
            if details.item.uploader.is_empty() && !next.uploader.is_empty() {
                details.item.uploader = next.uploader;
            }
            if !next.description.is_empty() {
                details.description = next.description;
            }
            if next.uploader_avatar.is_some() {
                details.item.uploader_avatar = next.uploader_avatar;
            }
            if details.item.uploader_url.is_none() {
                details.item.uploader_url = next.uploader_url;
            }
            if next.subscriber_count >= 0 {
                details.subscriber_count = next.subscriber_count;
                details.item.subscriber_count = next.subscriber_count;
            }
            if next.view_count >= 0 && details.item.view_count < 0 {
                details.item.view_count = next.view_count;
            }
            if next.like_count >= 0 && details.like_count < 0 {
                details.like_count = next.like_count;
            }
            if next.upload_date.is_some() {
                details.upload_date = next.upload_date;
            }
            details.related = next.related;
            if details.chapters.is_empty() && !next.chapters.is_empty() {
                details.chapters = next.chapters;
            }
        }
        Ok(details)
    } else {
        state.ytdlp.extract(&url, force).await
    }
}

#[tauri::command]
pub async fn resolve_download_url(
    state: State<'_, AppState>,
    url: String,
    force_refresh: Option<bool>,
) -> Result<VideoDetails, String> {
    let norm = paths::normalize_url(&url);
    state
        .ytdlp
        .extract(&norm, force_refresh.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn get_channel_details(
    state: State<'_, AppState>,
    url: String,
) -> Result<ChannelDetails, String> {
    let gl = state.db.load_settings().content_region;
    state.innertube.channel_details(&url, &gl).await
}

#[tauri::command]
pub async fn get_channel_tab(
    state: State<'_, AppState>,
    url: String,
    tab: String,
    continuation: Option<String>,
) -> Result<PageResult<MediaItem>, String> {
    let gl = state.db.load_settings().content_region;
    state
        .innertube
        .channel_videos(&url, &tab, continuation.as_deref(), &gl)
        .await
}

#[tauri::command]
pub async fn get_playlist_details(
    state: State<'_, AppState>,
    url: String,
    continuation: Option<String>,
) -> Result<PlaylistDetails, String> {
    let gl = state.db.load_settings().content_region;
    if paths::is_youtube_url(&url) {
        if let Ok(pl) = state
            .innertube
            .playlist_details(&url, continuation.as_deref(), &gl)
            .await
        {
            if !pl.videos.items.is_empty() || continuation.is_some() {
                return Ok(pl);
            }
        }
    }
    let (title, items) = state.ytdlp.extract_playlist_items(&url).await?;
    let count = items.len() as i64;
    let thumb = items.first().and_then(|i| i.thumbnail.clone());
    Ok(PlaylistDetails {
        item: MediaItem {
            url,
            title,
            thumbnail: thumb,
            kind: ItemKind::Playlist,
            stream_count: count,
            ..Default::default()
        },
        videos: PageResult {
            items,
            next_page: None,
        },
    })
}

#[tauri::command]
pub async fn get_full_playlist(
    state: State<'_, AppState>,
    url: String,
) -> Result<PlaylistDetails, String> {
    let norm = paths::normalize_url(&url);
    let gl = state.db.load_settings().content_region;

    if paths::is_youtube_url(&norm) {
        if let Ok(mut first) = state.innertube.playlist_details(&norm, None, &gl).await {
            if !first.videos.items.is_empty() {
                let mut seen: std::collections::HashSet<String> = first
                    .videos
                    .items
                    .iter()
                    .map(|i| i.url.clone())
                    .collect();
                let mut next = first.videos.next_page.take();
                let mut pages = 0;
                while let Some(tok) = next {
                    if pages >= 5 || first.videos.items.len() >= 500 {
                        break;
                    }
                    pages += 1;
                    match state
                        .innertube
                        .playlist_details(&norm, Some(&tok), &gl)
                        .await
                    {
                        Ok(more) => {
                            for item in more.videos.items {
                                if seen.insert(item.url.clone()) {
                                    first.videos.items.push(item);
                                }
                            }
                            next = more.videos.next_page;
                        }
                        Err(_) => break,
                    }
                }
                first.item.stream_count = first.videos.items.len() as i64;
                first.videos.next_page = None;
                return Ok(first);
            }
        }
    }

    let (title, items) = state.ytdlp.extract_playlist_items(&norm).await?;
    if items.is_empty() {
        return Err("No videos found in this playlist".to_string());
    }
    let count = items.len() as i64;
    let thumb = items.first().and_then(|i| i.thumbnail.clone());
    Ok(PlaylistDetails {
        item: MediaItem {
            url: norm,
            title,
            thumbnail: thumb,
            kind: ItemKind::Playlist,
            stream_count: count,
            ..Default::default()
        },
        videos: PageResult {
            items,
            next_page: None,
        },
    })
}

// ---------------- Downloads ----------------

#[tauri::command]
pub fn list_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadTask>, String> {
    let speeds = state.downloads.current_speeds();
    let mut list = state.db.list_downloads()?;
    for t in &mut list {
        if let Some(&bps) = speeds.get(&t.id) {
            t.speed_bps = bps;
        }
    }
    Ok(list)
}

#[tauri::command]
pub fn find_existing_download(
    state: State<'_, AppState>,
    page_url: Option<String>,
    title: String,
    quality: Option<String>,
) -> Option<DownloadTask> {
    state
        .db
        .find_existing_download(page_url.as_deref(), &title, quality.as_deref())
}

#[tauri::command]
pub async fn enqueue_download(
    state: State<'_, AppState>,
    request: DownloadRequest,
) -> Result<i64, String> {
    state.downloads.enqueue(request).await
}

#[tauri::command]
pub async fn pause_download(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.downloads.pause(id).await;
    Ok(())
}

#[tauri::command]
pub async fn resume_download(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.downloads.resume(id).await;
    Ok(())
}

#[tauri::command]
pub async fn pause_all_downloads(state: State<'_, AppState>) -> Result<(), String> {
    state.downloads.pause_all().await;
    Ok(())
}

#[tauri::command]
pub async fn resume_all_downloads(state: State<'_, AppState>) -> Result<(), String> {
    state.downloads.resume_all().await;
    Ok(())
}

#[tauri::command]
pub async fn remove_downloads(
    state: State<'_, AppState>,
    ids: Vec<i64>,
    delete_file: Option<bool>,
) -> Result<(), String> {
    state
        .downloads
        .remove(&ids, delete_file.unwrap_or(false))
        .await;
    Ok(())
}

#[tauri::command]
pub fn save_download_position(state: State<'_, AppState>, id: i64, position_ms: i64) {
    state.db.save_download_position(id, position_ms);
}

#[tauri::command]
pub fn enqueue_batch_download(
    state: State<'_, AppState>,
    items: Vec<MediaItem>,
    quality: String,
) {
    state.downloads.enqueue_batch(items, quality);
}

#[tauri::command]
pub fn get_batch_progress(state: State<'_, AppState>) -> BatchProgress {
    state.downloads.current_batch_progress()
}

// ---------------- Bulk Downloads ----------------

#[tauri::command]
pub fn list_bulk_jobs(state: State<'_, AppState>) -> Result<Vec<BulkJob>, String> {
    state.db.list_bulk_jobs()
}

#[tauri::command]
pub fn get_bulk_job(state: State<'_, AppState>, id: i64) -> Result<Option<BulkJob>, String> {
    state.db.get_bulk_job(id)
}

#[tauri::command]
pub async fn start_bulk_job(
    state: State<'_, AppState>,
    name: String,
    links: Vec<String>,
    quality: String,
) -> Result<i64, String> {
    state.downloads.start_bulk(name, links, quality).await
}

#[tauri::command]
pub fn retry_bulk_job(state: State<'_, AppState>, id: i64) {
    state.downloads.retry_bulk(id);
}

#[tauri::command]
pub fn delete_bulk_job(state: State<'_, AppState>, id: i64) {
    state.db.delete_bulk_job(id);
}

// ---------------- Local Playlists ----------------

#[tauri::command]
pub fn list_local_playlists(
    state: State<'_, AppState>,
    is_music: Option<bool>,
) -> Result<Vec<LocalPlaylist>, String> {
    state.db.list_local_playlists(is_music)
}

#[tauri::command]
pub fn create_local_playlist(
    state: State<'_, AppState>,
    name: String,
    is_music: bool,
) -> Result<i64, String> {
    state.db.create_local_playlist(&name, is_music, None)
}

#[tauri::command]
pub async fn import_local_playlist(
    state: State<'_, AppState>,
    url: String,
    is_music: bool,
) -> Result<i64, String> {
    let norm = paths::normalize_url(&url);
    let gl = state.db.load_settings().content_region;
    let (name, items) = if paths::is_youtube_url(&norm) {
        let p = state.innertube.playlist_details(&norm, None, &gl).await?;
        (p.item.title, p.videos.items)
    } else {
        state.ytdlp.extract_playlist_items(&norm).await?
    };
    if items.is_empty() {
        return Err("No items found in that playlist".to_string());
    }
    let id = state
        .db
        .create_local_playlist(&name, is_music, Some(&norm))?;
    for item in &items {
        let _ = state.db.add_to_local_playlist(id, item);
    }
    Ok(id)
}

#[tauri::command]
pub fn rename_local_playlist(
    state: State<'_, AppState>,
    id: i64,
    name: String,
) -> Result<(), String> {
    state.db.rename_local_playlist(id, &name)
}

#[tauri::command]
pub fn delete_local_playlist(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.delete_local_playlist(id)
}

#[tauri::command]
pub fn get_local_playlist_entries(
    state: State<'_, AppState>,
    playlist_id: i64,
) -> Result<Vec<LocalPlaylistEntry>, String> {
    state.db.get_local_playlist_entries(playlist_id)
}

#[tauri::command]
pub fn add_to_local_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    item: MediaItem,
) -> Result<(), String> {
    state.db.add_to_local_playlist(playlist_id, &item)
}

#[tauri::command]
pub fn remove_local_playlist_entry(state: State<'_, AppState>, entry_id: i64) -> Result<(), String> {
    state.db.remove_local_playlist_entry(entry_id)
}

// ---------------- Subscriptions, History, Saved, Sites ----------------

#[tauri::command]
pub fn list_subscriptions(state: State<'_, AppState>) -> Result<Vec<Subscription>, String> {
    state.db.list_subscriptions()
}

#[tauri::command]
pub async fn get_subscriptions_feed(state: State<'_, AppState>) -> Result<Vec<MediaItem>, String> {
    let gl = state.db.load_settings().content_region;
    let subs = state.db.list_subscriptions()?;
    state.innertube.subscriptions_feed(&subs, &gl).await
}

#[tauri::command]
pub fn subscribe_channel(
    state: State<'_, AppState>,
    url: String,
    name: String,
    avatar: Option<String>,
) -> Result<(), String> {
    state.db.subscribe(&url, &name, avatar.as_deref())
}

#[tauri::command]
pub fn unsubscribe_channel(state: State<'_, AppState>, url: String) -> Result<(), String> {
    state.db.unsubscribe(&url)
}

#[tauri::command]
pub fn list_play_history(state: State<'_, AppState>) -> Result<Vec<PlayHistoryEntry>, String> {
    state.db.list_play_history()
}

#[tauri::command]
pub fn upsert_play_history(
    state: State<'_, AppState>,
    entry: PlayHistoryEntry,
) -> Result<(), String> {
    if !state.db.load_settings().play_history {
        return Ok(());
    }
    state.db.upsert_play_history(&entry)
}

#[tauri::command]
pub fn remove_play_history(state: State<'_, AppState>, keys: Vec<String>) -> Result<(), String> {
    state.db.remove_play_history(&keys)
}

#[tauri::command]
pub fn clear_play_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_play_history()
}

#[tauri::command]
pub fn list_saved_videos(state: State<'_, AppState>) -> Result<Vec<SavedVideo>, String> {
    state.db.list_saved_videos()
}

#[tauri::command]
pub fn toggle_saved_video(state: State<'_, AppState>, video: SavedVideo) -> Result<bool, String> {
    state.db.toggle_saved_video(&video)
}

#[tauri::command]
pub fn list_search_history(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    state.db.list_search_history()
}

#[tauri::command]
pub fn add_search_history(state: State<'_, AppState>, query: String) -> Result<(), String> {
    state.db.add_search_history(&query)
}

#[tauri::command]
pub fn remove_search_history(state: State<'_, AppState>, query: String) -> Result<(), String> {
    state.db.remove_search_history(&query)
}

#[tauri::command]
pub fn clear_search_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_search_history()
}

#[tauri::command]
pub fn list_sites(state: State<'_, AppState>) -> Result<Vec<Site>, String> {
    state.db.list_sites()
}

#[tauri::command]
pub fn add_site(state: State<'_, AppState>, name: String, url: String) -> Result<Site, String> {
    state.db.add_site(&name, &paths::normalize_url(&url))
}

#[tauri::command]
pub fn delete_site(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.delete_site(id)
}

// ---------------- MediaHuman Parity: Stop Waiting, History, Tracking ----------------

#[tauri::command]
pub async fn stop_waiting_downloads(state: State<'_, AppState>) -> Result<(), String> {
    state.downloads.stop_waiting().await;
    Ok(())
}

#[tauri::command]
pub fn list_download_history(state: State<'_, AppState>) -> Result<Vec<DownloadTask>, String> {
    state.db.list_download_history()
}

#[tauri::command]
pub fn clear_download_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_download_history()
}

#[tauri::command]
pub fn list_tracked_sources(state: State<'_, AppState>) -> Result<Vec<TrackedSource>, String> {
    state.db.list_tracked_sources()
}

#[tauri::command]
pub fn add_tracked_source(
    state: State<'_, AppState>,
    input: TrackedSourceInput,
) -> Result<TrackedSource, String> {
    state.db.add_tracked_source(&input)
}

#[tauri::command]
pub fn update_tracked_source(
    state: State<'_, AppState>,
    id: i64,
    auto_add: bool,
    save_as_audio: bool,
    subfolder: String,
    interval_min: i32,
) -> Result<(), String> {
    state
        .db
        .update_tracked_source_options(id, auto_add, save_as_audio, &subfolder, interval_min)
}

#[tauri::command]
pub fn delete_tracked_source(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.delete_tracked_source(id)
}

#[tauri::command]
pub fn clear_tracked_new_items(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.clear_tracked_new_items(id)
}

#[tauri::command]
pub async fn check_tracked_source(
    state: State<'_, AppState>,
    id: i64,
) -> Result<TrackedSource, String> {
    let Some((src, known_urls)) = state.db.get_tracked_source_raw(id)? else {
        return Err("Tracked source not found".to_string());
    };
    let gl = state.db.load_settings().content_region;
    let items: Vec<MediaItem> = if src.kind == "CHANNEL" {
        if let Ok(ch) = state.innertube.channel_details(&src.url, &gl).await {
            ch.videos.items
        } else {
            state
                .ytdlp
                .extract_playlist_items(&src.url)
                .await
                .map(|(_, v)| v)
                .unwrap_or_default()
        }
    } else if let Ok(pl) = state.innertube.playlist_details(&src.url, None, &gl).await {
        pl.videos.items
    } else {
        state
            .ytdlp
            .extract_playlist_items(&src.url)
            .await
            .map(|(_, v)| v)
            .unwrap_or_default()
    };

    let known_set: std::collections::HashSet<&str> = known_urls.iter().map(|s| s.as_str()).collect();
    let mut updated_known = known_urls.clone();
    let mut discovered: Vec<MediaItem> = src.new_items.clone();
    let mut existing_new: std::collections::HashSet<String> =
        discovered.iter().map(|i| i.url.clone()).collect();

    for item in items {
        if !known_set.contains(item.url.as_str()) {
            updated_known.push(item.url.clone());
            if existing_new.insert(item.url.clone()) {
                discovered.push(item);
            }
        }
    }

    state
        .db
        .update_tracked_source_state(id, &updated_known, &discovered)?;
    let (fresh, _) = state
        .db
        .get_tracked_source_raw(id)?
        .ok_or_else(|| "Tracked source not found".to_string())?;
    Ok(fresh)
}
