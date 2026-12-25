use crate::db::Database;
use crate::models::*;
use crate::paths;
use crate::ytdlp::YtDlpEngine;
use futures_util::StreamExt;
use reqwest::Client;
use std::collections::{HashMap, VecDeque};
use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::process::Command;
use tauri::async_runtime::JoinHandle;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
const CHUNK_SIZE: u64 = 4 * 1024 * 1024; // 4 MB chunks (avoids YouTube CDN throttling)
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub struct DownloadEngine {
    db: Arc<Database>,
    http: Client,
    ytdlp: Arc<YtDlpEngine>,
    app: Mutex<Option<AppHandle>>,
    jobs: Mutex<HashMap<i64, JoinHandle<()>>>,
    speeds: Arc<Mutex<HashMap<i64, i64>>>,
    name_lock: tokio::sync::Mutex<()>,
    schedule_lock: tokio::sync::Mutex<()>,
    reschedule_notify: Arc<tokio::sync::Notify>,
    batch_state: Arc<Mutex<BatchProgress>>,
}

impl DownloadEngine {
    pub fn new(db: Arc<Database>, http: Client, ytdlp: Arc<YtDlpEngine>) -> Arc<Self> {
        Arc::new(Self {
            db,
            http,
            ytdlp,
            app: Mutex::new(None),
            jobs: Mutex::new(HashMap::new()),
            speeds: Arc::new(Mutex::new(HashMap::new())),
            name_lock: tokio::sync::Mutex::new(()),
            schedule_lock: tokio::sync::Mutex::new(()),
            reschedule_notify: Arc::new(tokio::sync::Notify::new()),
            batch_state: Arc::new(Mutex::new(BatchProgress {
                total: 0,
                added: 0,
                failed: 0,
                running: false,
            })),
        })
    }

    pub fn attach_app(self: &Arc<Self>, handle: AppHandle) {
        *self.app.lock().unwrap() = Some(handle);
        let engine = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            // Reset interrupted active downloads to QUEUED
            if let Ok(active) = engine.db.downloads_by_status(&[
                DownloadStatus::Running,
                DownloadStatus::Merging,
                DownloadStatus::WaitingNetwork,
            ]) {
                for t in active {
                    engine
                        .db
                        .update_download_status(t.id, DownloadStatus::Queued, None);
                }
            }
            engine.reschedule().await;

            // Reactive + periodic scheduler for queued & "Download later" tasks
            loop {
                tokio::select! {
                    _ = engine.reschedule_notify.notified() => {}
                    _ = tokio::time::sleep(std::time::Duration::from_secs(15)) => {}
                }
                engine.reschedule().await;
            }
        });
    }

    fn emit_updated(&self) {
        if let Some(app) = self.app.lock().unwrap().as_ref() {
            let _ = app.emit("downloads-updated", ());
        }
    }

    fn emit_speeds(&self) {
        if let Some(app) = self.app.lock().unwrap().as_ref() {
            let map = self.speeds.lock().unwrap().clone();
            let _ = app.emit("download-speeds", map);
        }
    }

    fn emit_bulk_updated(&self) {
        if let Some(app) = self.app.lock().unwrap().as_ref() {
            let _ = app.emit("bulk-updated", ());
        }
    }

    fn emit_batch_progress(&self) {
        if let Some(app) = self.app.lock().unwrap().as_ref() {
            let state = self.batch_state.lock().unwrap().clone();
            let _ = app.emit("batch-progress", state);
        }
    }

    pub fn current_speeds(&self) -> HashMap<i64, i64> {
        self.speeds.lock().unwrap().clone()
    }

    pub fn current_batch_progress(&self) -> BatchProgress {
        self.batch_state.lock().unwrap().clone()
    }

    #[allow(dead_code)]
    pub async fn import_download_folder(&self) {
        let settings = self.db.load_settings();
        let root = if settings.download_dir.trim().is_empty() {
            paths::default_download_dir()
        } else {
            PathBuf::from(&settings.download_dir)
        };
        let Ok(entries) = std::fs::read_dir(&root) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            let mime = match ext.as_str() {
                "mp4" | "m4v" => "video/mp4",
                "webm" => "video/webm",
                "mkv" => "video/x-matroska",
                "mov" => "video/quicktime",
                "mp3" => "audio/mpeg",
                "m4a" => "audio/mp4",
                "aac" => "audio/aac",
                "opus" | "ogg" => "audio/ogg",
                "flac" => "audio/flac",
                "wav" => "audio/wav",
                _ => continue,
            };
            let abs = path.to_string_lossy().to_string();
            if self.db.count_with_path(&abs) > 0 {
                continue;
            }
            let size = entry.metadata().map(|m| m.len() as i64).unwrap_or(-1);
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Media")
                .trim_end_matches(paths::BRANDING_FILE_SUFFIX)
                .to_string();
            let task = DownloadTask {
                id: 0,
                title: stem,
                page_url: None,
                source_host: Some("Local".to_string()),
                thumbnail: None,
                url: String::new(),
                audio_url: None,
                file_path: abs,
                mime_type: mime.to_string(),
                content_type: ContentType::from_mime(mime),
                quality: Some(ext.to_uppercase()),
                total_bytes: size,
                downloaded_bytes: size,
                audio_total_bytes: -1,
                audio_downloaded_bytes: 0,
                status: DownloadStatus::Completed,
                error: None,
                duration_sec: -1,
                created_at: paths::now_ms(),
                completed_at: paths::now_ms(),
                in_vault: false,
                deleted_at: 0,
                last_played_position_ms: 0,
                speed_bps: 0,
                protocol: StreamProtocol::Http,
                extract_audio: false,
                clip_start_ms: 0,
                clip_end_ms: 0,
                start_after: 0,
                headers: HashMap::new(),
            };
            let _ = self.db.insert_download(&task);
        }
        self.emit_updated();
    }

    pub async fn enqueue(self: &Arc<Self>, mut req: DownloadRequest) -> Result<i64, String> {
        let id = {
            let _guard = self.name_lock.lock().await;
            let settings = self.db.load_settings();
            let is_audio = req.extract_audio || req.mime_type.starts_with("audio/");
            let root = if let Some(td) = req.target_dir.as_deref().filter(|s| !s.trim().is_empty()) {
                PathBuf::from(td)
            } else if is_audio {
                if !settings.audio_download_dir.trim().is_empty() {
                    PathBuf::from(&settings.audio_download_dir)
                } else if !settings.download_dir.trim().is_empty() {
                    PathBuf::from(&settings.download_dir)
                } else {
                    paths::default_audio_download_dir()
                }
            } else if !settings.download_dir.trim().is_empty() {
                PathBuf::from(&settings.download_dir)
            } else {
                paths::default_download_dir()
            };
            let _ = std::fs::create_dir_all(&root);
            let dir = match &req.folder {
                Some(f) if !f.trim().is_empty() => {
                    let sub = root.join(paths::safe_filename(f, 80));
                    let _ = std::fs::create_dir_all(&sub);
                    sub
                }
                _ => root,
            };

            let ext = if req.ext.trim().is_empty() {
                "mp4"
            } else {
                req.ext.trim()
            };

            let stem_base = if let Some(custom) = req.custom_filename.as_deref().filter(|s| !s.trim().is_empty()) {
                paths::safe_filename(custom, 140)
            } else {
                let base = paths::safe_filename(&req.title, 120);
                base
            };

            let mut file = dir.join(format!("{}.{}", stem_base, ext));
            let mut n = 1;
            while file.exists() || self.db.count_with_path(&file.to_string_lossy()) > 0 {
                file = dir.join(format!("{} ({}).{}", stem_base, n, ext));
                n += 1;
            }

            // Persist optional ID3/media tags in headers map (stripped before HTTP requests)
            if let Some(a) = req.artist.as_deref().filter(|s| !s.trim().is_empty()) {
                req.headers.insert("x-qt-tag-artist".to_string(), a.trim().to_string());
            }
            if let Some(a) = req.album.as_deref().filter(|s| !s.trim().is_empty()) {
                req.headers.insert("x-qt-tag-album".to_string(), a.trim().to_string());
            }
            if let Some(y) = req.year.as_deref().filter(|s| !s.trim().is_empty()) {
                req.headers.insert("x-qt-tag-year".to_string(), y.trim().to_string());
            }
            if let Some(t) = req.track_number.filter(|&v| v > 0) {
                req.headers.insert("x-qt-tag-track".to_string(), t.to_string());
            }

            let source_host = paths::url_host(req.page_url.as_deref().unwrap_or(&req.url));
            let task = DownloadTask {
                id: 0,
                title: req.title.clone(),
                page_url: req.page_url.clone(),
                source_host,
                thumbnail: req.thumbnail.clone(),
                url: req.url.clone(),
                audio_url: req.audio_url.clone(),
                file_path: file.to_string_lossy().to_string(),
                mime_type: req.mime_type.clone(),
                content_type: ContentType::from_mime(&req.mime_type),
                quality: req.quality.clone(),
                total_bytes: req.size_bytes,
                downloaded_bytes: 0,
                audio_total_bytes: if req.audio_url.is_some() {
                    req.audio_size_bytes
                } else {
                    -1
                },
                audio_downloaded_bytes: 0,
                status: DownloadStatus::Queued,
                error: None,
                duration_sec: req.duration_sec,
                created_at: paths::now_ms(),
                completed_at: 0,
                in_vault: false,
                deleted_at: 0,
                last_played_position_ms: 0,
                speed_bps: 0,
                protocol: req.protocol,
                extract_audio: req.extract_audio,
                clip_start_ms: req.clip_start_ms,
                clip_end_ms: req.clip_end_ms,
                start_after: req.start_after,
                headers: req.headers,
            };
            self.db.insert_download(&task)?
        };
        self.emit_updated();
        self.reschedule().await;
        Ok(id)
    }

    pub async fn pause(self: &Arc<Self>, id: i64) {
        if let Some(h) = self.jobs.lock().unwrap().remove(&id) {
            h.abort();
        }
        self.speeds.lock().unwrap().remove(&id);
        self.db
            .update_download_status(id, DownloadStatus::Paused, None);
        self.emit_speeds();
        self.emit_updated();
        self.reschedule().await;
    }

    pub async fn resume(self: &Arc<Self>, id: i64) {
        self.db
            .update_download_status(id, DownloadStatus::Queued, None);
        self.emit_updated();
        self.reschedule().await;
    }

    pub async fn pause_all(self: &Arc<Self>) {
        if let Ok(active) = self.db.downloads_by_status(&[
            DownloadStatus::Queued,
            DownloadStatus::Running,
            DownloadStatus::WaitingNetwork,
        ]) {
            for t in active {
                if let Some(h) = self.jobs.lock().unwrap().remove(&t.id) {
                    h.abort();
                }
                self.speeds.lock().unwrap().remove(&t.id);
                self.db
                    .update_download_status(t.id, DownloadStatus::Paused, None);
            }
        }
        self.emit_speeds();
        self.emit_updated();
    }

    /// MediaHuman "Stop waiting": pauses queued items while letting active downloads finish.
    pub async fn stop_waiting(self: &Arc<Self>) {
        if let Ok(waiting) = self
            .db
            .downloads_by_status(&[DownloadStatus::Queued, DownloadStatus::WaitingNetwork])
        {
            for t in waiting {
                if !self.jobs.lock().unwrap().contains_key(&t.id) {
                    self.db
                        .update_download_status(t.id, DownloadStatus::Paused, None);
                }
            }
        }
        self.emit_updated();
    }

    pub async fn resume_all(self: &Arc<Self>) {
        if let Ok(list) = self
            .db
            .downloads_by_status(&[DownloadStatus::Paused, DownloadStatus::Failed])
        {
            for t in list {
                self.db
                    .update_download_status(t.id, DownloadStatus::Queued, None);
            }
        }
        self.emit_updated();
        self.reschedule().await;
    }

    pub async fn remove(self: &Arc<Self>, ids: &[i64], delete_file: bool) {
        for &id in ids {
            if let Some(h) = self.jobs.lock().unwrap().remove(&id) {
                h.abort();
            }
            self.speeds.lock().unwrap().remove(&id);
            if let Ok(Some(task)) = self.db.get_download(id) {
                if task.status != DownloadStatus::Completed {
                    cleanup_parts(id);
                    self.db.delete_download_row(id);
                } else {
                    if delete_file {
                        let _ = std::fs::remove_file(&task.file_path);
                    }
                    self.db.soft_delete_download(id);
                }
            }
        }
        self.emit_speeds();
        self.emit_updated();
        self.reschedule().await;
    }

    pub async fn reschedule(self: &Arc<Self>) {
        let _guard = self.schedule_lock.lock().await;
        let max_tasks = self.db.load_settings().max_tasks.clamp(1, 8) as usize;
        let now = paths::now_ms();

        let Ok(queued) = self.db.downloads_by_status(&[
            DownloadStatus::Queued,
            DownloadStatus::WaitingNetwork,
        ]) else {
            return;
        };

        for task in queued {
            let active_count = self.jobs.lock().unwrap().len();
            if active_count >= max_tasks {
                break;
            }
            if self.jobs.lock().unwrap().contains_key(&task.id) {
                continue;
            }
            if task.start_after > now {
                continue;
            }

            self.db
                .update_download_status(task.id, DownloadStatus::Running, None);
            let engine = Arc::clone(self);
            let task_id = task.id;
            let handle = tauri::async_runtime::spawn(async move {
                engine.run_task(task_id).await;
                engine.jobs.lock().unwrap().remove(&task_id);
                engine.speeds.lock().unwrap().remove(&task_id);
                engine.emit_speeds();
                engine.emit_updated();
                engine.emit_bulk_updated();
                engine.reschedule_notify.notify_one();
            });
            self.jobs.lock().unwrap().insert(task.id, handle);
        }
        self.emit_updated();
    }

    // ---------------- Batch & Bulk Downloaders ----------------

    pub fn enqueue_batch(self: &Arc<Self>, items: Vec<MediaItem>, quality: String) {
        if items.is_empty() {
            return;
        }
        {
            let mut st = self.batch_state.lock().unwrap();
            if st.running {
                st.total += items.len();
            } else {
                *st = BatchProgress {
                    total: items.len(),
                    added: 0,
                    failed: 0,
                    running: true,
                };
            }
        }
        self.emit_batch_progress();

        let engine = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let sem = Arc::new(tokio::sync::Semaphore::new(3));
            let mut handles = Vec::new();
            for item in items {
                let eng = Arc::clone(&engine);
                let q = quality.clone();
                let s = Arc::clone(&sem);
                handles.push(tauri::async_runtime::spawn(async move {
                    let _permit = s.acquire().await.ok();
                    let ok = eng.resolve_and_enqueue_one(&item, &q, None).await.is_ok();
                    {
                        let mut st = eng.batch_state.lock().unwrap();
                        if ok {
                            st.added += 1;
                        } else {
                            st.failed += 1;
                        }
                        if st.added + st.failed >= st.total {
                            st.running = false;
                        }
                    }
                    eng.emit_batch_progress();
                }));
            }
            for h in handles {
                let _ = h.await;
            }
        });
    }

    pub async fn start_bulk(
        self: &Arc<Self>,
        name: String,
        links: Vec<String>,
        quality: String,
    ) -> Result<i64, String> {
        let clean_name = if name.trim().is_empty() {
            format!("Bulk {}", chrono::Local::now().format("%Y-%m-%d"))
        } else {
            name.trim().to_string()
        };
        let folder = paths::safe_filename(&clean_name, 80);
        let job_id = self.db.create_bulk_job(&clean_name, &folder, &quality, &links)?;
        self.emit_bulk_updated();
        self.run_bulk_job(job_id);
        Ok(job_id)
    }

    pub fn retry_bulk(self: &Arc<Self>, job_id: i64) {
        self.db.reset_failed_bulk_items(job_id);
        self.emit_bulk_updated();
        self.run_bulk_job(job_id);
    }

    fn run_bulk_job(self: &Arc<Self>, job_id: i64) {
        let engine = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let Ok(Some(job)) = engine.db.get_bulk_job(job_id) else {
                return;
            };
            let sem = Arc::new(tokio::sync::Semaphore::new(3));
            let mut handles = Vec::new();
            for item in job.items {
                if item.status != "PENDING" {
                    continue;
                }
                let eng = Arc::clone(&engine);
                let quality = job.quality.clone();
                let folder = job.folder.clone();
                let s = Arc::clone(&sem);
                handles.push(tauri::async_runtime::spawn(async move {
                    let _permit = s.acquire().await.ok();
                    eng.db.update_bulk_item(item.id, "CHECKING", None, None, 0);
                    eng.emit_bulk_updated();

                    let url = paths::normalize_url(&item.link);
                    // Skip if already downloaded
                    if let Some(existing) = eng.db.find_existing_download(Some(&url), "", None) {
                        eng.db.update_bulk_item(
                            item.id,
                            "SKIPPED",
                            Some(&existing.title),
                            Some("Already downloaded"),
                            existing.id,
                        );
                        eng.emit_bulk_updated();
                        return;
                    }

                    match eng.ytdlp.extract(&url, false).await {
                        Ok(details) => {
                            if details.item.is_live {
                                eng.db.update_bulk_item(
                                    item.id,
                                    "FAILED",
                                    Some(&details.item.title),
                                    Some("Live streams can't be downloaded"),
                                    0,
                                );
                            } else if let Some(opt) = pick_batch_option(&details.options, &quality) {
                                let req = option_to_request(
                                    &opt,
                                    &details.item.title,
                                    Some(url),
                                    details.item.thumbnail,
                                    details.item.duration_sec,
                                    details.headers,
                                    Some(folder),
                                );
                                match eng.enqueue(req).await {
                                    Ok(dl_id) => {
                                        eng.db.update_bulk_item(
                                            item.id,
                                            "QUEUED",
                                            Some(&details.item.title),
                                            None,
                                            dl_id,
                                        );
                                    }
                                    Err(e) => {
                                        eng.db.update_bulk_item(
                                            item.id,
                                            "FAILED",
                                            Some(&details.item.title),
                                            Some(&e),
                                            0,
                                        );
                                    }
                                }
                            } else {
                                eng.db.update_bulk_item(
                                    item.id,
                                    "NOT_FOUND",
                                    Some(&details.item.title),
                                    Some("No matching format found"),
                                    0,
                                );
                            }
                        }
                        Err(e) => {
                            eng.db.update_bulk_item(item.id, "NOT_FOUND", None, Some(&e), 0);
                        }
                    }
                    eng.emit_bulk_updated();
                }));
            }
            for h in handles {
                let _ = h.await;
            }
        });
    }

    async fn resolve_and_enqueue_one(
        self: &Arc<Self>,
        item: &MediaItem,
        quality: &str,
        folder: Option<String>,
    ) -> Result<i64, String> {
        let details = self.ytdlp.extract(&item.url, false).await?;
        if details.item.is_live {
            return Err("Live stream".to_string());
        }
        let opt = pick_batch_option(&details.options, quality)
            .ok_or_else(|| "No matching format".to_string())?;
        let title = if details.item.title.is_empty() {
            item.title.clone()
        } else {
            details.item.title.clone()
        };
        let req = option_to_request(
            &opt,
            &title,
            Some(item.url.clone()),
            details.item.thumbnail.or_else(|| item.thumbnail.clone()),
            details.item.duration_sec.max(item.duration_sec),
            details.headers,
            folder,
        );
        self.enqueue(req).await
    }

    // ---------------- Core Download Execution ----------------

    async fn run_task(self: &Arc<Self>, id: i64) {
        let Ok(Some(task)) = self.db.get_download(id) else {
            return;
        };
        let result = self.execute_task(task).await;
        if let Err(err) = result {
            self.db
                .update_download_status(id, DownloadStatus::Failed, Some(&err));
        }
    }

    async fn execute_task(self: &Arc<Self>, task: DownloadTask) -> Result<(), String> {
        let target = PathBuf::from(&task.file_path);
        if let Some(parent) = target.parent() {
            let _ = std::fs::create_dir_all(parent);
        }

        let work = if task.clip_end_ms > task.clip_start_ms {
            self.download_clip(&task).await?
        } else if task.protocol == StreamProtocol::Hls {
            self.download_hls(&task).await?
        } else if task.protocol == StreamProtocol::Dash {
            self.download_dash(&task).await?
        } else {
            self.download_http(&task).await?
        };

        self.db
            .update_download_status(task.id, DownloadStatus::Merging, None);
        self.emit_updated();

        let latest = self
            .db
            .get_download(task.id)
            .ok()
            .flatten()
            .unwrap_or(task);

        let finished = self.finish_file(&latest, &work, &target).await?;
        let saved = publish_file(&finished, &target)?;

        // Save subtitles alongside YouTube videos if enabled
        let settings = self.db.load_settings();
        if settings.save_subtitles
            && !latest.extract_audio
            && latest.mime_type.starts_with("video/")
            && latest.clip_end_ms <= latest.clip_start_ms
        {
            if let Some(page) = &latest.page_url {
                if paths::youtube_video_id(page).is_some() {
                    let _ = self.save_captions(page, &saved).await;
                }
            }
        }

        let size = std::fs::metadata(&saved).map(|m| m.len() as i64).unwrap_or(0);
        self.db.update_download_completed(
            latest.id,
            &saved.to_string_lossy(),
            size,
            latest.duration_sec,
        );
        cleanup_parts(latest.id);
        Ok(())
    }

    async fn download_http(self: &Arc<Self>, task: &DownloadTask) -> Result<PathBuf, String> {
        let v_part = part_path(task.id, "part");
        let a_part = part_path(task.id, "audio.part");
        let v_counter = Arc::new(AtomicI64::new(0));
        let a_counter = Arc::new(AtomicI64::new(0));
        let v_total = Arc::new(AtomicI64::new(task.total_bytes));
        let a_total = Arc::new(AtomicI64::new(task.audio_total_bytes));
        let refresh_lock = Arc::new(tokio::sync::Mutex::new(()));

        // Live progress & speed ticker (400ms)
        let tick_engine = Arc::clone(self);
        let tid = task.id;
        let vc = Arc::clone(&v_counter);
        let ac = Arc::clone(&a_counter);
        let vt = Arc::clone(&v_total);
        let at = Arc::clone(&a_total);
        let ticker = tauri::async_runtime::spawn(async move {
            let mut last = 0i64;
            loop {
                tokio::time::sleep(std::time::Duration::from_millis(400)).await;
                let cur_v = vc.load(Ordering::Relaxed);
                let cur_a = ac.load(Ordering::Relaxed);
                let now = cur_v + cur_a;
                let bps = ((now - last).max(0) as f64 / 0.4) as i64;
                last = now;
                tick_engine.speeds.lock().unwrap().insert(tid, bps);
                tick_engine.db.update_download_transfer(
                    tid,
                    cur_v,
                    cur_a,
                    vt.load(Ordering::Relaxed),
                    at.load(Ordering::Relaxed),
                );
                tick_engine.emit_speeds();
                tick_engine.emit_updated();
            }
        });

        let v_fut = self.fetch_with_refresh(
            task.id,
            false,
            v_part.clone(),
            Arc::clone(&v_counter),
            Arc::clone(&v_total),
            Arc::clone(&refresh_lock),
        );
        let res = if task.audio_url.is_some() {
            let a_fut = self.fetch_with_refresh(
                task.id,
                true,
                a_part.clone(),
                Arc::clone(&a_counter),
                Arc::clone(&a_total),
                Arc::clone(&refresh_lock),
            );
            let (vr, ar) = tokio::join!(v_fut, a_fut);
            vr.and(ar)
        } else {
            v_fut.await
        };

        ticker.abort();
        self.db.update_download_transfer(
            task.id,
            v_counter.load(Ordering::Relaxed),
            a_counter.load(Ordering::Relaxed),
            v_total.load(Ordering::Relaxed),
            a_total.load(Ordering::Relaxed),
        );
        res?;
        Ok(v_part)
    }

    async fn fetch_with_refresh(
        self: &Arc<Self>,
        task_id: i64,
        is_audio: bool,
        part: PathBuf,
        counter: Arc<AtomicI64>,
        total_out: Arc<AtomicI64>,
        refresh_lock: Arc<tokio::sync::Mutex<()>>,
    ) -> Result<(), String> {
        let mut refreshed = false;
        loop {
            let task = self
                .db
                .get_download(task_id)?
                .ok_or_else(|| "Task removed".to_string())?;
            let url = if is_audio {
                task.audio_url.clone().ok_or("Missing audio URL")?
            } else {
                task.url.clone()
            };

            match self
                .fetch_file(&url, &task.headers, &part, &counter, &total_out)
                .await
            {
                Ok(()) => return Ok(()),
                Err(FetchErr::HttpStatus(code)) if !refreshed && (code == 403 || code == 410) => {
                    refreshed = true;
                    let _g = refresh_lock.lock().await;
                    if let Some(page_url) = &task.page_url {
                        if let Ok(fresh) = self.ytdlp.extract(page_url, true).await {
                            let quality_str = task.quality.as_deref().unwrap_or("P720");
                            if let Some(opt) = pick_matching_option(&fresh.options, &task, quality_str) {
                                self.db.update_download_urls(
                                    task_id,
                                    &opt.url,
                                    opt.audio_url.as_deref(),
                                );
                                let _ = std::fs::remove_file(&part);
                                let _ = std::fs::remove_file(chunks_file(&part));
                                continue;
                            }
                        }
                    }
                    return Err(format!("Link expired (HTTP {})", code));
                }
                Err(FetchErr::HttpStatus(code)) => return Err(format!("Server returned HTTP {}", code)),
                Err(FetchErr::Other(msg)) => return Err(msg),
            }
        }
    }

    async fn fetch_file(
        &self,
        url: &str,
        headers: &HashMap<String, String>,
        part: &Path,
        counter: &Arc<AtomicI64>,
        total_out: &Arc<AtomicI64>,
    ) -> Result<(), FetchErr> {
        let (total, supports_ranges) = self.probe(url, headers).await?;
        if total > 0 {
            total_out.store(total as i64, Ordering::Relaxed);
        }
        let st = self.db.load_settings();
        let speed_limit_kbps = if st.speed_limit_enabled {
            st.speed_limit_kbps.max(0) as u64
        } else {
            0
        };

        if total > 0 && supports_ranges {
            let num_chunks = ((total + CHUNK_SIZE - 1) / CHUNK_SIZE) as usize;
            let state = Arc::new(Mutex::new(ChunkBitmap::load(part, num_chunks, total)));

            // Pre-allocate file cleanly
            {
                let f = OpenOptions::new()
                    .create(true)
                    .write(true)
                    .read(true)
                    .open(part)
                    .map_err(|e| FetchErr::Other(e.to_string()))?;
                if f.metadata().map(|m| m.len()).unwrap_or(0) != total {
                    f.set_len(total).map_err(|e| FetchErr::Other(e.to_string()))?;
                }
            }

            let done_bytes = state.lock().unwrap().done_bytes();
            counter.store(done_bytes as i64, Ordering::Relaxed);

            let pending: VecDeque<usize> = state.lock().unwrap().pending();
            let queue = Arc::new(Mutex::new(pending));
            let workers = connections_for(total).min(num_chunks).max(1);
            let per_worker_limit = if speed_limit_kbps > 0 {
                (speed_limit_kbps * 1024 / workers as u64).max(16 * 1024)
            } else {
                0
            };

            let mut handles = Vec::with_capacity(workers);
            for _ in 0..workers {
                let http = self.http.clone();
                let url_s = url.to_string();
                let hdrs = headers.clone();
                let p = part.to_path_buf();
                let q = Arc::clone(&queue);
                let st = Arc::clone(&state);
                let cnt = Arc::clone(counter);

                handles.push(tauri::async_runtime::spawn(async move {
                    loop {
                        let idx = { q.lock().unwrap().pop_front() };
                        let Some(i) = idx else { break };
                        let start = (i as u64) * CHUNK_SIZE;
                        let end = ((start + CHUNK_SIZE).min(total)) - 1;
                        fetch_range_chunk(&http, &url_s, &hdrs, &p, start, end, &cnt, per_worker_limit)
                            .await?;
                        st.lock().unwrap().mark_done(i);
                    }
                    Ok::<(), FetchErr>(())
                }));
            }

            for h in handles {
                match h.await {
                    Ok(Ok(())) => {}
                    Ok(Err(e)) => return Err(e),
                    Err(e) => return Err(FetchErr::Other(e.to_string())),
                }
            }
            let _ = std::fs::remove_file(chunks_file(part));
            Ok(())
        } else {
            self.fetch_sequential(url, headers, part, counter, speed_limit_kbps * 1024)
                .await
        }
    }

    async fn probe(
        &self,
        url: &str,
        headers: &HashMap<String, String>,
    ) -> Result<(u64, bool), FetchErr> {
        let mut req = self.http.get(url).header("Range", "bytes=0-0");
        req = apply_headers(req, headers);
        let resp = req
            .send()
            .await
            .map_err(|e| FetchErr::Other(format!("Network error: {}", e)))?;
        let code = resp.status().as_u16();
        if code == 206 {
            let total = resp
                .headers()
                .get("content-range")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.rsplit('/').next())
                .and_then(|n| n.parse::<u64>().ok())
                .unwrap_or(0);
            Ok((total, total > 0))
        } else if resp.status().is_success() {
            let len = resp.content_length().unwrap_or(0);
            Ok((len, false))
        } else {
            Err(FetchErr::HttpStatus(code))
        }
    }

    async fn fetch_sequential(
        &self,
        url: &str,
        headers: &HashMap<String, String>,
        part: &Path,
        counter: &Arc<AtomicI64>,
        bps_limit: u64,
    ) -> Result<(), FetchErr> {
        let mut attempt = 0;
        loop {
            let done = std::fs::metadata(part).map(|m| m.len()).unwrap_or(0);
            counter.store(done as i64, Ordering::Relaxed);
            let mut req = self.http.get(url);
            req = apply_headers(req, headers);
            if done > 0 {
                req = req.header("Range", format!("bytes={}-", done));
            }
            match req.send().await {
                Ok(resp) => {
                    let code = resp.status().as_u16();
                    if !resp.status().is_success() {
                        return Err(FetchErr::HttpStatus(code));
                    }
                    let append = code == 206;
                    if !append {
                        counter.store(0, Ordering::Relaxed);
                    }
                    let mut file = OpenOptions::new()
                        .create(true)
                        .write(true)
                        .append(append)
                        .truncate(!append)
                        .open(part)
                        .map_err(|e| FetchErr::Other(e.to_string()))?;
                    let mut stream = resp.bytes_stream();
                    let mut window_start = tokio::time::Instant::now();
                    let mut window_bytes = 0u64;
                    while let Some(chunk_res) = stream.next().await {
                        let chunk = chunk_res.map_err(|e| FetchErr::Other(e.to_string()))?;
                        file.write_all(&chunk)
                            .map_err(|e| FetchErr::Other(e.to_string()))?;
                        let n = chunk.len() as i64;
                        counter.fetch_add(n, Ordering::Relaxed);
                        if bps_limit > 0 {
                            window_bytes += chunk.len() as u64;
                            throttle(&mut window_start, &mut window_bytes, bps_limit).await;
                        }
                    }
                    return Ok(());
                }
                Err(e) => {
                    attempt += 1;
                    if attempt > 4 {
                        return Err(FetchErr::Other(format!("Network error: {}", e)));
                    }
                    tokio::time::sleep(std::time::Duration::from_secs(attempt)).await;
                }
            }
        }
    }

    // ---------------- FFmpeg Operations ----------------

    async fn download_hls(&self, task: &DownloadTask) -> Result<PathBuf, String> {
        let out_mp4 = part_path(task.id, "hls.mp4");
        let mut base = ffmpeg_input_args(&task.url, &task.headers);
        if let Some(aurl) = &task.audio_url {
            base.extend(ffmpeg_input_args(aurl, &task.headers));
            base.extend(["-map".into(), "0:v:0?".into(), "-map".into(), "1:a:0?".into()]);
        }
        let mut mp4_args = base.clone();
        mp4_args.extend([
            "-c".into(),
            "copy".into(),
            "-bsf:a".into(),
            "aac_adtstoasc".into(),
            out_mp4.to_string_lossy().to_string(),
        ]);
        if run_ffmpeg(&mp4_args).await.is_ok() {
            return Ok(out_mp4);
        }
        // Fallback for HLS streams with non-ADTS audio (e.g. Opus/M4A) or VP9/AV1 video
        let out_mkv = part_path(task.id, "hls.mkv");
        let _ = std::fs::remove_file(&out_mp4);
        let mut mkv_args = base;
        mkv_args.extend([
            "-c".into(),
            "copy".into(),
            out_mkv.to_string_lossy().to_string(),
        ]);
        run_ffmpeg(&mkv_args).await?;
        Ok(out_mkv)
    }

    async fn download_dash(&self, task: &DownloadTask) -> Result<PathBuf, String> {
        let out_mkv = part_path(task.id, "dash.mkv");
        let _ = std::fs::remove_file(&out_mkv);
        let mut args = ffmpeg_input_args(&task.url, &task.headers);
        if let Some(aurl) = &task.audio_url {
            args.extend(ffmpeg_input_args(aurl, &task.headers));
            args.extend(["-map".into(), "0:v:0?".into(), "-map".into(), "1:a:0?".into()]);
        }
        args.extend([
            "-c".into(),
            "copy".into(),
            out_mkv.to_string_lossy().to_string(),
        ]);
        if run_ffmpeg(&args).await.is_ok() {
            return Ok(out_mkv);
        }

        // Fallback to yt-dlp for segmented DASH streams that FFmpeg cannot ingest directly
        if let (Some(page_url), Some(ytdlp_bin)) = (&task.page_url, paths::resolve_ytdlp()) {
            let target_h = task
                .quality
                .as_deref()
                .and_then(parse_target_height)
                .unwrap_or(i32::MAX);
            let fmt_sel = if target_h >= i32::MAX {
                "bestvideo+bestaudio/best".to_string()
            } else {
                format!(
                    "bestvideo[height<={}]+bestaudio/best[height<={}]/best",
                    target_h, target_h
                )
            };
            let mut cmd = Command::new(ytdlp_bin);
            cmd.args([
                "--no-playlist",
                "--no-warnings",
                "--no-check-certificates",
                "-f",
                &fmt_sel,
                "--merge-output-format",
                "mkv",
                "-o",
                &out_mkv.to_string_lossy(),
                page_url,
            ]);
            if let Some(ffmpeg_bin) = paths::resolve_ffmpeg() {
                if let Some(dir) = ffmpeg_bin.parent() {
                    cmd.arg("--ffmpeg-location").arg(dir);
                }
            }
            #[cfg(windows)]
            {
                cmd.creation_flags(CREATE_NO_WINDOW);
            }
            let out = cmd
                .output()
                .await
                .map_err(|e| format!("Failed to start yt-dlp for DASH stream: {}", e))?;
            if out.status.success() && out_mkv.is_file() {
                return Ok(out_mkv);
            }
            let err = String::from_utf8_lossy(&out.stderr);
            let snippet = err.lines().rev().take(2).collect::<Vec<_>>().join(" ");
            return Err(format!("DASH download failed: {}", snippet.trim()));
        }

        Err("Couldn't download DASH stream".to_string())
    }

    async fn download_clip(self: &Arc<Self>, task: &DownloadTask) -> Result<PathBuf, String> {
        let is_audio_only = task.extract_audio || task.content_type == ContentType::Audio;
        let out = part_path(task.id, if is_audio_only { "clip.mka" } else { "clip.mkv" });
        let _ = std::fs::remove_file(&out);

        let mut last_err: Option<String> = None;

        // Tier 1: Fast direct FFmpeg HTTP range seek into universal MKV/MKA container
        if task.protocol == StreamProtocol::Http && !task.url.is_empty() {
            let args = build_clip_ffmpeg_args(
                &task.url,
                if is_audio_only { None } else { task.audio_url.as_deref() },
                &task.headers,
                task.clip_start_ms,
                task.clip_end_ms,
                is_audio_only,
                &out,
            );
            match run_ffmpeg(&args).await {
                Ok(()) if file_non_empty(&out) => return Ok(out),
                Ok(()) => last_err = Some("FFmpeg produced an empty clip".to_string()),
                Err(e) => last_err = Some(e),
            }
            let _ = std::fs::remove_file(&out);
        }

        // Tier 2: Re-extract fresh stream URLs (handles expired YouTube 403/410 links) and retry FFmpeg seek
        if let Some(page_url) = task.page_url.as_deref().filter(|s| !s.is_empty()) {
            if let Ok(fresh) = self.ytdlp.extract(page_url, true).await {
                let quality_str = task.quality.as_deref().unwrap_or("BEST");
                if let Some(opt) = pick_matching_option(&fresh.options, task, quality_str) {
                    self.db
                        .update_download_urls(task.id, &opt.url, opt.audio_url.as_deref());
                    if opt.protocol == StreamProtocol::Http {
                        let fresh_headers = if fresh.headers.is_empty() {
                            &task.headers
                        } else {
                            &fresh.headers
                        };
                        let args = build_clip_ffmpeg_args(
                            &opt.url,
                            if is_audio_only { None } else { opt.audio_url.as_deref() },
                            fresh_headers,
                            task.clip_start_ms,
                            task.clip_end_ms,
                            is_audio_only,
                            &out,
                        );
                        match run_ffmpeg(&args).await {
                            Ok(()) if file_non_empty(&out) => return Ok(out),
                            Ok(()) => last_err = Some("FFmpeg produced an empty clip".to_string()),
                            Err(e) => last_err = Some(e),
                        }
                        let _ = std::fs::remove_file(&out);
                    }
                }
            }
        }

        // Tier 3: Native yt-dlp --download-sections (handles YouTube SABR, 403, DASH/HLS, and /clip/ URLs)
        if let (Some(page_url), Some(ytdlp_bin)) = (
            task.page_url.as_deref().filter(|s| !s.is_empty()),
            paths::resolve_ytdlp(),
        ) {
            let prefix = format!("task-{}.ytclip.", task.id);
            cleanup_parts_with_prefix(&prefix);
            let tpl = paths::parts_dir()
                .join(format!("task-{}.ytclip.%(ext)s", task.id))
                .to_string_lossy()
                .to_string();
            let ffmpeg_dir = paths::resolve_ffmpeg()
                .and_then(|p| p.parent().map(|d| d.to_path_buf()));
            let args = build_ytdlp_clip_args(page_url, task, is_audio_only, &tpl, ffmpeg_dir.as_deref());
            let mut cmd = Command::new(ytdlp_bin);
            cmd.args(&args);
            #[cfg(windows)]
            {
                cmd.creation_flags(CREATE_NO_WINDOW);
            }
            match cmd.output().await {
                Ok(res) if res.status.success() => {
                    if let Some(found) = find_part_with_prefix(&prefix) {
                        if file_non_empty(&found) {
                            return Ok(found);
                        }
                    }
                    last_err = Some("yt-dlp clip finished without producing a media file".to_string());
                }
                Ok(res) => {
                    let err = String::from_utf8_lossy(&res.stderr);
                    let snippet = err
                        .lines()
                        .rev()
                        .find(|l| !l.trim().is_empty())
                        .unwrap_or("yt-dlp section download failed");
                    last_err = Some(format!("Clip download failed: {}", snippet.trim()));
                }
                Err(e) => last_err = Some(format!("Failed to start yt-dlp for clip: {}", e)),
            }
        }

        // Tier 4: Final fallback — download stream(s) with ranged HTTP downloader and trim locally with FFmpeg
        if task.protocol == StreamProtocol::Http {
            let v_part = self.download_http(task).await?;
            let a_part = part_path(task.id, "audio.part");
            let local_audio = if !is_audio_only && task.audio_url.is_some() && a_part.is_file() {
                Some(a_part.to_string_lossy().to_string())
            } else {
                None
            };
            let v_str = v_part.to_string_lossy().to_string();
            let empty_headers = HashMap::new();
            let args = build_clip_ffmpeg_args(
                &v_str,
                local_audio.as_deref(),
                &empty_headers,
                task.clip_start_ms,
                task.clip_end_ms,
                is_audio_only,
                &out,
            );
            run_ffmpeg(&args).await?;
            if file_non_empty(&out) {
                return Ok(out);
            }
        }

        Err(last_err.unwrap_or_else(|| "Couldn't download clip".to_string()))
    }

    async fn finish_file(
        &self,
        task: &DownloadTask,
        work: &Path,
        target: &Path,
    ) -> Result<PathBuf, String> {
        let ext = target
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("mp4")
            .to_lowercase();
        let a_part = part_path(task.id, "audio.part");
        let has_sep_audio = task.audio_url.is_some()
            && task.protocol == StreamProtocol::Http
            && task.clip_end_ms <= task.clip_start_ms
            && a_part.exists();

        let out = part_path(task.id, &format!("out.{}", ext));
        let _ = std::fs::remove_file(&out);

        let mut meta = vec![
            "-metadata".to_string(),
            format!("title={}", task.title),
            "-metadata".to_string(),
            format!("comment={}", paths::BRANDING_DESCRIPTION),
            "-metadata".to_string(),
            format!("encoder={}", paths::BRANDING_ENCODER),
        ];
        if let Some(a) = task.headers.get("x-qt-tag-artist").filter(|s| !s.is_empty()) {
            meta.push("-metadata".to_string());
            meta.push(format!("artist={}", a));
        }
        if let Some(a) = task.headers.get("x-qt-tag-album").filter(|s| !s.is_empty()) {
            meta.push("-metadata".to_string());
            meta.push(format!("album={}", a));
        }
        if let Some(y) = task.headers.get("x-qt-tag-year").filter(|s| !s.is_empty()) {
            meta.push("-metadata".to_string());
            meta.push(format!("date={}", y));
        }
        if let Some(t) = task.headers.get("x-qt-tag-track").filter(|s| !s.is_empty()) {
            meta.push("-metadata".to_string());
            meta.push(format!("track={}", t));
        }

        let needs_audio_convert = matches!(ext.as_str(), "mp3" | "aac" | "opus" | "ogg" | "flac" | "wav")
            && (task.extract_audio || ext != "m4a" || task.content_type != ContentType::Audio);

        if needs_audio_convert {
            let kbps = task
                .quality
                .as_deref()
                .and_then(|q| {
                    q.split(|c: char| !c.is_ascii_digit())
                        .find(|s| s.len() >= 2 && s.len() <= 3)
                })
                .unwrap_or("192");
            let mut args = vec![
                "-i".into(),
                work.to_string_lossy().to_string(),
                "-vn".into(),
                "-map".into(),
                "0:a:0?".into(),
            ];
            match ext.as_str() {
                "mp3" => args.extend(["-c:a".into(), "libmp3lame".into(), "-b:a".into(), format!("{}k", kbps)]),
                "aac" => args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), format!("{}k", kbps), "-f".into(), "adts".into()]),
                "opus" | "ogg" => args.extend(["-c:a".into(), "libopus".into(), "-b:a".into(), format!("{}k", kbps)]),
                "flac" => args.extend(["-c:a".into(), "flac".into()]),
                "wav" => args.extend(["-c:a".into(), "pcm_s16le".into()]),
                _ => args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), format!("{}k", kbps)]),
            }
            args.extend(meta);
            args.push(out.to_string_lossy().to_string());
            run_ffmpeg(&args).await?;
            return Ok(out);
        }

        let is_mp4_like = matches!(ext.as_str(), "mp4" | "mov");

        if has_sep_audio {
            let mut copy_args = vec![
                "-i".into(),
                work.to_string_lossy().to_string(),
                "-i".into(),
                a_part.to_string_lossy().to_string(),
                "-map".into(),
                "0:v:0".into(),
                "-map".into(),
                "1:a:0".into(),
            ];
            copy_args.extend(meta.clone());
            let mut fast = copy_args.clone();
            fast.extend(["-c".into(), "copy".into()]);
            if is_mp4_like {
                fast.extend(["-strict".into(), "-2".into(), "-movflags".into(), "+faststart".into()]);
            }
            fast.push(out.to_string_lossy().to_string());
            if run_ffmpeg(&fast).await.is_ok() {
                return Ok(out);
            }
            // Fallback: keep video lossless (critical for 4K/8K/16K AV1/VP9) and re-encode audio to match container
            let mut fallback = copy_args;
            fallback.extend([
                "-c:v".into(),
                "copy".into(),
                "-c:a".into(),
                if ext == "webm" { "libopus".into() } else { "aac".into() },
                "-b:a".into(),
                "192k".into(),
            ]);
            if is_mp4_like {
                fallback.extend(["-strict".into(), "-2".into(), "-movflags".into(), "+faststart".into()]);
            }
            fallback.push(out.to_string_lossy().to_string());
            run_ffmpeg(&fallback).await?;
            return Ok(out);
        }

        // Single file (or already-merged clip/HLS/DASH): remux cleanly into target container with metadata
        if paths::resolve_ffmpeg().is_some() && matches!(ext.as_str(), "mp4" | "m4a" | "mkv" | "webm" | "mov") {
            let work_ext = work
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();

            if ext == "m4a" {
                let mut copy_m4a = vec![
                    "-i".into(),
                    work.to_string_lossy().to_string(),
                    "-vn".into(),
                    "-map".into(),
                    "0:a:0?".into(),
                    "-c:a".into(),
                    "copy".into(),
                    "-movflags".into(),
                    "+faststart".into(),
                ];
                copy_m4a.extend(meta.clone());
                copy_m4a.push(out.to_string_lossy().to_string());
                if run_ffmpeg(&copy_m4a).await.is_ok() {
                    return Ok(out);
                }
                let mut conv_m4a = vec![
                    "-i".into(),
                    work.to_string_lossy().to_string(),
                    "-vn".into(),
                    "-map".into(),
                    "0:a:0?".into(),
                    "-c:a".into(),
                    "aac".into(),
                    "-b:a".into(),
                    "192k".into(),
                    "-movflags".into(),
                    "+faststart".into(),
                ];
                conv_m4a.extend(meta);
                conv_m4a.push(out.to_string_lossy().to_string());
                run_ffmpeg(&conv_m4a).await?;
                return Ok(out);
            }

            let mut base = vec![
                "-i".into(),
                work.to_string_lossy().to_string(),
                "-map".into(),
                "0:v:0?".into(),
                "-map".into(),
                "0:a:0?".into(),
            ];
            base.extend(meta.clone());

            let mut fast = base.clone();
            fast.extend(["-c".into(), "copy".into()]);
            if is_mp4_like {
                fast.extend(["-strict".into(), "-2".into(), "-movflags".into(), "+faststart".into()]);
            }
            fast.push(out.to_string_lossy().to_string());
            if run_ffmpeg(&fast).await.is_ok() {
                return Ok(out);
            }

            // Fallback for container-incompatible audio (e.g. Opus inside clip.mkv -> .mp4/.mov)
            let mut fallback = base;
            fallback.extend([
                "-c:v".into(),
                "copy".into(),
                "-c:a".into(),
                if ext == "webm" { "libopus".into() } else { "aac".into() },
                "-b:a".into(),
                "192k".into(),
            ]);
            if is_mp4_like {
                fallback.extend(["-strict".into(), "-2".into(), "-movflags".into(), "+faststart".into()]);
            }
            fallback.push(out.to_string_lossy().to_string());
            if run_ffmpeg(&fallback).await.is_ok() {
                return Ok(out);
            }

            // Only return raw `work` untouched if it is already in the target container
            if work_ext != ext && !work_ext.is_empty() && work_ext != "part" {
                return Err(format!("Couldn't remux {} clip into .{}", work_ext.to_uppercase(), ext));
            }
        }

        Ok(work.to_path_buf())
    }

    async fn save_captions(&self, page_url: &str, video_file: &Path) -> Result<(), String> {
        let details = self.ytdlp.extract(page_url, false).await?;
        let track = details
            .subtitles
            .iter()
            .find(|t| t.language.starts_with("en") && !t.auto_generated)
            .or_else(|| details.subtitles.iter().find(|t| t.language.starts_with("en")))
            .or_else(|| details.subtitles.first());
        let Some(track) = track else {
            return Ok(());
        };
        let resp = self.http.get(&track.url).send().await.map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Ok(());
        }
        let vtt = resp.text().await.map_err(|e| e.to_string())?;
        let srt = vtt_to_srt(&vtt);
        if !srt.trim().is_empty() {
            let stem = video_file
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("video");
            let srt_path = video_file
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .join(format!("{}.{}.srt", stem, track.language));
            let _ = std::fs::write(srt_path, srt);
        }
        Ok(())
    }
}

// ---------------- Helpers ----------------

enum FetchErr {
    HttpStatus(u16),
    Other(String),
}

fn connections_for(total: u64) -> usize {
    if total < 8 * 1024 * 1024 {
        2
    } else if total < 32 * 1024 * 1024 {
        4
    } else {
        8
    }
}

fn apply_headers(
    mut req: reqwest::RequestBuilder,
    headers: &HashMap<String, String>,
) -> reqwest::RequestBuilder {
    let mut has_ua = false;
    for (k, v) in headers {
        if k.starts_with("x-qt-tag-") {
            continue;
        }
        if k.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        req = req.header(k.as_str(), v.as_str());
    }
    if !has_ua {
        req = req.header("User-Agent", USER_AGENT);
    }
    req
}

async fn throttle(start: &mut tokio::time::Instant, bytes: &mut u64, bps_limit: u64) {
    let elapsed = start.elapsed().as_secs_f64();
    let expected = (*bytes as f64) / (bps_limit as f64);
    if expected > elapsed {
        tokio::time::sleep(std::time::Duration::from_secs_f64(expected - elapsed)).await;
    }
    if start.elapsed().as_secs() >= 2 {
        *start = tokio::time::Instant::now();
        *bytes = 0;
    }
}

async fn fetch_range_chunk(
    http: &Client,
    url: &str,
    headers: &HashMap<String, String>,
    part: &Path,
    start: u64,
    end: u64,
    counter: &Arc<AtomicI64>,
    bps_limit: u64,
) -> Result<(), FetchErr> {
    let mut pos = start;
    let mut attempt = 0;
    while pos <= end {
        let mut req = http
            .get(url)
            .header("Range", format!("bytes={}-{}", pos, end));
        req = apply_headers(req, headers);

        match req.send().await {
            Ok(resp) => {
                let code = resp.status().as_u16();
                if code != 206 {
                    return Err(FetchErr::HttpStatus(code));
                }
                let mut stream = resp.bytes_stream();
                let mut file = OpenOptions::new()
                    .write(true)
                    .open(part)
                    .map_err(|e| FetchErr::Other(e.to_string()))?;
                file.seek(SeekFrom::Start(pos))
                    .map_err(|e| FetchErr::Other(e.to_string()))?;

                let mut window_start = tokio::time::Instant::now();
                let mut window_bytes = 0u64;

                while let Some(item) = stream.next().await {
                    let chunk = match item {
                        Ok(c) => c,
                        Err(e) => {
                            attempt += 1;
                            if attempt > 5 {
                                return Err(FetchErr::Other(e.to_string()));
                            }
                            tokio::time::sleep(std::time::Duration::from_secs(attempt)).await;
                            break;
                        }
                    };
                    let remaining = (end - pos + 1) as usize;
                    let slice = &chunk[..chunk.len().min(remaining)];
                    file.write_all(slice)
                        .map_err(|e| FetchErr::Other(e.to_string()))?;
                    pos += slice.len() as u64;
                    counter.fetch_add(slice.len() as i64, Ordering::Relaxed);
                    if bps_limit > 0 {
                        window_bytes += slice.len() as u64;
                        throttle(&mut window_start, &mut window_bytes, bps_limit).await;
                    }
                    if pos > end {
                        break;
                    }
                }
            }
            Err(e) => {
                attempt += 1;
                if attempt > 5 {
                    return Err(FetchErr::Other(format!("Network error: {}", e)));
                }
                tokio::time::sleep(std::time::Duration::from_secs(attempt)).await;
            }
        }
    }
    Ok(())
}

struct ChunkBitmap {
    file: PathBuf,
    done: Vec<bool>,
    total: u64,
}

impl ChunkBitmap {
    fn load(part: &Path, count: usize, total: u64) -> Self {
        let cf = chunks_file(part);
        let mut done = vec![false; count];
        if let Ok(mut f) = File::open(&cf) {
            let mut buf = Vec::new();
            if f.read_to_end(&mut buf).is_ok() && buf.len() == count {
                for (i, b) in buf.iter().enumerate() {
                    done[i] = *b == 1;
                }
            }
        }
        Self {
            file: cf,
            done,
            total,
        }
    }

    fn done_bytes(&self) -> u64 {
        let mut sum = 0u64;
        for (i, &d) in self.done.iter().enumerate() {
            if d {
                let start = (i as u64) * CHUNK_SIZE;
                let end = (start + CHUNK_SIZE).min(self.total);
                sum += end - start;
            }
        }
        sum
    }

    fn pending(&self) -> VecDeque<usize> {
        self.done
            .iter()
            .enumerate()
            .filter_map(|(i, &d)| if !d { Some(i) } else { None })
            .collect()
    }

    fn mark_done(&mut self, i: usize) {
        if i < self.done.len() {
            self.done[i] = true;
            let bytes: Vec<u8> = self.done.iter().map(|&b| if b { 1 } else { 0 }).collect();
            let _ = std::fs::write(&self.file, bytes);
        }
    }
}

fn part_path(id: i64, suffix: &str) -> PathBuf {
    paths::parts_dir().join(format!("task-{}.{}", id, suffix))
}

fn chunks_file(part: &Path) -> PathBuf {
    let mut s = part.as_os_str().to_os_string();
    s.push(".chunks");
    PathBuf::from(s)
}

fn cleanup_parts(id: i64) {
    let prefix = format!("task-{}.", id);
    if let Ok(entries) = std::fs::read_dir(paths::parts_dir()) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                if name.starts_with(&prefix) {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
    }
}

fn publish_file(src: &Path, dst: &Path) -> Result<PathBuf, String> {
    if src == dst {
        return Ok(dst.to_path_buf());
    }
    if let Some(p) = dst.parent() {
        let _ = std::fs::create_dir_all(p);
    }
    if std::fs::rename(src, dst).is_err() {
        std::fs::copy(src, dst).map_err(|e| format!("Couldn't save file: {}", e))?;
        let _ = std::fs::remove_file(src);
    }
    Ok(dst.to_path_buf())
}

fn file_non_empty(path: &Path) -> bool {
    std::fs::metadata(path).map(|m| m.len() > 0).unwrap_or(false)
}

fn cleanup_parts_with_prefix(prefix: &str) {
    if let Ok(entries) = std::fs::read_dir(paths::parts_dir()) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                if name.starts_with(prefix) {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
    }
}

fn find_part_with_prefix(prefix: &str) -> Option<PathBuf> {
    let entries = std::fs::read_dir(paths::parts_dir()).ok()?;
    let mut best: Option<(u64, PathBuf)> = None;
    for entry in entries.flatten() {
        let name = match entry.file_name().into_string() {
            Ok(s) => s,
            Err(_) => continue,
        };
        if !name.starts_with(prefix) || name.ends_with(".part") || name.ends_with(".ytdl") {
            continue;
        }
        let path = entry.path();
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.is_file() && meta.len() > 0 {
                let len = meta.len();
                if best.as_ref().map(|(l, _)| len > *l).unwrap_or(true) {
                    best = Some((len, path));
                }
            }
        }
    }
    best.map(|(_, p)| p)
}

fn ffmpeg_input_args(url: &str, headers: &HashMap<String, String>) -> Vec<String> {
    let mut args = Vec::new();
    let is_http = url.starts_with("http://") || url.starts_with("https://");
    if is_http {
        args.extend([
            "-reconnect".into(),
            "1".into(),
            "-reconnect_streamed".into(),
            "1".into(),
            "-reconnect_delay_max".into(),
            "5".into(),
        ]);
        let ua = headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case("user-agent"))
            .map(|(_, v)| v.as_str())
            .unwrap_or(USER_AGENT);
        args.push("-user_agent".into());
        args.push(ua.into());
        let extra: String = headers
            .iter()
            .filter(|(k, _)| {
                !k.eq_ignore_ascii_case("user-agent")
                    && !k.eq_ignore_ascii_case("accept-encoding")
                    && !k.eq_ignore_ascii_case("host")
                    && !k.eq_ignore_ascii_case("connection")
                    && !k.eq_ignore_ascii_case("content-length")
                    && !k.eq_ignore_ascii_case("range")
                    && !k.starts_with("x-qt-")
            })
            .map(|(k, v)| format!("{}: {}\r\n", k, v))
            .collect();
        if !extra.is_empty() {
            args.push("-headers".into());
            args.push(extra);
        }
    }
    args.push("-i".into());
    args.push(url.into());
    args
}

fn build_clip_ffmpeg_args(
    video_url: &str,
    audio_url: Option<&str>,
    headers: &HashMap<String, String>,
    clip_start_ms: i64,
    clip_end_ms: i64,
    is_audio_only: bool,
    out: &Path,
) -> Vec<String> {
    let start_ms = clip_start_ms.max(0);
    let dur_ms = (clip_end_ms - start_ms).max(100);
    let from = format!("{:.3}", start_ms as f64 / 1000.0);
    let dur = format!("{:.3}", dur_ms as f64 / 1000.0);

    let mut args = Vec::new();
    if start_ms > 0 {
        args.extend(["-ss".into(), from.clone()]);
    }
    args.extend(["-t".into(), dur.clone()]);
    args.extend(ffmpeg_input_args(video_url, headers));

    if let Some(aurl) = audio_url.filter(|_| !is_audio_only) {
        if start_ms > 0 {
            args.extend(["-ss".into(), from]);
        }
        args.extend(["-t".into(), dur.clone()]);
        args.extend(ffmpeg_input_args(aurl, headers));
        args.extend(["-map".into(), "0:v:0?".into(), "-map".into(), "1:a:0?".into()]);
    } else if is_audio_only {
        args.extend(["-vn".into(), "-map".into(), "0:a:0?".into()]);
    } else {
        args.extend(["-map".into(), "0:v:0?".into(), "-map".into(), "0:a:0?".into()]);
    }

    args.extend([
        "-t".into(),
        dur,
        "-c".into(),
        "copy".into(),
        "-avoid_negative_ts".into(),
        "make_zero".into(),
        out.to_string_lossy().to_string(),
    ]);
    args
}

fn build_ytdlp_clip_args(
    page_url: &str,
    task: &DownloadTask,
    is_audio_only: bool,
    out_template: &str,
    ffmpeg_dir: Option<&Path>,
) -> Vec<String> {
    let start_sec = (task.clip_start_ms.max(0) as f64) / 1000.0;
    let end_sec = (task.clip_end_ms.max(task.clip_start_ms + 100) as f64) / 1000.0;
    let section = format!("*{:.3}-{:.3}", start_sec, end_sec);

    let mut args = vec![
        "--no-playlist".to_string(),
        "--no-warnings".to_string(),
        "--no-check-certificates".to_string(),
        "--socket-timeout".to_string(),
        "20".to_string(),
        "--download-sections".to_string(),
        section,
    ];

    if is_audio_only {
        args.extend(["-f".to_string(), "bestaudio/best".to_string()]);
    } else {
        let target_h = task
            .quality
            .as_deref()
            .and_then(parse_target_height)
            .unwrap_or(i32::MAX);
        let fmt_sel = if target_h >= i32::MAX {
            "bestvideo+bestaudio/best".to_string()
        } else {
            format!(
                "bestvideo[height<={}]+bestaudio/best[height<={}]/best",
                target_h, target_h
            )
        };
        args.extend([
            "-f".to_string(),
            fmt_sel,
            "--merge-output-format".to_string(),
            "mkv".to_string(),
        ]);
    }

    if let Some(dir) = ffmpeg_dir {
        args.push("--ffmpeg-location".to_string());
        args.push(dir.to_string_lossy().to_string());
    }

    args.extend([
        "-o".to_string(),
        out_template.to_string(),
        page_url.to_string(),
    ]);
    args
}

async fn run_ffmpeg(args: &[String]) -> Result<(), String> {
    let bin = paths::resolve_ffmpeg().ok_or_else(|| {
        "Built-in media processor is still initializing. Please try again in a moment.".to_string()
    })?;
    let mut cmd = Command::new(bin);
    cmd.args(["-hide_banner", "-nostdin", "-y", "-loglevel", "error"])
        .args(args);
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to start FFmpeg: {}", e))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let snippet = err.lines().rev().take(2).collect::<Vec<_>>().join(" ");
        return Err(format!("FFmpeg failed: {}", snippet.trim()));
    }
    Ok(())
}

fn parse_target_height(quality: &str) -> Option<i32> {
    let trimmed = quality.trim();
    if trimmed.is_empty() {
        return None;
    }
    let upper = trimmed.to_uppercase();
    if upper == "BEST" || upper == "ORIGINAL" || upper == "MAX" || upper == "SOURCE" {
        return Some(i32::MAX);
    }
    // Check explicit numeric height first (e.g. "4320", "4320p", "4320p MP4", "4320p 8K", "P4320", "8640p60")
    for token in upper.split(|c: char| c.is_whitespace() || c == '/' || c == '-' || c == '_') {
        let t = token.trim();
        if t.is_empty() {
            continue;
        }
        if let Some(rest) = t.strip_prefix('P') {
            if let Ok(n) = rest.parse::<i32>() {
                if n >= 144 {
                    return Some(n);
                }
            }
        }
        if let Some(idx) = t.find('P') {
            let prefix = &t[..idx];
            if !prefix.is_empty() && prefix.chars().all(|c| c.is_ascii_digit()) {
                if let Ok(n) = prefix.parse::<i32>() {
                    if n >= 144 {
                        return Some(n);
                    }
                }
            }
        }
        if t.chars().all(|c| c.is_ascii_digit()) {
            if let Ok(n) = t.parse::<i32>() {
                if n >= 144 {
                    return Some(n);
                }
            }
        }
    }
    // Named tier aliases (e.g. "16K", "12K", "8K", "6K", "5K", "4K", "2K")
    for token in upper.split(|c: char| !c.is_ascii_alphanumeric()) {
        match token {
            "16K" => return Some(8640),
            "12K" => return Some(6480),
            "8K" => return Some(4320),
            "6K" => return Some(3240),
            "5K" => return Some(2880),
            "4K" | "UHD" => return Some(2160),
            "2K" | "QHD" => return Some(1440),
            "FHD" => return Some(1080),
            "HD" => return Some(720),
            _ => {}
        }
    }
    None
}

fn pick_batch_option(options: &[DownloadOption], quality: &str) -> Option<DownloadOption> {
    if quality == "AUDIO" || quality == "MP3" {
        if quality == "MP3" {
            if let Some(m) = options.iter().find(|o| o.kind == FormatKind::Audio && o.ext == "mp3") {
                return Some(m.clone());
            }
        }
        return options
            .iter()
            .filter(|o| o.kind == FormatKind::Audio && !o.extract_audio)
            .max_by_key(|o| ((o.ext == "m4a") as i32, o.bitrate))
            .cloned()
            .or_else(|| options.iter().find(|o| o.kind == FormatKind::Audio).cloned());
    }
    let target = parse_target_height(quality).unwrap_or(720);
    let videos: Vec<&DownloadOption> = options
        .iter()
        .filter(|o| o.kind == FormatKind::Video && !o.extract_audio)
        .collect();
    videos
        .iter()
        .filter(|o| o.height > 0 && o.height <= target)
        .max_by_key(|o| (o.height, o.width, o.fps, o.bitrate))
        .or_else(|| videos.iter().filter(|o| o.height > target).min_by_key(|o| o.height))
        .or_else(|| videos.last())
        .copied()
        .cloned()
}

fn pick_matching_option(
    options: &[DownloadOption],
    task: &DownloadTask,
    quality: &str,
) -> Option<DownloadOption> {
    if task.extract_audio || task.content_type == ContentType::Audio {
        return pick_batch_option(options, "AUDIO");
    }
    let target_ext = Path::new(&task.file_path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if let Some(h) = parse_target_height(quality) {
        if h >= i32::MAX {
            return pick_batch_option(options, "BEST");
        }
        options
            .iter()
            .filter(|o| o.kind == FormatKind::Video && !o.extract_audio)
            .min_by_key(|o| {
                (
                    (o.height - h).abs(),
                    if !target_ext.is_empty() && o.ext == target_ext { 0 } else { 1 },
                    -o.fps,
                    -o.bitrate,
                )
            })
            .cloned()
    } else {
        pick_batch_option(options, "BEST")
    }
}

fn option_to_request(
    opt: &DownloadOption,
    title: &str,
    page_url: Option<String>,
    thumbnail: Option<String>,
    duration_sec: i64,
    headers: HashMap<String, String>,
    folder: Option<String>,
) -> DownloadRequest {
    let quality = match opt.kind {
        FormatKind::Image => None,
        FormatKind::Video if opt.height > 0 => Some(format!("{}p", opt.height)),
        FormatKind::Video => Some("Video".to_string()),
        FormatKind::Audio => Some(if opt.bitrate > 0 {
            format!("{} {}K", opt.ext.to_uppercase(), opt.bitrate)
        } else {
            opt.ext.to_uppercase()
        }),
    };
    DownloadRequest {
        title: if title.trim().is_empty() {
            "video".to_string()
        } else {
            title.to_string()
        },
        url: opt.url.clone(),
        audio_url: opt.audio_url.clone(),
        ext: opt.ext.clone(),
        mime_type: opt.mime_type.clone(),
        page_url,
        thumbnail,
        quality,
        size_bytes: opt.size_bytes,
        audio_size_bytes: opt.audio_size_bytes,
        duration_sec,
        headers,
        protocol: opt.protocol.clone(),
        extract_audio: opt.extract_audio,
        clip_start_ms: 0,
        clip_end_ms: 0,
        folder,
        start_after: 0,
        artist: None,
        album: None,
        year: None,
        track_number: None,
        custom_filename: None,
        target_dir: None,
    }
}

fn vtt_to_srt(vtt: &str) -> String {
    let mut out = String::new();
    let mut idx = 1;
    let blocks = vtt.replace("\r\n", "\n");
    for block in blocks.split("\n\n") {
        let lines: Vec<&str> = block
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if let Some(pos) = lines.iter().position(|l| l.contains("-->")) {
            let ts = lines[pos]
                .split_whitespace()
                .take(3)
                .collect::<Vec<_>>()
                .join(" ")
                .replace('.', ",");
            let text_lines = &lines[pos + 1..];
            if !text_lines.is_empty() {
                out.push_str(&format!("{}\n{}\n{}\n\n", idx, ts, text_lines.join("\n")));
                idx += 1;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn video_opt(id: &str, height: i32, width: i32, ext: &str, fps: i32) -> DownloadOption {
        DownloadOption {
            id: id.to_string(),
            kind: FormatKind::Video,
            title: format!("{}p", height),
            info: ext.to_uppercase(),
            ext: ext.to_string(),
            mime_type: if ext == "webm" { "video/webm" } else { "video/mp4" }.to_string(),
            url: format!("https://cdn.example/{}.{}", id, ext),
            audio_url: Some("https://cdn.example/audio.m4a".to_string()),
            size_bytes: 100_000_000,
            audio_size_bytes: 5_000_000,
            bitrate: 40_000,
            height,
            width,
            fps,
            vcodec: Some("AV1".to_string()),
            dynamic_range: None,
            label: resolution_tier_label(width, height).map(|s| s.to_string()),
            protocol: StreamProtocol::Http,
            extract_audio: false,
            thumbnail: None,
            images: vec![],
        }
    }

    #[test]
    fn parses_arbitrary_high_resolution_strings() {
        assert_eq!(parse_target_height("BEST"), Some(i32::MAX));
        assert_eq!(parse_target_height("P4320"), Some(4320));
        assert_eq!(parse_target_height("4320p MP4"), Some(4320));
        assert_eq!(parse_target_height("4320p 8K"), Some(4320));
        assert_eq!(parse_target_height("8640p60"), Some(8640));
        assert_eq!(parse_target_height("8K"), Some(4320));
        assert_eq!(parse_target_height("16K"), Some(8640));
        assert_eq!(parse_target_height("5K"), Some(2880));
        assert_eq!(parse_target_height("2160p WEBM"), Some(2160));
    }

    #[test]
    fn batch_and_refresh_selection_preserve_8k_and_16k() {
        let opts = vec![
            video_opt("v720", 720, 1280, "mp4", 30),
            video_opt("v2160", 2160, 3840, "mp4", 60),
            video_opt("v4320", 4320, 7680, "mp4", 60),
            video_opt("v8640", 8640, 15360, "mp4", 60),
        ];

        assert_eq!(pick_batch_option(&opts, "BEST").unwrap().height, 8640);
        assert_eq!(pick_batch_option(&opts, "P4320").unwrap().height, 4320);
        assert_eq!(pick_batch_option(&opts, "P2160").unwrap().height, 2160);

        let task = DownloadTask {
            id: 1,
            title: "Test 8K".to_string(),
            page_url: Some("https://www.youtube.com/watch?v=test8k12345".to_string()),
            source_host: Some("youtube.com".to_string()),
            thumbnail: None,
            url: "https://cdn.example/v4320.mp4".to_string(),
            audio_url: Some("https://cdn.example/audio.m4a".to_string()),
            file_path: "/tmp/Test 8K.mp4".to_string(),
            mime_type: "video/mp4".to_string(),
            content_type: ContentType::Video,
            quality: Some("4320p MP4".to_string()),
            total_bytes: 0,
            downloaded_bytes: 0,
            audio_total_bytes: 0,
            audio_downloaded_bytes: 0,
            status: DownloadStatus::Running,
            error: None,
            duration_sec: 120,
            created_at: 0,
            completed_at: 0,
            in_vault: false,
            deleted_at: 0,
            last_played_position_ms: 0,
            speed_bps: 0,
            protocol: StreamProtocol::Http,
            extract_audio: false,
            clip_start_ms: 0,
            clip_end_ms: 0,
            start_after: 0,
            headers: HashMap::new(),
        };

        // Regression test: previously "4320p MP4" failed parsing and downgraded to 720p!
        let refreshed = pick_matching_option(&opts, &task, "4320p MP4").unwrap();
        assert_eq!(refreshed.height, 4320);
    }

    #[test]
    fn clip_ffmpeg_args_strip_bad_headers_and_use_duration_not_input_to() {
        let mut hdrs = HashMap::new();
        hdrs.insert("User-Agent".to_string(), "CustomUA/1.0".to_string());
        hdrs.insert("Accept-Encoding".to_string(), "gzip, deflate".to_string());
        hdrs.insert("Referer".to_string(), "https://www.youtube.com/".to_string());
        hdrs.insert("x-qt-tag-artist".to_string(), "Artist".to_string());

        let out = PathBuf::from("/tmp/task-1.clip.mkv");
        let args = build_clip_ffmpeg_args(
            "https://rr1.googlevideo.com/videoplayback?v=1",
            Some("https://rr1.googlevideo.com/videoplayback?a=1"),
            &hdrs,
            12_500,
            42_500,
            false,
            &out,
        );

        assert!(!args.iter().any(|a| a == "-to"));
        assert!(args.iter().any(|a| a == "-reconnect"));
        assert!(args.iter().any(|a| a == "12.500"));
        assert!(args.iter().any(|a| a == "30.000"));
        let joined = args.join(" ");
        assert!(!joined.to_lowercase().contains("accept-encoding"));
        assert!(!joined.contains("x-qt-tag-artist"));
        assert!(joined.contains("Referer: https://www.youtube.com/"));
        assert!(joined.contains("-map 0:v:0? -map 1:a:0?"));
    }

    #[test]
    fn ytdlp_clip_args_include_download_sections_and_resolution_cap() {
        let task = DownloadTask {
            id: 7,
            title: "Clip".to_string(),
            page_url: Some("https://www.youtube.com/watch?v=abc123def45".to_string()),
            source_host: Some("youtube.com".to_string()),
            thumbnail: None,
            url: String::new(),
            audio_url: None,
            file_path: "/tmp/Clip.mp4".to_string(),
            mime_type: "video/mp4".to_string(),
            content_type: ContentType::Video,
            quality: Some("4320p MP4".to_string()),
            total_bytes: 0,
            downloaded_bytes: 0,
            audio_total_bytes: 0,
            audio_downloaded_bytes: 0,
            status: DownloadStatus::Running,
            error: None,
            duration_sec: 30,
            created_at: 0,
            completed_at: 0,
            in_vault: false,
            deleted_at: 0,
            last_played_position_ms: 0,
            speed_bps: 0,
            protocol: StreamProtocol::Http,
            extract_audio: false,
            clip_start_ms: 15_000,
            clip_end_ms: 45_000,
            start_after: 0,
            headers: HashMap::new(),
        };

        let args = build_ytdlp_clip_args(
            "https://www.youtube.com/watch?v=abc123def45",
            &task,
            false,
            "/tmp/task-7.ytclip.%(ext)s",
            Some(Path::new("/usr/bin")),
        );
        assert!(args.contains(&"--download-sections".to_string()));
        assert!(args.contains(&"*15.000-45.000".to_string()));
        assert!(args.iter().any(|a| a.contains("height<=4320")));
        assert!(args.contains(&"--merge-output-format".to_string()));
        assert!(args.contains(&"mkv".to_string()));
    }
}


