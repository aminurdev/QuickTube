use crate::models::*;
use crate::paths;
use reqwest::Client;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
const YTDLP_WIN_RELEASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
const FFMPEG_WIN_RELEASE: &str = "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip";

#[inline]
fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

struct CachedExtract {
    fetched_at: i64,
    details: VideoDetails,
}

pub struct YtDlpEngine {
    http: Client,
    cache: Arc<Mutex<HashMap<String, CachedExtract>>>,
    update_lock: Arc<tokio::sync::Mutex<()>>,
}

impl YtDlpEngine {
    pub fn new(http: Client) -> Self {
        Self {
            http,
            cache: Arc::new(Mutex::new(HashMap::new())),
            update_lock: Arc::new(tokio::sync::Mutex::new(())),
        }
    }

    pub async fn ytdlp_version(&self) -> Option<String> {
        let bin = paths::resolve_ytdlp()?;
        let mut cmd = Command::new(bin);
        cmd.arg("--version");
        apply_no_window(&mut cmd);
        let out = cmd.output().await.ok()?;
        if out.status.success() {
            Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
        } else {
            None
        }
    }

    pub async fn ffmpeg_version(&self) -> Option<String> {
        let bin = paths::resolve_ffmpeg()?;
        let mut cmd = Command::new(bin);
        cmd.arg("-version");
        apply_no_window(&mut cmd);
        let out = cmd.output().await.ok()?;
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            let first = text.lines().next().unwrap_or("");
            let ver = first
                .split("version ")
                .nth(1)
                .and_then(|s| s.split_whitespace().next())
                .unwrap_or("installed");
            Some(ver.to_string())
        } else {
            None
        }
    }

    pub async fn update_ytdlp(&self) -> Result<String, String> {
        let _guard = self.update_lock.lock().await;
        let resp = self
            .http
            .get(YTDLP_WIN_RELEASE)
            .send()
            .await
            .map_err(|e| format!("Download failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("GitHub returned HTTP {}", resp.status().as_u16()));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading yt-dlp binary: {}", e))?;
        if bytes.len() < 5_000_000 {
            return Err("Downloaded yt-dlp binary looks incomplete".to_string());
        }
        let target = paths::ytdlp_own_path();
        if let Some(p) = target.parent() {
            let _ = std::fs::create_dir_all(p);
        }
        let tmp = target.with_extension("exe.new");
        std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&target);
        std::fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
        self.ytdlp_version()
            .await
            .ok_or_else(|| "Updated yt-dlp, but failed to verify version".to_string())
    }

    /// 1-click Windows FFmpeg installer: downloads official win64 static build and extracts ffmpeg.exe
    /// directly into `%APPDATA%\QuickTube\bin\ffmpeg.exe`.
    pub async fn install_ffmpeg(&self) -> Result<String, String> {
        let _guard = self.update_lock.lock().await;
        let resp = self
            .http
            .get(FFMPEG_WIN_RELEASE)
            .send()
            .await
            .map_err(|e| format!("Download failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("Server returned HTTP {}", resp.status().as_u16()));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading FFmpeg archive: {}", e))?;

        let target = paths::ffmpeg_own_path();
        tokio::task::spawn_blocking(move || -> Result<(), String> {
            let cursor = std::io::Cursor::new(bytes);
            let mut archive = zip::ZipArchive::new(cursor).map_err(|e| format!("Bad zip: {}", e))?;
            for i in 0..archive.len() {
                let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
                if file.name().ends_with("/ffmpeg.exe") || file.name() == "ffmpeg.exe" {
                    if let Some(p) = target.parent() {
                        let _ = std::fs::create_dir_all(p);
                    }
                    let tmp = target.with_extension("exe.new");
                    let mut out = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
                    std::io::copy(&mut file, &mut out).map_err(|e| e.to_string())?;
                    drop(out);
                    let _ = std::fs::remove_file(&target);
                    std::fs::rename(&tmp, &target).map_err(|e| e.to_string())?;
                    return Ok(());
                }
            }
            Err("ffmpeg.exe was not found in the archive".to_string())
        })
        .await
        .map_err(|e| e.to_string())??;

        self.ffmpeg_version()
            .await
            .ok_or_else(|| "FFmpeg installed, but failed to verify version".to_string())
    }

    pub async fn extract(
        &self,
        url: &str,
        force_refresh: bool,
    ) -> Result<VideoDetails, String> {
        let key = url.trim().to_string();
        if !force_refresh {
            let cache = self.cache.lock().unwrap();
            if let Some(entry) = cache.get(&key) {
                if paths::now_ms() - entry.fetched_at < 10 * 60 * 1000 {
                    return Ok(entry.details.clone());
                }
            }
        }

        let bin = match paths::resolve_ytdlp() {
            Some(b) => b,
            None => {
                self.update_ytdlp().await?;
                paths::resolve_ytdlp().ok_or_else(|| "yt-dlp.exe not available".to_string())?
            }
        };

        let mut cmd = Command::new(&bin);
        cmd.args([
            "--dump-single-json",
            "--no-playlist",
            "--no-warnings",
            "--no-check-certificates",
            "--socket-timeout",
            "20",
            &key,
        ]);
        apply_no_window(&mut cmd);
        let out = cmd
            .output()
            .await
            .map_err(|e| format!("Failed to run yt-dlp: {}", e))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            let clean = err
                .lines()
                .rev()
                .find(|l| !l.trim().is_empty())
                .unwrap_or("Couldn't extract media from this link");
            return Err(clean.trim().to_string());
        }

        let root: Value = serde_json::from_slice(&out.stdout)
            .map_err(|e| format!("Invalid JSON from yt-dlp: {}", e))?;
        let info = root
            .get("entries")
            .and_then(|e| e.as_array())
            .and_then(|a| a.first())
            .unwrap_or(&root);

        let details = parse_ytdlp_info(&key, info)?;

        {
            let mut cache = self.cache.lock().unwrap();
            if cache.len() > 64 {
                cache.clear();
            }
            cache.insert(
                key,
                CachedExtract {
                    fetched_at: paths::now_ms(),
                    details: details.clone(),
                },
            );
        }

        Ok(details)
    }

    pub async fn extract_playlist_items(&self, url: &str) -> Result<(String, Vec<MediaItem>), String> {
        let bin = match paths::resolve_ytdlp() {
            Some(b) => b,
            None => {
                self.update_ytdlp().await?;
                paths::resolve_ytdlp().ok_or_else(|| "yt-dlp not available".to_string())?
            }
        };
        let mut cmd = Command::new(&bin);
        cmd.args([
            "--flat-playlist",
            "--dump-single-json",
            "--no-warnings",
            "--no-check-certificates",
            url,
        ]);
        apply_no_window(&mut cmd);
        let out = cmd
            .output()
            .await
            .map_err(|e| format!("Failed to run yt-dlp: {}", e))?;

        if !out.status.success() {
            return Err("Couldn't read that playlist".to_string());
        }
        let root: Value = serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())?;
        let title = root["title"]
            .as_str()
            .unwrap_or("Imported Playlist")
            .to_string();
        let mut items = Vec::new();
        if let Some(entries) = root["entries"].as_array() {
            for e in entries {
                let entry_url = e["webpage_url"]
                    .as_str()
                    .or_else(|| e["url"].as_str())
                    .unwrap_or_default();
                if entry_url.is_empty() {
                    continue;
                }
                let full_url = if entry_url.starts_with("http") {
                    entry_url.to_string()
                } else {
                    format!("https://www.youtube.com/watch?v={}", entry_url)
                };
                let t = e["title"].as_str().unwrap_or("Untitled").to_string();
                let thumb = e["thumbnail"]
                    .as_str()
                    .map(|s| s.to_string())
                    .or_else(|| {
                        e["thumbnails"]
                            .as_array()
                            .and_then(|a| a.last())
                            .and_then(|x| x["url"].as_str())
                            .map(|s| s.to_string())
                    });
                items.push(MediaItem {
                    url: full_url,
                    title: t,
                    thumbnail: thumb,
                    uploader: e["uploader"]
                        .as_str()
                        .or_else(|| e["channel"].as_str())
                        .unwrap_or_default()
                        .to_string(),
                    duration_sec: e["duration"].as_f64().map(|d| d as i64).unwrap_or(-1),
                    kind: ItemKind::Video,
                    ..Default::default()
                });
            }
        }
        Ok((title, items))
    }
}

fn parse_ytdlp_info(page_url: &str, info: &Value) -> Result<VideoDetails, String> {
    let title = info["title"].as_str().unwrap_or("video").to_string();
    let thumbnail = info["thumbnail"].as_str().map(|s| s.to_string());
    let duration_sec = info["duration"].as_f64().map(|d| d as i64).unwrap_or(-1);
    let uploader = info["uploader"]
        .as_str()
        .or_else(|| info["channel"].as_str())
        .unwrap_or_default()
        .to_string();
    let uploader_url = info["channel_url"]
        .as_str()
        .or_else(|| info["uploader_url"].as_str())
        .map(|s| s.to_string());
    let description = info["description"].as_str().unwrap_or_default().to_string();
    let view_count = info["view_count"].as_i64().unwrap_or(-1);
    let like_count = info["like_count"].as_i64().unwrap_or(-1);
    let subscriber_count = info["channel_follower_count"].as_i64().unwrap_or(-1);
    let is_live = info["is_live"].as_bool().unwrap_or(false);
    let upload_date = info["upload_date"].as_str().map(|d| {
        if d.len() == 8 {
            format!("{}-{}-{}", &d[0..4], &d[4..6], &d[6..8])
        } else {
            d.to_string()
        }
    });

    let mut headers: HashMap<String, String> = HashMap::new();
    if let Some(h) = info["http_headers"].as_object() {
        for (k, v) in h {
            if let Some(vs) = v.as_str() {
                headers.insert(k.clone(), vs.to_string());
            }
        }
    }

    let mut audio_formats: Vec<DownloadOption> = Vec::new();
    let mut video_only: Vec<DownloadOption> = Vec::new();
    let mut muxed_videos: Vec<DownloadOption> = Vec::new();
    let mut hls_url: Option<String> = None;

    if let Some(fmts) = info["formats"].as_array() {
        for f in fmts {
            let Some(f_url) = f["url"].as_str() else {
                continue;
            };
            if f_url.is_empty() {
                continue;
            }
            let ext = f["ext"].as_str().unwrap_or("mp4").to_lowercase();
            if ext == "mhtml" || ext == "vtt" || ext == "srt" {
                continue;
            }
            let vcodec = f["vcodec"].as_str().unwrap_or("none");
            let acodec = f["acodec"].as_str().unwrap_or("none");
            let protocol_str = f["protocol"].as_str().unwrap_or("https");
            let is_hls = protocol_str.contains("m3u8") || f_url.contains(".m3u8");
            if is_hls && hls_url.is_none() {
                hls_url = Some(f_url.to_string());
            }
            let protocol = if is_hls {
                StreamProtocol::Hls
            } else {
                StreamProtocol::Http
            };
            let height = f["height"].as_i64().unwrap_or(0) as i32;
            let fps = f["fps"].as_f64().unwrap_or(0.0) as i32;
            let abr = f["abr"]
                .as_f64()
                .or_else(|| f["tbr"].as_f64())
                .unwrap_or(0.0) as i32;
            let size = f["filesize"]
                .as_i64()
                .or_else(|| f["filesize_approx"].as_i64())
                .unwrap_or(-1);
            let fid = f["format_id"].as_str().unwrap_or("fmt").to_string();

            if vcodec == "none" && acodec != "none" && !is_hls {
                let clean_ext = if ext == "m4a" || acodec.starts_with("mp4a") {
                    "m4a"
                } else if ext == "mp3" {
                    "mp3"
                } else {
                    "webm"
                };
                let mime = match clean_ext {
                    "m4a" => "audio/mp4",
                    "mp3" => "audio/mpeg",
                    _ => "audio/webm",
                };
                let kbps_lbl = if abr > 0 {
                    format!(" ({}K)", abr)
                } else {
                    String::new()
                };
                audio_formats.push(DownloadOption {
                    id: format!("a-{}", fid),
                    kind: FormatKind::Audio,
                    title: format!("{}{}", clean_ext.to_uppercase(), kbps_lbl),
                    info: format!("{} audio", clean_ext.to_uppercase()),
                    ext: clean_ext.to_string(),
                    mime_type: mime.to_string(),
                    url: f_url.to_string(),
                    audio_url: None,
                    size_bytes: size,
                    audio_size_bytes: -1,
                    bitrate: abr,
                    height: 0,
                    label: None,
                    protocol: StreamProtocol::Http,
                    extract_audio: false,
                    thumbnail: None,
                    images: vec![],
                });
            } else if vcodec != "none" {
                let has_audio = acodec != "none";
                let clean_ext = if ext == "webm" { "webm" } else { "mp4" };
                let mime = if clean_ext == "webm" {
                    "video/webm"
                } else {
                    "video/mp4"
                };
                let fps_txt = if fps > 35 { format!("{}fps ", fps) } else { String::new() };
                let title_str = if height > 0 {
                    format!("{}p{} ({})", height, if fps > 35 { format!("{}", fps) } else { String::new() }, clean_ext.to_uppercase())
                } else {
                    format!("Video ({})", clean_ext.to_uppercase())
                };
                let opt = DownloadOption {
                    id: format!("v-{}", fid),
                    kind: FormatKind::Video,
                    title: title_str,
                    info: format!("{}{}", fps_txt, clean_ext.to_uppercase()),
                    ext: clean_ext.to_string(),
                    mime_type: mime.to_string(),
                    url: f_url.to_string(),
                    audio_url: None,
                    size_bytes: size,
                    audio_size_bytes: -1,
                    bitrate: abr,
                    height,
                    label: if height >= 720 { Some("HD".to_string()) } else { None },
                    protocol,
                    extract_audio: false,
                    thumbnail: None,
                    images: vec![],
                };
                if has_audio {
                    muxed_videos.push(opt);
                } else {
                    video_only.push(opt);
                }
            }
        }
    } else if let Some(direct) = info["url"].as_str() {
        let ext = info["ext"].as_str().unwrap_or("mp4").to_lowercase();
        let is_audio = ext == "mp3" || ext == "m4a" || ext == "ogg" || ext == "opus";
        let opt = DownloadOption {
            id: "direct".to_string(),
            kind: if is_audio { FormatKind::Audio } else { FormatKind::Video },
            title: format!("Best ({})", ext.to_uppercase()),
            info: ext.to_uppercase(),
            ext: ext.clone(),
            mime_type: if is_audio { "audio/mpeg".to_string() } else { "video/mp4".to_string() },
            url: direct.to_string(),
            audio_url: None,
            size_bytes: info["filesize"].as_i64().unwrap_or(-1),
            audio_size_bytes: -1,
            bitrate: 0,
            height: info["height"].as_i64().unwrap_or(720) as i32,
            label: Some("HD".to_string()),
            protocol: if direct.contains(".m3u8") { StreamProtocol::Hls } else { StreamProtocol::Http },
            extract_audio: false,
            thumbnail: None,
            images: vec![],
        };
        if is_audio {
            audio_formats.push(opt);
        } else {
            muxed_videos.push(opt);
        }
    }

    // Pick best M4A audio and best WebM audio for merging with video-only streams
    audio_formats.sort_by(|a, b| b.bitrate.cmp(&a.bitrate));
    let best_m4a = audio_formats.iter().find(|a| a.ext == "m4a").cloned();
    let best_webm_audio = audio_formats.iter().find(|a| a.ext == "webm").cloned();
    let best_any_audio = best_m4a.clone().or_else(|| audio_formats.first().cloned());

    // Pair video-only streams with best matching audio
    let mut all_videos: Vec<DownloadOption> = muxed_videos.clone();
    for mut v in video_only {
        let audio = if v.ext == "webm" {
            best_webm_audio.as_ref().or(best_any_audio.as_ref())
        } else {
            best_m4a.as_ref().or(best_any_audio.as_ref())
        };
        if let Some(a) = audio {
            v.audio_url = Some(a.url.clone());
            v.audio_size_bytes = a.size_bytes;
        }
        all_videos.push(v);
    }

    // Deduplicate videos per height: prefer mp4 + http over hls, and muxed if same height
    let mut by_height: HashMap<i32, DownloadOption> = HashMap::new();
    for v in all_videos {
        let h = v.height;
        let replace = match by_height.get(&h) {
            None => true,
            Some(cur) => {
                let score = |o: &DownloadOption| -> i32 {
                    let mut s = 0;
                    if o.protocol == StreamProtocol::Http { s += 100; }
                    if o.ext == "mp4" { s += 50; }
                    if o.audio_url.is_none() { s += 20; }
                    s += o.bitrate.min(10);
                    s
                };
                score(&v) > score(cur)
            }
        };
        if replace {
            by_height.insert(h, v);
        }
    }

    let mut videos: Vec<DownloadOption> = by_height.into_values().collect();
    videos.sort_by(|a, b| a.height.cmp(&b.height));

    // Keep top 2 native audio formats (best M4A and best WebM/Opus), or extract audio from best video if site has no audio-only stream
    let mut final_audio: Vec<DownloadOption> = Vec::new();
    if let Some(m) = best_m4a {
        final_audio.push(m);
    }
    if let Some(w) = best_webm_audio {
        final_audio.push(w);
    }
    if final_audio.is_empty() {
        if let Some(a) = audio_formats.first() {
            final_audio.push(a.clone());
        } else if let Some(v) = videos.last() {
            final_audio.push(DownloadOption {
                id: format!("ext-audio-{}", v.id),
                kind: FormatKind::Audio,
                title: "Audio (M4A)".to_string(),
                info: "Audio extracted from video".to_string(),
                ext: "m4a".to_string(),
                mime_type: "audio/mp4".to_string(),
                url: v.url.clone(),
                audio_url: None,
                size_bytes: v.size_bytes,
                audio_size_bytes: -1,
                bitrate: 128,
                height: 0,
                label: None,
                protocol: v.protocol.clone(),
                extract_audio: true,
                thumbnail: None,
                images: vec![],
            });
        }
    }

    let mut options: Vec<DownloadOption> = Vec::new();
    options.extend(with_mp3_formats(final_audio, duration_sec));
    options.extend(videos.clone());

    // Best playback URLs for built-in HTML5 player
    let best_muxed = muxed_videos
        .iter()
        .filter(|v| v.protocol == StreamProtocol::Http && v.ext == "mp4")
        .max_by_key(|v| v.height)
        .or_else(|| muxed_videos.first());
    let playback_url = best_muxed
        .map(|v| v.url.clone())
        .or_else(|| videos.iter().rfind(|v| v.height <= 1080).map(|v| v.url.clone()))
        .or_else(|| hls_url.clone());
    let playback_mime = best_muxed.map(|v| v.mime_type.clone());
    let audio_playback_url = best_any_audio.map(|a| a.url);

    // Subtitles
    let mut subtitles = Vec::new();
    for (field, auto_gen) in [("subtitles", false), ("automatic_captions", true)] {
        if let Some(subs) = info[field].as_object() {
            for (lang, tracks) in subs {
                if let Some(arr) = tracks.as_array() {
                    if let Some(vtt) = arr.iter().find(|t| t["ext"].as_str() == Some("vtt")) {
                        if let Some(u) = vtt["url"].as_str() {
                            let label = vtt["name"]
                                .as_str()
                                .map(|s| {
                                    if auto_gen {
                                        format!("{} (auto)", s)
                                    } else {
                                        s.to_string()
                                    }
                                })
                                .unwrap_or_else(|| lang.clone());
                            subtitles.push(SubtitleTrack {
                                language: lang.clone(),
                                label,
                                url: u.to_string(),
                                mime_type: "text/vtt".to_string(),
                                auto_generated: auto_gen,
                            });
                        }
                    }
                }
            }
        }
    }

    // Chapters
    let mut chapters = Vec::new();
    if let Some(chaps) = info["chapters"].as_array() {
        for c in chaps {
            if let (Some(ctitle), Some(st)) = (c["title"].as_str(), c["start_time"].as_f64()) {
                chapters.push(Chapter {
                    title: ctitle.to_string(),
                    start_ms: (st * 1000.0) as i64,
                });
            }
        }
    }

    let cuttable = paths::is_youtube_url(page_url) && duration_sec > 0;

    Ok(VideoDetails {
        item: MediaItem {
            url: page_url.to_string(),
            title,
            thumbnail,
            uploader,
            uploader_url,
            uploader_avatar: None,
            duration_sec,
            view_count,
            upload_date: upload_date.clone(),
            is_live,
            is_short: page_url.contains("/shorts/"),
            kind: ItemKind::Video,
            subscriber_count,
            ..Default::default()
        },
        description,
        like_count,
        subscriber_count,
        upload_date,
        playback_url,
        playback_mime,
        hls_url,
        audio_playback_url,
        options,
        related: vec![],
        subtitles,
        chapters,
        headers,
        items_mode: false,
        cuttable,
    })
}

/// Mirrors `AudioFormats.kt`: expands audio options with MP3 192K, MP3 320K, MP3 128K, AAC, Opus, FLAC, WAV.
fn with_mp3_formats(mut audio: Vec<DownloadOption>, duration_sec: i64) -> Vec<DownloadOption> {
    if audio.is_empty() || audio.iter().any(|a| a.ext == "mp3") {
        return audio;
    }
    let best = audio
        .iter()
        .max_by_key(|a| ((a.ext == "m4a") as i32, a.bitrate))
        .cloned()
        .unwrap();

    let est = |kbps: i32, ext: &str, fallback: i64| -> i64 {
        if duration_sec > 0 {
            if kbps > 0 {
                (duration_sec as f64 * kbps as f64 * 1000.0 / 8.0) as i64
            } else if kbps == 0 {
                let factor = if ext == "flac" { 0.6 } else { 1.0 };
                (duration_sec as f64 * 1411.0 * 1000.0 / 8.0 * factor) as i64
            } else {
                fallback
            }
        } else {
            fallback
        }
    };

    let make = |src: &DownloadOption, id: &str, ext: &str, mime: &str, title: &str, info: &str, kbps: i32| {
        let mut o = src.clone();
        o.id = id.to_string();
        o.ext = ext.to_string();
        o.mime_type = mime.to_string();
        o.title = title.to_string();
        o.info = info.to_string();
        o.bitrate = if kbps > 0 { kbps } else if kbps == 0 { 0 } else { src.bitrate };
        o.size_bytes = est(kbps, ext, src.size_bytes);
        o.extract_audio = true;
        o
    };

    let mp3_192 = make(
        &best,
        &format!("mp3-192-{}", best.id),
        "mp3",
        "audio/mpeg",
        "MP3 (192K)",
        "Plays everywhere: cars, speakers, any device",
        192,
    );

    let mut extra = vec![
        make(&best, &format!("mp3-320-{}", best.id), "mp3", "audio/mpeg", "MP3 (320K)", "Best MP3 quality", 320),
        make(&best, &format!("mp3-256-{}", best.id), "mp3", "audio/mpeg", "MP3 (256K)", "High MP3 quality", 256),
        make(&best, &format!("mp3-128-{}", best.id), "mp3", "audio/mpeg", "MP3 (128K)", "Smallest MP3", 128),
    ];
    if let Some(m4a) = audio.iter().find(|a| a.ext == "m4a") {
        extra.push(make(m4a, &format!("aac-{}", m4a.id), "aac", "audio/aac", "AAC (.aac)", "Same sound as M4A, plain .aac file", -1));
    }
    if let Some(webm) = audio.iter().find(|a| a.ext == "webm") {
        extra.push(make(webm, &format!("opus-{}", webm.id), "opus", "audio/ogg", "Opus (.opus)", "Small and clear, .opus file", -1));
    }
    extra.push(make(&best, &format!("flac-{}", best.id), "flac", "audio/flac", "FLAC (lossless)", "Studio-quality, bigger file", 0));
    extra.push(make(&best, &format!("wav-{}", best.id), "wav", "audio/wav", "WAV (uncompressed)", "For editing apps, largest file", 0));

    audio.insert(1.min(audio.len()), mp3_192);
    audio.extend(extra);
    audio
}
