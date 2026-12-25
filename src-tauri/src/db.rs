use crate::models::*;
use crate::paths;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use std::sync::Mutex;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open() -> Result<Self, String> {
        let path = paths::db_path();
        let conn = Connection::open(&path).map_err(|e| format!("Failed to open DB: {}", e))?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;

            CREATE TABLE IF NOT EXISTS downloads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                page_url TEXT,
                source_host TEXT,
                thumbnail TEXT,
                url TEXT NOT NULL,
                audio_url TEXT,
                file_path TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                content_type TEXT NOT NULL,
                quality TEXT,
                total_bytes INTEGER NOT NULL DEFAULT -1,
                downloaded_bytes INTEGER NOT NULL DEFAULT 0,
                audio_total_bytes INTEGER NOT NULL DEFAULT -1,
                audio_downloaded_bytes INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'QUEUED',
                error TEXT,
                duration_sec INTEGER NOT NULL DEFAULT -1,
                created_at INTEGER NOT NULL,
                completed_at INTEGER NOT NULL DEFAULT 0,
                in_vault INTEGER NOT NULL DEFAULT 0,
                deleted_at INTEGER NOT NULL DEFAULT 0,
                last_played_position_ms INTEGER NOT NULL DEFAULT 0,
                headers TEXT,
                protocol TEXT NOT NULL DEFAULT 'HTTP',
                extract_audio INTEGER NOT NULL DEFAULT 0,
                clip_start_ms INTEGER NOT NULL DEFAULT 0,
                clip_end_ms INTEGER NOT NULL DEFAULT 0,
                start_after INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
            CREATE INDEX IF NOT EXISTS idx_downloads_deleted ON downloads(deleted_at);

            CREATE TABLE IF NOT EXISTS bulk_jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                folder TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                quality TEXT NOT NULL DEFAULT 'P720'
            );

            CREATE TABLE IF NOT EXISTS bulk_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_id INTEGER NOT NULL,
                position INTEGER NOT NULL,
                link TEXT NOT NULL,
                title TEXT,
                status TEXT NOT NULL DEFAULT 'PENDING',
                message TEXT,
                download_id INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (job_id) REFERENCES bulk_jobs(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_bulk_items_job ON bulk_items(job_id);

            CREATE TABLE IF NOT EXISTS local_playlists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                is_music INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                source TEXT
            );

            CREATE TABLE IF NOT EXISTS local_playlist_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                playlist_id INTEGER NOT NULL,
                position INTEGER NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                thumbnail TEXT,
                uploader TEXT,
                duration_sec INTEGER NOT NULL DEFAULT -1,
                added_at INTEGER NOT NULL,
                FOREIGN KEY (playlist_id) REFERENCES local_playlists(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_lpi_playlist ON local_playlist_items(playlist_id);

            CREATE TABLE IF NOT EXISTS subscriptions (
                url TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                avatar TEXT,
                subscribed_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS play_history (
                item_key TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                position_ms INTEGER NOT NULL DEFAULT 0,
                duration_ms INTEGER NOT NULL DEFAULT 0,
                opened_at INTEGER NOT NULL,
                thumbnail TEXT,
                uploader TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_play_history_opened ON play_history(opened_at DESC);

            CREATE TABLE IF NOT EXISTS saved_videos (
                url TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                thumbnail TEXT,
                uploader TEXT NOT NULL DEFAULT '',
                duration_sec INTEGER NOT NULL DEFAULT -1,
                saved_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS search_history (
                query TEXT PRIMARY KEY,
                searched_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                url TEXT NOT NULL,
                built_in INTEGER NOT NULL DEFAULT 0,
                position INTEGER NOT NULL DEFAULT 100
            );

            CREATE TABLE IF NOT EXISTS tracked_sources (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                url TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'CHANNEL',
                avatar TEXT,
                auto_add INTEGER NOT NULL DEFAULT 0,
                save_as_audio INTEGER NOT NULL DEFAULT 0,
                subfolder TEXT NOT NULL DEFAULT '',
                interval_min INTEGER NOT NULL DEFAULT 60,
                last_checked_at INTEGER NOT NULL DEFAULT 0,
                known_urls TEXT NOT NULL DEFAULT '[]',
                new_items TEXT NOT NULL DEFAULT '[]',
                created_at INTEGER NOT NULL
            );
            ",
        )
        .map_err(|e| format!("Failed to init schema: {}", e))?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.seed_default_sites()?;
        Ok(db)
    }

    fn seed_default_sites(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM sites", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if count == 0 {
            let defaults = [
                ("YouTube", "quicktube://youtube", true, -1),
                ("YouTube Web", "https://www.youtube.com/", true, 0),
                ("Instagram", "https://www.instagram.com/", true, 1),
                ("Facebook", "https://www.facebook.com/", true, 2),
                ("TikTok", "https://www.tiktok.com/", true, 3),
                ("Twitter/X", "https://x.com/", true, 4),
                ("Dailymotion", "https://www.dailymotion.com/", true, 5),
                ("Vimeo", "https://vimeo.com/", true, 6),
                ("SoundCloud", "https://soundcloud.com/", true, 7),
                ("Bilibili", "https://www.bilibili.com/", true, 8),
                ("Twitch", "https://www.twitch.tv/", true, 9),
                ("Reddit", "https://www.reddit.com/", true, 10),
            ];
            for (name, url, built_in, pos) in defaults {
                conn.execute(
                    "INSERT INTO sites (name, url, built_in, position) VALUES (?1, ?2, ?3, ?4)",
                    params![name, url, built_in as i32, pos],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    // ---------------- Settings ----------------

    pub fn load_settings(&self) -> AppSettings {
        let path = paths::settings_path();
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(s) = serde_json::from_str::<AppSettings>(&raw) {
                return s;
            }
        }
        AppSettings::default()
    }

    pub fn save_settings(&self, s: &AppSettings) -> Result<(), String> {
        let path = paths::settings_path();
        let raw = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
        std::fs::write(&path, raw).map_err(|e| e.to_string())
    }

    // ---------------- Downloads ----------------

    fn row_to_download(r: &rusqlite::Row<'_>) -> rusqlite::Result<DownloadTask> {
        let headers_str: Option<String> = r.get(23)?;
        let headers: HashMap<String, String> = headers_str
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let proto_str: String = r.get(24)?;
        let protocol = match proto_str.as_str() {
            "HLS" => StreamProtocol::Hls,
            "DASH" => StreamProtocol::Dash,
            _ => StreamProtocol::Http,
        };
        Ok(DownloadTask {
            id: r.get(0)?,
            title: r.get(1)?,
            page_url: r.get(2)?,
            source_host: r.get(3)?,
            thumbnail: r.get(4)?,
            url: r.get(5)?,
            audio_url: r.get(6)?,
            file_path: r.get(7)?,
            mime_type: r.get(8)?,
            content_type: ContentType::parse(&r.get::<_, String>(9)?),
            quality: r.get(10)?,
            total_bytes: r.get(11)?,
            downloaded_bytes: r.get(12)?,
            audio_total_bytes: r.get(13)?,
            audio_downloaded_bytes: r.get(14)?,
            status: DownloadStatus::parse(&r.get::<_, String>(15)?),
            error: r.get(16)?,
            duration_sec: r.get(17)?,
            created_at: r.get(18)?,
            completed_at: r.get(19)?,
            in_vault: r.get::<_, i32>(20)? != 0,
            deleted_at: r.get(21)?,
            last_played_position_ms: r.get(22)?,
            speed_bps: 0,
            protocol,
            extract_audio: r.get::<_, i32>(25)? != 0,
            clip_start_ms: r.get(26)?,
            clip_end_ms: r.get(27)?,
            start_after: r.get(28)?,
            headers,
        })
    }

    const DOWNLOAD_COLS: &'static str = "id, title, page_url, source_host, thumbnail, url, audio_url, file_path, mime_type, content_type, quality, total_bytes, downloaded_bytes, audio_total_bytes, audio_downloaded_bytes, status, error, duration_sec, created_at, completed_at, in_vault, deleted_at, last_played_position_ms, headers, protocol, extract_audio, clip_start_ms, clip_end_ms, start_after";

    pub fn list_downloads(&self) -> Result<Vec<DownloadTask>, String> {
        let conn = self.conn.lock().unwrap();
        let sql = format!(
            "SELECT {} FROM downloads WHERE deleted_at = 0 ORDER BY created_at DESC",
            Self::DOWNLOAD_COLS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], Self::row_to_download)
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(rows)
    }

    pub fn get_download(&self, id: i64) -> Result<Option<DownloadTask>, String> {
        let conn = self.conn.lock().unwrap();
        let sql = format!("SELECT {} FROM downloads WHERE id = ?1", Self::DOWNLOAD_COLS);
        conn.query_row(&sql, params![id], Self::row_to_download)
            .optional()
            .map_err(|e| e.to_string())
    }

    pub fn downloads_by_status(&self, statuses: &[DownloadStatus]) -> Result<Vec<DownloadTask>, String> {
        let conn = self.conn.lock().unwrap();
        let placeholders = statuses
            .iter()
            .map(|s| format!("'{}'", s.as_str()))
            .collect::<Vec<_>>()
            .join(",");
        let sql = format!(
            "SELECT {} FROM downloads WHERE deleted_at = 0 AND status IN ({}) ORDER BY created_at ASC",
            Self::DOWNLOAD_COLS,
            placeholders
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], Self::row_to_download)
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(rows)
    }

    pub fn count_with_path(&self, file_path: &str) -> i64 {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT COUNT(*) FROM downloads WHERE file_path = ?1 AND deleted_at = 0",
            params![file_path],
            |r| r.get(0),
        )
        .unwrap_or(0)
    }

    pub fn find_existing_download(
        &self,
        page_url: Option<&str>,
        title: &str,
        quality: Option<&str>,
    ) -> Option<DownloadTask> {
        let conn = self.conn.lock().unwrap();
        if let Some(pu) = page_url {
            if !pu.is_empty() {
                let sql = format!(
                    "SELECT {} FROM downloads WHERE page_url = ?1 AND COALESCE(quality,'') = COALESCE(?2,'') AND ((status = 'COMPLETED') OR (deleted_at = 0 AND status != 'FAILED')) ORDER BY created_at DESC LIMIT 1",
                    Self::DOWNLOAD_COLS
                );
                if let Ok(Some(task)) = conn
                    .query_row(&sql, params![pu, quality], Self::row_to_download)
                    .optional()
                {
                    if task.status != DownloadStatus::Completed
                        || std::path::Path::new(&task.file_path).exists()
                    {
                        return Some(task);
                    }
                }
            }
        }
        let sql = format!(
            "SELECT {} FROM downloads WHERE title = ?1 AND COALESCE(quality,'') = COALESCE(?2,'') AND ((status = 'COMPLETED') OR (deleted_at = 0 AND status != 'FAILED')) ORDER BY created_at DESC LIMIT 1",
            Self::DOWNLOAD_COLS
        );
        conn.query_row(&sql, params![title, quality], Self::row_to_download)
            .optional()
            .ok()
            .flatten()
            .filter(|t| {
                t.status != DownloadStatus::Completed
                    || std::path::Path::new(&t.file_path).exists()
            })
    }

    pub fn insert_download(&self, t: &DownloadTask) -> Result<i64, String> {
        let conn = self.conn.lock().unwrap();
        let headers_json = if t.headers.is_empty() {
            None
        } else {
            serde_json::to_string(&t.headers).ok()
        };
        let proto = match t.protocol {
            StreamProtocol::Hls => "HLS",
            StreamProtocol::Dash => "DASH",
            StreamProtocol::Http => "HTTP",
        };
        conn.execute(
            "INSERT INTO downloads (
                title, page_url, source_host, thumbnail, url, audio_url, file_path, mime_type,
                content_type, quality, total_bytes, downloaded_bytes, audio_total_bytes,
                audio_downloaded_bytes, status, error, duration_sec, created_at, completed_at,
                in_vault, deleted_at, last_played_position_ms, headers, protocol, extract_audio,
                clip_start_ms, clip_end_ms, start_after
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27,?28)",
            params![
                t.title,
                t.page_url,
                t.source_host,
                t.thumbnail,
                t.url,
                t.audio_url,
                t.file_path,
                t.mime_type,
                t.content_type.as_str(),
                t.quality,
                t.total_bytes,
                t.downloaded_bytes,
                t.audio_total_bytes,
                t.audio_downloaded_bytes,
                t.status.as_str(),
                t.error,
                t.duration_sec,
                t.created_at,
                t.completed_at,
                t.in_vault as i32,
                t.deleted_at,
                t.last_played_position_ms,
                headers_json,
                proto,
                t.extract_audio as i32,
                t.clip_start_ms,
                t.clip_end_ms,
                t.start_after,
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }

    pub fn update_download_status(&self, id: i64, status: DownloadStatus, error: Option<&str>) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET status = ?2, error = ?3 WHERE id = ?1",
            params![id, status.as_str(), error],
        );
    }

    pub fn update_download_transfer(
        &self,
        id: i64,
        downloaded: i64,
        audio_downloaded: i64,
        total: i64,
        audio_total: i64,
    ) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET downloaded_bytes = ?2, audio_downloaded_bytes = ?3, total_bytes = ?4, audio_total_bytes = ?5 WHERE id = ?1",
            params![id, downloaded, audio_downloaded, total, audio_total],
        );
    }

    pub fn update_download_completed(&self, id: i64, file_path: &str, size_bytes: i64, duration_sec: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET file_path = ?2, total_bytes = ?3, downloaded_bytes = ?3, audio_total_bytes = -1, audio_downloaded_bytes = 0, duration_sec = CASE WHEN ?4 > 0 THEN ?4 ELSE duration_sec END, status = 'COMPLETED', completed_at = ?5, error = NULL WHERE id = ?1",
            params![id, file_path, size_bytes, duration_sec, paths::now_ms()],
        );
    }

    pub fn update_download_urls(&self, id: i64, url: &str, audio_url: Option<&str>) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET url = ?2, audio_url = ?3 WHERE id = ?1",
            params![id, url, audio_url],
        );
    }

    pub fn delete_download_row(&self, id: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute("DELETE FROM downloads WHERE id = ?1", params![id]);
    }

    pub fn soft_delete_download(&self, id: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET deleted_at = ?2 WHERE id = ?1",
            params![id, paths::now_ms()],
        );
    }

    pub fn save_download_position(&self, id: i64, pos_ms: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE downloads SET last_played_position_ms = ?2 WHERE id = ?1",
            params![id, pos_ms],
        );
    }

    // ---------------- Bulk Downloads ----------------

    pub fn create_bulk_job(
        &self,
        name: &str,
        folder: &str,
        quality: &str,
        links: &[String],
    ) -> Result<i64, String> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO bulk_jobs (name, folder, created_at, quality) VALUES (?1, ?2, ?3, ?4)",
            params![name, folder, paths::now_ms(), quality],
        )
        .map_err(|e| e.to_string())?;
        let job_id = tx.last_insert_rowid();
        for (i, link) in links.iter().enumerate() {
            tx.execute(
                "INSERT INTO bulk_items (job_id, position, link, status, download_id) VALUES (?1, ?2, ?3, 'PENDING', 0)",
                params![job_id, i as i32, link],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(job_id)
    }

    pub fn list_bulk_jobs(&self) -> Result<Vec<BulkJob>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id, name, folder, created_at, quality FROM bulk_jobs ORDER BY created_at DESC")
            .map_err(|e| e.to_string())?;
        let jobs: Vec<(i64, String, String, i64, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);
        let mut out = Vec::with_capacity(jobs.len());
        for (id, name, folder, created_at, quality) in jobs {
            let items = Self::load_bulk_items_conn(&conn, id)?;
            out.push(BulkJob {
                id,
                name,
                folder,
                created_at,
                quality,
                items,
            });
        }
        Ok(out)
    }

    pub fn get_bulk_job(&self, id: i64) -> Result<Option<BulkJob>, String> {
        let conn = self.conn.lock().unwrap();
        let row = conn
            .query_row(
                "SELECT id, name, folder, created_at, quality FROM bulk_jobs WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some((id, name, folder, created_at, quality)) = row {
            let items = Self::load_bulk_items_conn(&conn, id)?;
            Ok(Some(BulkJob {
                id,
                name,
                folder,
                created_at,
                quality,
                items,
            }))
        } else {
            Ok(None)
        }
    }

    fn load_bulk_items_conn(conn: &Connection, job_id: i64) -> Result<Vec<BulkItem>, String> {
        let mut stmt = conn
            .prepare("SELECT id, job_id, position, link, title, status, message, download_id FROM bulk_items WHERE job_id = ?1 ORDER BY position ASC")
            .map_err(|e| e.to_string())?;
        let items = stmt
            .query_map(params![job_id], |r| {
                Ok(BulkItem {
                    id: r.get(0)?,
                    job_id: r.get(1)?,
                    position: r.get(2)?,
                    link: r.get(3)?,
                    title: r.get(4)?,
                    status: r.get(5)?,
                    message: r.get(6)?,
                    download_id: r.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(items)
    }

    pub fn update_bulk_item(
        &self,
        item_id: i64,
        status: &str,
        title: Option<&str>,
        message: Option<&str>,
        download_id: i64,
    ) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE bulk_items SET status = ?2, title = COALESCE(?3, title), message = ?4, download_id = CASE WHEN ?5 > 0 THEN ?5 ELSE download_id END WHERE id = ?1",
            params![item_id, status, title, message, download_id],
        );
    }

    pub fn reset_failed_bulk_items(&self, job_id: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute(
            "UPDATE bulk_items SET status = 'PENDING', message = NULL WHERE job_id = ?1 AND status IN ('FAILED', 'NOT_FOUND')",
            params![job_id],
        );
    }

    pub fn delete_bulk_job(&self, job_id: i64) {
        let conn = self.conn.lock().unwrap();
        let _ = conn.execute("DELETE FROM bulk_jobs WHERE id = ?1", params![job_id]);
    }

    // ---------------- Local Playlists ----------------

    pub fn list_local_playlists(&self, music_filter: Option<bool>) -> Result<Vec<LocalPlaylist>, String> {
        let conn = self.conn.lock().unwrap();
        let sql = match music_filter {
            Some(true) => "SELECT id, name, is_music, created_at, source FROM local_playlists WHERE is_music = 1 ORDER BY created_at DESC",
            Some(false) => "SELECT id, name, is_music, created_at, source FROM local_playlists WHERE is_music = 0 ORDER BY created_at DESC",
            None => "SELECT id, name, is_music, created_at, source FROM local_playlists ORDER BY created_at DESC",
        };
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let base: Vec<(i64, String, bool, i64, Option<String>)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i32>(2)? != 0, r.get(3)?, r.get(4)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);

        let mut out = Vec::with_capacity(base.len());
        for (id, name, is_music, created_at, source) in base {
            let count: i32 = conn
                .query_row(
                    "SELECT COUNT(*) FROM local_playlist_items WHERE playlist_id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            let mut cstmt = conn
                .prepare("SELECT thumbnail FROM local_playlist_items WHERE playlist_id = ?1 AND thumbnail IS NOT NULL AND thumbnail != '' ORDER BY position ASC LIMIT 4")
                .map_err(|e| e.to_string())?;
            let covers: Vec<String> = cstmt
                .query_map(params![id], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            out.push(LocalPlaylist {
                id,
                name,
                is_music,
                count,
                covers,
                source,
                created_at,
            });
        }
        Ok(out)
    }

    pub fn create_local_playlist(&self, name: &str, is_music: bool, source: Option<&str>) -> Result<i64, String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO local_playlists (name, is_music, created_at, source) VALUES (?1, ?2, ?3, ?4)",
            params![name.trim(), is_music as i32, paths::now_ms(), source],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }

    pub fn rename_local_playlist(&self, id: i64, name: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE local_playlists SET name = ?2 WHERE id = ?1",
            params![id, name.trim()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_local_playlist(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM local_playlists WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_local_playlist_entries(&self, playlist_id: i64) -> Result<Vec<LocalPlaylistEntry>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id, url, title, thumbnail, uploader, duration_sec FROM local_playlist_items WHERE playlist_id = ?1 ORDER BY position ASC, added_at ASC")
            .map_err(|e| e.to_string())?;
        let entries = stmt
            .query_map(params![playlist_id], |r| {
                Ok(LocalPlaylistEntry {
                    id: r.get(0)?,
                    item: MediaItem {
                        url: r.get(1)?,
                        title: r.get(2)?,
                        thumbnail: r.get(3)?,
                        uploader: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                        duration_sec: r.get(5)?,
                        kind: ItemKind::Video,
                        ..Default::default()
                    },
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(entries)
    }

    pub fn add_to_local_playlist(&self, playlist_id: i64, item: &MediaItem) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let max_pos: i32 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM local_playlist_items WHERE playlist_id = ?1",
                params![playlist_id],
                |r| r.get(0),
            )
            .unwrap_or(-1);
        conn.execute(
            "INSERT INTO local_playlist_items (playlist_id, position, url, title, thumbnail, uploader, duration_sec, added_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                playlist_id,
                max_pos + 1,
                item.url,
                item.title,
                item.thumbnail,
                item.uploader,
                item.duration_sec,
                paths::now_ms()
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_local_playlist_entry(&self, entry_id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM local_playlist_items WHERE id = ?1", params![entry_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Subscriptions ----------------

    pub fn list_subscriptions(&self) -> Result<Vec<Subscription>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT url, name, avatar, subscribed_at FROM subscriptions ORDER BY subscribed_at DESC")
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map([], |r| {
                Ok(Subscription {
                    url: r.get(0)?,
                    name: r.get(1)?,
                    avatar: r.get(2)?,
                    subscribed_at: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(out)
    }

    pub fn subscribe(&self, url: &str, name: &str, avatar: Option<&str>) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO subscriptions (url, name, avatar, subscribed_at) VALUES (?1, ?2, ?3, ?4)",
            params![url, name, avatar, paths::now_ms()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn unsubscribe(&self, url: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM subscriptions WHERE url = ?1", params![url])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Play History ----------------

    pub fn list_play_history(&self) -> Result<Vec<PlayHistoryEntry>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT item_key, title, position_ms, duration_ms, opened_at, thumbnail, uploader FROM play_history ORDER BY opened_at DESC LIMIT 300")
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map([], |r| {
                Ok(PlayHistoryEntry {
                    key: r.get(0)?,
                    title: r.get(1)?,
                    position_ms: r.get(2)?,
                    duration_ms: r.get(3)?,
                    opened_at: r.get(4)?,
                    thumbnail: r.get(5)?,
                    uploader: r.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(out)
    }

    pub fn upsert_play_history(&self, entry: &PlayHistoryEntry) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO play_history (item_key, title, position_ms, duration_ms, opened_at, thumbnail, uploader) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                entry.key,
                entry.title,
                entry.position_ms,
                entry.duration_ms,
                entry.opened_at,
                entry.thumbnail,
                entry.uploader,
            ],
        )
        .map_err(|e| e.to_string())?;
        // Keep capped at 300
        let _ = conn.execute(
            "DELETE FROM play_history WHERE item_key NOT IN (SELECT item_key FROM play_history ORDER BY opened_at DESC LIMIT 300)",
            [],
        );
        Ok(())
    }

    pub fn remove_play_history(&self, keys: &[String]) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        for k in keys {
            let _ = conn.execute("DELETE FROM play_history WHERE item_key = ?1", params![k]);
        }
        Ok(())
    }

    pub fn clear_play_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM play_history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Saved Videos (Watch Later) ----------------

    pub fn list_saved_videos(&self) -> Result<Vec<SavedVideo>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT url, title, thumbnail, uploader, duration_sec, saved_at FROM saved_videos ORDER BY saved_at DESC")
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map([], |r| {
                Ok(SavedVideo {
                    url: r.get(0)?,
                    title: r.get(1)?,
                    thumbnail: r.get(2)?,
                    uploader: r.get(3)?,
                    duration_sec: r.get(4)?,
                    saved_at: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(out)
    }

    pub fn toggle_saved_video(&self, v: &SavedVideo) -> Result<bool, String> {
        let conn = self.conn.lock().unwrap();
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM saved_videos WHERE url = ?1",
                params![v.url],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists > 0 {
            conn.execute("DELETE FROM saved_videos WHERE url = ?1", params![v.url])
                .map_err(|e| e.to_string())?;
            Ok(false)
        } else {
            conn.execute(
                "INSERT INTO saved_videos (url, title, thumbnail, uploader, duration_sec, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![v.url, v.title, v.thumbnail, v.uploader, v.duration_sec, paths::now_ms()],
            )
            .map_err(|e| e.to_string())?;
            Ok(true)
        }
    }

    // ---------------- Search History ----------------

    pub fn list_search_history(&self) -> Result<Vec<String>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT query FROM search_history ORDER BY searched_at DESC LIMIT 30")
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map([], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(out)
    }

    pub fn add_search_history(&self, query: &str) -> Result<(), String> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(());
        }
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO search_history (query, searched_at) VALUES (?1, ?2)",
            params![q, paths::now_ms()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_search_history(&self, query: &str) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM search_history WHERE query = ?1", params![query])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_search_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM search_history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Sites ----------------

    pub fn list_sites(&self) -> Result<Vec<Site>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id, name, url, built_in, position FROM sites ORDER BY position ASC, id ASC")
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map([], |r| {
                Ok(Site {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    url: r.get(2)?,
                    built_in: r.get::<_, i32>(3)? != 0,
                    position: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(out)
    }

    pub fn add_site(&self, name: &str, url: &str) -> Result<Site, String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sites (name, url, built_in, position) VALUES (?1, ?2, 0, 100)",
            params![name.trim(), url.trim()],
        )
        .map_err(|e| e.to_string())?;
        let id = conn.last_insert_rowid();
        Ok(Site {
            id,
            name: name.trim().to_string(),
            url: url.trim().to_string(),
            built_in: false,
            position: 100,
        })
    }

    pub fn delete_site(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM sites WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Download History ----------------

    pub fn list_download_history(&self) -> Result<Vec<DownloadTask>, String> {
        let conn = self.conn.lock().unwrap();
        let sql = format!(
            "SELECT {} FROM downloads WHERE status = 'COMPLETED' ORDER BY completed_at DESC, created_at DESC LIMIT 1000",
            Self::DOWNLOAD_COLS
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], Self::row_to_download)
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(rows)
    }

    pub fn clear_download_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM downloads WHERE status = 'COMPLETED'", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ---------------- Tracked Sources (Channels & Playlists) ----------------

    fn row_to_tracked(r: &rusqlite::Row<'_>) -> rusqlite::Result<TrackedSource> {
        let known_json: String = r.get(10)?;
        let new_json: String = r.get(11)?;
        let known: Vec<String> = serde_json::from_str(&known_json).unwrap_or_default();
        let new_items: Vec<MediaItem> = serde_json::from_str(&new_json).unwrap_or_default();
        Ok(TrackedSource {
            id: r.get(0)?,
            url: r.get(1)?,
            title: r.get(2)?,
            kind: r.get(3)?,
            avatar: r.get(4)?,
            auto_add: r.get::<_, i32>(5)? != 0,
            save_as_audio: r.get::<_, i32>(6)? != 0,
            subfolder: r.get(7)?,
            interval_min: r.get(8)?,
            last_checked_at: r.get(9)?,
            known_count: known.len() as i32,
            new_items,
            created_at: r.get(12)?,
        })
    }

    pub fn list_tracked_sources(&self) -> Result<Vec<TrackedSource>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, url, title, kind, avatar, auto_add, save_as_audio, subfolder, interval_min, last_checked_at, known_urls, new_items, created_at FROM tracked_sources ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], Self::row_to_tracked)
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        Ok(rows)
    }

    pub fn get_tracked_source_raw(
        &self,
        id: i64,
    ) -> Result<Option<(TrackedSource, Vec<String>)>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT id, url, title, kind, avatar, auto_add, save_as_audio, subfolder, interval_min, last_checked_at, known_urls, new_items, created_at FROM tracked_sources WHERE id = ?1",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt
            .query_map(params![id], |r| {
                let known_json: String = r.get(10)?;
                let known: Vec<String> = serde_json::from_str(&known_json).unwrap_or_default();
                let src = Self::row_to_tracked(r)?;
                Ok((src, known))
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.next().and_then(Result::ok))
    }

    pub fn add_tracked_source(&self, input: &TrackedSourceInput) -> Result<TrackedSource, String> {
        let conn = self.conn.lock().unwrap();
        let now = paths::now_ms();
        let known_json = serde_json::to_string(&input.known_urls).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "INSERT INTO tracked_sources (url, title, kind, avatar, auto_add, save_as_audio, subfolder, interval_min, last_checked_at, known_urls, new_items, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, '[]', ?11)
             ON CONFLICT(url) DO UPDATE SET
               title = excluded.title,
               kind = excluded.kind,
               avatar = COALESCE(excluded.avatar, tracked_sources.avatar),
               auto_add = excluded.auto_add,
               save_as_audio = excluded.save_as_audio,
               subfolder = excluded.subfolder,
               interval_min = excluded.interval_min",
            params![
                input.url.trim(),
                input.title.trim(),
                input.kind,
                input.avatar,
                input.auto_add as i32,
                input.save_as_audio as i32,
                input.subfolder.trim(),
                input.interval_min.max(15),
                now,
                known_json,
                now,
            ],
        )
        .map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, url, title, kind, avatar, auto_add, save_as_audio, subfolder, interval_min, last_checked_at, known_urls, new_items, created_at FROM tracked_sources WHERE url = ?1",
            )
            .map_err(|e| e.to_string())?;
        stmt.query_row(params![input.url.trim()], Self::row_to_tracked)
            .map_err(|e| e.to_string())
    }

    pub fn update_tracked_source_options(
        &self,
        id: i64,
        auto_add: bool,
        save_as_audio: bool,
        subfolder: &str,
        interval_min: i32,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE tracked_sources SET auto_add = ?2, save_as_audio = ?3, subfolder = ?4, interval_min = ?5 WHERE id = ?1",
            params![id, auto_add as i32, save_as_audio as i32, subfolder.trim(), interval_min.max(15)],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_tracked_source_state(
        &self,
        id: i64,
        known_urls: &[String],
        new_items: &[MediaItem],
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        let known_json = serde_json::to_string(known_urls).unwrap_or_else(|_| "[]".into());
        let new_json = serde_json::to_string(new_items).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "UPDATE tracked_sources SET last_checked_at = ?2, known_urls = ?3, new_items = ?4 WHERE id = ?1",
            params![id, paths::now_ms(), known_json, new_json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_tracked_new_items(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE tracked_sources SET new_items = '[]' WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_tracked_source(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM tracked_sources WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
