mod commands;
mod db;
mod downloader;
mod media_proxy;
mod models;
mod paths;
mod yt_innertube;
mod ytdlp;

use commands::AppState;
use db::Database;
use downloader::DownloadEngine;
use media_proxy::{start_media_proxy, MediaProxyState};
use std::sync::Arc;
use tauri::Manager;
use yt_innertube::InnertubeClient;
use ytdlp::YtDlpEngine;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(15))
        .pool_max_idle_per_host(16)
        .tcp_nodelay(true)
        .build()
        .expect("Failed to create HTTP client");

    let db = Arc::new(Database::open().expect("Failed to open QuickTube database"));
    let innertube = Arc::new(InnertubeClient::new(http.clone()));
    let ytdlp = Arc::new(YtDlpEngine::new(http.clone()));
    let downloads = DownloadEngine::new(Arc::clone(&db), http.clone(), Arc::clone(&ytdlp));
    let proxy = MediaProxyState::new(http.clone());

    let proxy_clone = proxy.clone();
    let proxy_port = tauri::async_runtime::block_on(async move {
        start_media_proxy(proxy_clone)
            .await
            .expect("Failed to start local media proxy")
    });

    let downloads_setup = Arc::clone(&downloads);
    let ytdlp_setup = Arc::clone(&ytdlp);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(AppState {
            db,
            innertube,
            ytdlp,
            downloads,
            proxy,
            proxy_port,
        })
        .setup(move |app| {
            // Register pre-integrated ffmpeg.exe from app resources
            if let Ok(res_dir) = app.path().resource_dir() {
                for rel in ["resources/ffmpeg.exe", "ffmpeg.exe"] {
                    let candidate = res_dir.join(rel);
                    if candidate.is_file() {
                        paths::set_bundled_ffmpeg(candidate);
                        break;
                    }
                }
            }

            downloads_setup.attach_app(app.handle().clone());

            // Silently ensure yt-dlp (and fallback ffmpeg if ever missing) exist in background
            tauri::async_runtime::spawn(async move {
                if paths::resolve_ytdlp().is_none() {
                    let _ = ytdlp_setup.update_ytdlp().await;
                }
                if paths::resolve_ffmpeg().is_none() {
                    let _ = ytdlp_setup.install_ffmpeg().await;
                }
            });

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Downloader");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::get_tools_status,
            commands::update_ytdlp,
            commands::install_ffmpeg,
            commands::show_in_folder,
            commands::open_with_system,
            commands::read_text_file,
            commands::write_text_file,
            commands::check_file_exists,
            commands::perform_after_download_action,
            commands::register_stream_url,
            commands::local_file_stream_url,
            commands::get_suggestions,
            commands::search_media,
            commands::get_feed,
            commands::get_music_mood,
            commands::get_video_details,
            commands::resolve_download_url,
            commands::get_channel_details,
            commands::get_channel_tab,
            commands::get_playlist_details,
            commands::get_full_playlist,
            commands::list_downloads,
            commands::find_existing_download,
            commands::enqueue_download,
            commands::pause_download,
            commands::resume_download,
            commands::pause_all_downloads,
            commands::resume_all_downloads,
            commands::stop_waiting_downloads,
            commands::remove_downloads,
            commands::save_download_position,
            commands::enqueue_batch_download,
            commands::get_batch_progress,
            commands::list_download_history,
            commands::clear_download_history,
            commands::list_tracked_sources,
            commands::add_tracked_source,
            commands::update_tracked_source,
            commands::delete_tracked_source,
            commands::clear_tracked_new_items,
            commands::check_tracked_source,
            commands::list_bulk_jobs,
            commands::get_bulk_job,
            commands::start_bulk_job,
            commands::retry_bulk_job,
            commands::delete_bulk_job,
            commands::list_local_playlists,
            commands::create_local_playlist,
            commands::import_local_playlist,
            commands::rename_local_playlist,
            commands::delete_local_playlist,
            commands::get_local_playlist_entries,
            commands::add_to_local_playlist,
            commands::remove_local_playlist_entry,
            commands::list_subscriptions,
            commands::get_subscriptions_feed,
            commands::subscribe_channel,
            commands::unsubscribe_channel,
            commands::list_play_history,
            commands::upsert_play_history,
            commands::remove_play_history,
            commands::clear_play_history,
            commands::list_saved_videos,
            commands::toggle_saved_video,
            commands::list_search_history,
            commands::add_search_history,
            commands::remove_search_history,
            commands::clear_search_history,
            commands::list_sites,
            commands::add_site,
            commands::delete_site,
        ])
        .run(tauri::generate_context!())
        .expect("error while running QuickTube");
}
