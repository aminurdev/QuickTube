use crate::models::*;
use crate::paths;
use futures_util::future::join_all;
use once_cell::sync::Lazy;
use regex::Regex;
use reqwest::Client;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const YT_API_BASE: &str = "https://www.youtube.com/youtubei/v1";
const YT_CLIENT_VERSION: &str = "2.20250115.01.00";
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub struct InnertubeClient {
    http: Client,
}

impl InnertubeClient {
    pub fn new(http: Client) -> Self {
        Self { http }
    }

    fn web_context(gl: &str) -> Value {
        let country = if gl.trim().is_empty() { "US" } else { gl.trim() };
        json!({
            "client": {
                "hl": "en",
                "gl": country,
                "clientName": "WEB",
                "clientVersion": YT_CLIENT_VERSION,
                "osName": "Windows",
                "osVersion": "10.0",
                "platform": "DESKTOP"
            }
        })
    }

    async fn post(&self, endpoint: &str, mut body: Value, gl: &str) -> Result<Value, String> {
        if let Some(obj) = body.as_object_mut() {
            obj.insert("context".to_string(), Self::web_context(gl));
        }
        let url = format!("{}/{}?prettyPrint=false", YT_API_BASE, endpoint);
        let resp = self
            .http
            .post(&url)
            .header("User-Agent", USER_AGENT)
            .header("Origin", "https://www.youtube.com")
            .header("Referer", "https://www.youtube.com/")
            .header("X-YouTube-Client-Name", "1")
            .header("X-YouTube-Client-Version", YT_CLIENT_VERSION)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Network error: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("YouTube returned HTTP {}", resp.status().as_u16()));
        }
        resp.json::<Value>()
            .await
            .map_err(|e| format!("Invalid YouTube response: {}", e))
    }

    pub async fn suggestions(&self, query: &str) -> Result<Vec<String>, String> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(vec![]);
        }
        let resp = self
            .http
            .get("https://suggestqueries.google.com/complete/search")
            .query(&[("client", "firefox"), ("ds", "yt"), ("q", q)])
            .header("User-Agent", USER_AGENT)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let val: Value = resp.json().await.map_err(|e| e.to_string())?;
        let list = val
            .get(1)
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .take(10)
                    .collect()
            })
            .unwrap_or_default();
        Ok(list)
    }

    pub async fn search(
        &self,
        query: &str,
        filter: &str,
        continuation: Option<&str>,
        gl: &str,
    ) -> Result<PageResult<MediaItem>, String> {
        let mut body = if let Some(cont) = continuation {
            json!({ "continuation": cont })
        } else {
            let effective_query = if filter == "SHORTS" {
                format!("{} #shorts", query.trim())
            } else {
                query.trim().to_string()
            };
            let mut b = json!({ "query": effective_query });
            let params_str = match filter {
                "VIDEOS" | "MUSIC" => Some("EgIQAQ%3D%3D"),
                "CHANNELS" | "MUSIC_ARTISTS" => Some("EgIQAg%3D%3D"),
                "PLAYLISTS" => Some("EgIQAw%3D%3D"),
                _ => None,
            };
            if let Some(p) = params_str {
                b["params"] = json!(p);
            }
            b
        };
        if filter == "SHORTS" && continuation.is_none() {
            body["params"] = json!("EgIQAQ%3D%3D");
        }

        let root = self.post("search", body, gl).await?;
        let mut items = Vec::new();
        let mut next_page = None;
        collect_media_items(&root, &mut items, &mut next_page);

        // Deduplicate preserving order
        let mut seen = HashSet::new();
        items.retain(|i| !i.url.is_empty() && seen.insert(i.url.clone()));

        if filter == "SHORTS" {
            let shorts: Vec<MediaItem> = items
                .iter()
                .filter(|i| i.is_short || (i.duration_sec > 0 && i.duration_sec <= 65))
                .cloned()
                .collect();
            if !shorts.is_empty() {
                items = shorts;
            }
        }

        Ok(PageResult { items, next_page })
    }

    pub async fn trending(&self, gl: &str) -> Result<PageResult<MediaItem>, String> {
        let root = self
            .post("browse", json!({ "browseId": "FEtrending" }), gl)
            .await;
        if let Ok(val) = root {
            let mut items = Vec::new();
            let mut next_page = None;
            collect_media_items(&val, &mut items, &mut next_page);
            let mut seen = HashSet::new();
            items.retain(|i| i.kind == ItemKind::Video && !i.is_short && seen.insert(i.url.clone()));
            if !items.is_empty() {
                return Ok(PageResult { items, next_page });
            }
        }
        // Fallback if trending browse returns empty in a region
        self.search("trending videos today", "VIDEOS", None, gl).await
    }

    pub async fn feed(
        &self,
        category: &str,
        history: &[PlayHistoryEntry],
        subscriptions: &[Subscription],
        continuation: Option<&str>,
        gl: &str,
    ) -> Result<PageResult<MediaItem>, String> {
        if let Some(cont) = continuation {
            return self.search("", "VIDEOS", Some(cont), gl).await;
        }
        if category == "SUBSCRIPTIONS" {
            let items = self.subscriptions_feed(subscriptions, gl).await?;
            return Ok(PageResult {
                items,
                next_page: None,
            });
        }
        let topic_query = match category {
            "MUSIC" => Some("new music video"),
            "GAMING" => Some("gaming"),
            "NEWS" => Some("news today"),
            "SPORTS" => Some("sports highlights"),
            "LEARNING" => Some("explained documentary"),
            "COMEDY" => Some("comedy"),
            "TECH" => Some("tech review"),
            "MOVIES" => Some("movie trailer"),
            "FOOD" => Some("recipe cooking"),
            "TRAVEL" => Some("travel vlog"),
            "CARS" => Some("cars review"),
            _ => None,
        };
        if let Some(q) = topic_query {
            let mut page = self.search(q, "VIDEOS", None, gl).await?;
            page.items.retain(|i| i.kind == ItemKind::Video && !i.is_short);
            return Ok(page);
        }

        // FOR_YOU personalized feed
        let yt_history: Vec<&PlayHistoryEntry> = history
            .iter()
            .filter(|h| {
                let u = h.key.trim_start_matches("web:").trim_start_matches("music:");
                paths::youtube_video_id(u).is_some()
            })
            .collect();

        if yt_history.is_empty() && subscriptions.is_empty() {
            return self.trending(gl).await;
        }

        let watched_ids: HashSet<String> = yt_history
            .iter()
            .filter(|h| h.duration_ms > 0 && (h.position_ms as f64 / h.duration_ms as f64) > 0.9)
            .filter_map(|h| {
                let u = h.key.trim_start_matches("web:").trim_start_matches("music:");
                paths::youtube_video_id(u)
            })
            .collect();

        let seed_urls: Vec<String> = yt_history
            .iter()
            .take(4)
            .map(|h| h.key.trim_start_matches("web:").trim_start_matches("music:").to_string())
            .collect();

        let titles: Vec<String> = yt_history.iter().map(|h| h.title.clone()).collect();
        let topic_words = extract_topics(&titles, 2);

        let related_futs = seed_urls.iter().map(|u| self.video_next(u, gl));
        let topic_futs = topic_words
            .iter()
            .map(|w| self.search(w, "VIDEOS", None, gl));
        let sub_futs = subscriptions
            .iter()
            .take(3)
            .map(|s| self.channel_videos(&s.url, "VIDEOS", None, gl));

        let (related_res, topic_res, sub_res) =
            tokio::join!(join_all(related_futs), join_all(topic_futs), join_all(sub_futs));

        let mut lists: Vec<Vec<MediaItem>> = Vec::new();
        for r in related_res.into_iter().flatten() {
            lists.push(r.related);
        }
        for p in sub_res.into_iter().flatten() {
            lists.push(p.items.into_iter().take(8).collect());
        }
        for p in topic_res.into_iter().flatten() {
            lists.push(p.items);
        }

        let mixed = round_robin_mix(lists, &watched_ids);
        if mixed.is_empty() {
            return self.trending(gl).await;
        }
        Ok(PageResult {
            items: mixed,
            next_page: None,
        })
    }

    pub async fn subscriptions_feed(
        &self,
        subscriptions: &[Subscription],
        gl: &str,
    ) -> Result<Vec<MediaItem>, String> {
        if subscriptions.is_empty() {
            return Ok(vec![]);
        }
        let futs = subscriptions
            .iter()
            .take(15)
            .map(|s| self.channel_videos(&s.url, "VIDEOS", None, gl));
        let results = join_all(futs).await;
        let mut all = Vec::new();
        let mut seen = HashSet::new();
        for page in results.into_iter().flatten() {
            for item in page.items.into_iter().take(8) {
                if item.kind == ItemKind::Video && seen.insert(item.url.clone()) {
                    all.push(item);
                }
            }
        }
        Ok(all)
    }

    pub async fn music_mood(&self, mood_index: usize, gl: &str) -> Result<Vec<MusicShelf>, String> {
        let defs: Vec<(&str, &str, &str)> = match mood_index {
            0 => vec![
                ("Speed dial", "top hits official audio", "SPEED_DIAL"),
                ("Quick picks", "trending songs", "QUICK_PICKS"),
                ("Rediscover", "best songs of all time", "SONGS"),
                ("Featured playlists", "top hits music playlist", "PLAYLISTS"),
                ("New releases", "new songs official", "SONGS"),
                ("Chill & lofi", "lofi chill beats", "SONGS"),
            ],
            1 => vec![
                ("Quick picks", "relaxing songs", "QUICK_PICKS"),
                ("Calm playlists", "relaxing music playlist", "PLAYLISTS"),
                ("Acoustic", "acoustic songs", "SONGS"),
            ],
            2 => vec![
                ("Quick picks", "energetic songs", "QUICK_PICKS"),
                ("Upbeat playlists", "upbeat playlist", "PLAYLISTS"),
                ("Dance hits", "dance hits", "SONGS"),
            ],
            3 => vec![
                ("Quick picks", "workout songs", "QUICK_PICKS"),
                ("Gym playlists", "workout music playlist", "PLAYLISTS"),
                ("Running", "running songs", "SONGS"),
            ],
            4 => vec![
                ("Quick picks", "romantic songs", "QUICK_PICKS"),
                ("Love playlists", "romantic songs playlist", "PLAYLISTS"),
                ("Love ballads", "love ballads", "SONGS"),
            ],
            5 => vec![
                ("Quick picks", "sad songs", "QUICK_PICKS"),
                ("Heartbreak playlists", "sad songs playlist", "PLAYLISTS"),
                ("Slow & emotional", "emotional songs", "SONGS"),
            ],
            6 => vec![
                ("Quick picks", "party songs", "QUICK_PICKS"),
                ("Party playlists", "party playlist", "PLAYLISTS"),
                ("Club hits", "club hits", "SONGS"),
            ],
            7 => vec![
                ("Quick picks", "focus music", "QUICK_PICKS"),
                ("Study playlists", "study music playlist", "PLAYLISTS"),
                ("Instrumental", "instrumental music", "SONGS"),
            ],
            8 => vec![
                ("Quick picks", "bollywood hits", "QUICK_PICKS"),
                ("Bollywood playlists", "bollywood playlist", "PLAYLISTS"),
                ("Arijit Singh", "arijit singh songs", "SONGS"),
            ],
            _ => vec![
                ("Quick picks", "bangla songs", "QUICK_PICKS"),
                ("Bangla playlists", "bangla song playlist", "PLAYLISTS"),
                ("Bangla band", "bangla band songs", "SONGS"),
            ],
        };

        let futs = defs.iter().map(|(title, q, style)| {
            let filter = if *style == "PLAYLISTS" {
                "PLAYLISTS"
            } else {
                "MUSIC"
            };
            let title = title.to_string();
            let style = style.to_string();
            let q = q.to_string();
            let gl = gl.to_string();
            async move {
                let page = self.search(&q, filter, None, &gl).await.ok()?;
                let limit = if style == "QUICK_PICKS" || style == "SPEED_DIAL" {
                    16
                } else {
                    12
                };
                let items: Vec<MediaItem> = page
                    .items
                    .into_iter()
                    .filter(|i| {
                        if style == "PLAYLISTS" {
                            i.kind == ItemKind::Playlist
                        } else {
                            i.kind == ItemKind::Video && !i.is_live && (i.duration_sec <= 600)
                        }
                    })
                    .map(|mut i| {
                        i.thumbnail = music_art(i.thumbnail.as_deref(), &i.url);
                        i
                    })
                    .take(limit)
                    .collect();
                if items.is_empty() {
                    None
                } else {
                    Some(MusicShelf {
                        title,
                        style,
                        items,
                    })
                }
            }
        });

        let mut shelves: Vec<MusicShelf> = join_all(futs).await.into_iter().flatten().collect();

        // For "For you" mood, derive "Artists for you" shelf like MusicHome.kt
        if mood_index == 0 && !shelves.is_empty() {
            let mut artist_names: Vec<String> = Vec::new();
            let mut seen_lower = HashSet::new();
            static COMP_RE: Lazy<Regex> = Lazy::new(|| {
                Regex::new(r"(?i)\b(top|hits?|songs?|playlists?|music|mix|lofi|official|records?|vevo)\b|\d{4}").unwrap()
            });
            for shelf in &shelves {
                if shelf.style == "PLAYLISTS" {
                    continue;
                }
                for item in &shelf.items {
                    let clean = item
                        .uploader
                        .trim_end_matches(" - Topic")
                        .split(',')
                        .next()
                        .unwrap_or("")
                        .split(" & ")
                        .next()
                        .unwrap_or("")
                        .split(" x ")
                        .next()
                        .unwrap_or("")
                        .trim();
                    if clean.len() >= 2
                        && clean.len() <= 36
                        && !COMP_RE.is_match(clean)
                        && seen_lower.insert(clean.to_lowercase())
                    {
                        artist_names.push(clean.to_string());
                        if artist_names.len() >= 8 {
                            break;
                        }
                    }
                }
            }
            let afuts = artist_names.iter().map(|name| {
                let n = name.clone();
                let gl = gl.to_string();
                async move {
                    let page = self.search(&n, "CHANNELS", None, &gl).await.ok()?;
                    page.items
                        .into_iter()
                        .find(|i| i.kind == ItemKind::Channel)
                }
            });
            let artists: Vec<MediaItem> = join_all(afuts).await.into_iter().flatten().collect();
            if artists.len() >= 3 {
                let idx = shelves.len().min(2);
                shelves.insert(
                    idx,
                    MusicShelf {
                        title: "Artists for you".to_string(),
                        style: "ARTISTS".to_string(),
                        items: artists,
                    },
                );
            }
        }

        if shelves.is_empty() {
            return Err("Couldn't load music. Check your connection.".to_string());
        }
        Ok(shelves)
    }

    /// Fast video metadata + related videos + chapters via `youtubei/v1/next`
    pub async fn video_next(&self, url: &str, gl: &str) -> Result<VideoNextData, String> {
        let vid = paths::youtube_video_id(url).ok_or_else(|| "Not a YouTube video URL".to_string())?;
        let root = self
            .post("next", json!({ "videoId": vid }), gl)
            .await?;

        let mut title = String::new();
        let mut description = String::new();
        let mut uploader = String::new();
        let mut uploader_url = None;
        let mut uploader_avatar = None;
        let mut view_count = -1i64;
        let mut like_count = -1i64;
        let mut subscriber_count = -1i64;
        let mut upload_date = None;
        let mut related = Vec::new();
        let mut chapters = Vec::new();

        if let Some(results) = root
            .pointer("/contents/twoColumnWatchNextResults/results/results/contents")
            .and_then(|v| v.as_array())
        {
            for item in results {
                if let Some(p) = item.get("videoPrimaryInfoRenderer") {
                    if let Some(t) = extract_text(&p["title"]) {
                        title = t;
                    }
                    if let Some(v) = extract_text(&p["viewCount"]["videoViewCountRenderer"]["viewCount"])
                        .or_else(|| extract_text(&p["viewCount"]["videoViewCountRenderer"]["shortViewCount"]))
                    {
                        view_count = parse_count(&v);
                    }
                    if let Some(d) = extract_text(&p["dateText"]) {
                        upload_date = Some(d);
                    }
                    // Try to find like count
                    if let Some(btns) = p
                        .pointer("/videoActions/menuRenderer/topLevelButtons")
                        .and_then(|v| v.as_array())
                    {
                        for btn in btns {
                            if let Some(lbl) = btn.pointer("/segmentedLikeDislikeButtonViewModel/likeButtonViewModel/likeButtonViewModel/toggleButtonViewModel/toggleButtonViewModel/defaultButtonViewModel/buttonViewModel/title").and_then(|v| v.as_str()) {
                                let c = parse_count(lbl);
                                if c >= 0 {
                                    like_count = c;
                                }
                            }
                        }
                    }
                }
                if let Some(s) = item.get("videoSecondaryInfoRenderer") {
                    if let Some(owner) = s.pointer("/owner/videoOwnerRenderer") {
                        if let Some(name) = extract_text(&owner["title"]) {
                            uploader = name;
                        }
                        if let Some(nav) = owner
                            .pointer("/navigationEndpoint/browseEndpoint/browseId")
                            .and_then(|v| v.as_str())
                        {
                            uploader_url = Some(format!("https://www.youtube.com/channel/{}", nav));
                        }
                        uploader_avatar = best_thumbnail(&owner["thumbnail"]);
                        if let Some(sub) = extract_text(&owner["subscriberCountText"]) {
                            subscriber_count = parse_count(&sub);
                        }
                    }
                    if let Some(desc) = s
                        .pointer("/attributedDescription/content")
                        .and_then(|v| v.as_str())
                    {
                        description = desc.to_string();
                    } else if let Some(desc) = extract_text(&s["description"]) {
                        description = desc;
                    }
                }
            }
        }

        // Chapters from engagementPanels or description timestamps
        if let Some(panels) = root.pointer("/engagementPanels").and_then(|v| v.as_array()) {
            for p in panels {
                if let Some(list) = p
                    .pointer("/engagementPanelSectionListRenderer/content/macroMarkersListRenderer/contents")
                    .and_then(|v| v.as_array())
                {
                    for c in list {
                        if let Some(m) = c.get("macroMarkersListItemRenderer") {
                            let ctitle = extract_text(&m["title"]).unwrap_or_default();
                            let start_ms = m
                                .pointer("/onTap/watchEndpoint/startTimeSeconds")
                                .and_then(|v| v.as_i64())
                                .map(|s| s * 1000)
                                .unwrap_or(-1);
                            if !ctitle.is_empty() && start_ms >= 0 {
                                chapters.push(Chapter {
                                    title: ctitle,
                                    start_ms,
                                });
                            }
                        }
                    }
                }
            }
        }
        if chapters.is_empty() && !description.is_empty() {
            chapters = parse_chapters_from_description(&description);
        }

        // Related videos ("Up next")
        if let Some(sec) = root.pointer("/contents/twoColumnWatchNextResults/secondaryResults/secondaryResults/results") {
            let mut dummy_next = None;
            collect_media_items(sec, &mut related, &mut dummy_next);
        }
        let mut seen = HashSet::new();
        related.retain(|i| i.kind == ItemKind::Video && !i.url.contains(&vid) && seen.insert(i.url.clone()));

        Ok(VideoNextData {
            video_id: vid,
            title,
            description,
            uploader,
            uploader_url,
            uploader_avatar,
            view_count,
            like_count,
            subscriber_count,
            upload_date,
            related,
            chapters,
        })
    }

    pub async fn channel_details(&self, url: &str, gl: &str) -> Result<ChannelDetails, String> {
        let browse_id = self.resolve_channel_id(url, gl).await?;
        let root = self
            .post(
                "browse",
                json!({ "browseId": browse_id, "params": "EgZ2aWRlb3PyBgQKAjoA" }),
                gl,
            )
            .await?;

        let (mut name, mut avatar, mut banner, mut sub_count, mut desc) =
            (String::new(), None, None, -1i64, None);

        if let Some(meta) = root.pointer("/metadata/channelMetadataRenderer") {
            name = meta["title"].as_str().unwrap_or_default().to_string();
            desc = meta["description"].as_str().map(|s| s.to_string());
            avatar = best_thumbnail(&meta["avatar"]);
        }
        if let Some(hdr) = root.pointer("/header/pageHeaderRenderer") {
            if name.is_empty() {
                name = hdr["pageTitle"].as_str().unwrap_or_default().to_string();
            }
            if let Some(b) = best_thumbnail(&hdr["content"]["pageHeaderViewModel"]["banner"]["imageBannerViewModel"]["image"]) {
                banner = Some(b);
            }
            if avatar.is_none() {
                avatar = best_thumbnail(&hdr["content"]["pageHeaderViewModel"]["image"]["decoratedAvatarViewModel"]["avatar"]["avatarViewModel"]["image"]);
            }
            // subscriber count in metadata rows
            if let Some(rows) = hdr
                .pointer("/content/pageHeaderViewModel/metadata/contentMetadataViewModel/metadataRows")
                .and_then(|v| v.as_array())
            {
                for r in rows {
                    if let Some(parts) = r["metadataParts"].as_array() {
                        for p in parts {
                            if let Some(txt) = p.pointer("/text/content").and_then(|v| v.as_str()) {
                                if txt.to_lowercase().contains("subscriber") {
                                    sub_count = parse_count(txt);
                                }
                            }
                        }
                    }
                }
            }
        } else if let Some(hdr) = root.pointer("/header/c4TabbedHeaderRenderer") {
            if name.is_empty() {
                name = hdr["title"].as_str().unwrap_or_default().to_string();
            }
            banner = best_thumbnail(&hdr["banner"]);
            if avatar.is_none() {
                avatar = best_thumbnail(&hdr["avatar"]);
            }
            if let Some(s) = extract_text(&hdr["subscriberCountText"]) {
                sub_count = parse_count(&s);
            }
        }

        let mut items = Vec::new();
        let mut next_page = None;
        collect_media_items(&root, &mut items, &mut next_page);
        let mut seen = HashSet::new();
        items.retain(|i| seen.insert(i.url.clone()));
        for it in &mut items {
            if it.uploader.is_empty() {
                it.uploader = name.clone();
            }
            if it.uploader_url.is_none() {
                it.uploader_url = Some(format!("https://www.youtube.com/channel/{}", browse_id));
            }
        }

        Ok(ChannelDetails {
            item: MediaItem {
                url: format!("https://www.youtube.com/channel/{}", browse_id),
                title: if name.is_empty() { "Channel".to_string() } else { name },
                thumbnail: avatar,
                kind: ItemKind::Channel,
                subscriber_count: sub_count,
                ..Default::default()
            },
            banner,
            description: desc,
            videos: PageResult { items, next_page },
            tabs: vec![
                "VIDEOS".to_string(),
                "SHORTS".to_string(),
                "LIVE".to_string(),
                "PLAYLISTS".to_string(),
            ],
        })
    }

    pub async fn channel_videos(
        &self,
        url: &str,
        tab: &str,
        continuation: Option<&str>,
        gl: &str,
    ) -> Result<PageResult<MediaItem>, String> {
        let body = if let Some(cont) = continuation {
            json!({ "continuation": cont })
        } else {
            let browse_id = self.resolve_channel_id(url, gl).await?;
            let params = match tab {
                "SHORTS" => "EgZzaG9ydHPyBgUKA5oBAA%3D%3D",
                "LIVE" => "EgdzdHJlYW1z8gYECgJ6AA%3D%3D",
                "PLAYLISTS" => "EglwbGF5bGlzdHPyBgQKAkIA",
                _ => "EgZ2aWRlb3PyBgQKAjoA",
            };
            json!({ "browseId": browse_id, "params": params })
        };
        let root = self.post("browse", body, gl).await?;
        let mut items = Vec::new();
        let mut next_page = None;
        collect_media_items(&root, &mut items, &mut next_page);
        let mut seen = HashSet::new();
        items.retain(|i| seen.insert(i.url.clone()));
        Ok(PageResult { items, next_page })
    }

    async fn resolve_channel_id(&self, raw_url: &str, gl: &str) -> Result<String, String> {
        static CH_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"/channel/(UC[A-Za-z0-9_-]+)").unwrap());
        if let Some(c) = CH_RE.captures(raw_url) {
            return Ok(c[1].to_string());
        }
        let resp = self
            .post(
                "navigation/resolve_url",
                json!({ "url": raw_url }),
                gl,
            )
            .await?;
        resp.pointer("/endpoint/browseEndpoint/browseId")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| "Couldn't resolve YouTube channel".to_string())
    }

    pub async fn playlist_details(
        &self,
        url: &str,
        continuation: Option<&str>,
        gl: &str,
    ) -> Result<PlaylistDetails, String> {
        let body = if let Some(cont) = continuation {
            json!({ "continuation": cont })
        } else {
            let list_id = extract_playlist_id(url)
                .ok_or_else(|| "Not a valid YouTube playlist URL".to_string())?;
            let browse_id = if list_id.starts_with("VL") {
                list_id
            } else {
                format!("VL{}", list_id)
            };
            json!({ "browseId": browse_id })
        };
        let root = self.post("browse", body, gl).await?;

        let mut title = String::new();
        let mut uploader = String::new();
        let mut thumb = None;
        let mut count = -1i64;

        if let Some(h) = root.pointer("/header/playlistHeaderRenderer") {
            title = extract_text(&h["title"]).unwrap_or_default();
            uploader = extract_text(&h["ownerText"]).unwrap_or_default();
            thumb = best_thumbnail(&h["playlistHeaderBanner"]["heroPlaylistThumbnailRenderer"]["thumbnail"]);
            if let Some(c) = extract_text(&h["numVideosText"]) {
                count = parse_count(&c);
            }
        } else if let Some(h) = root.pointer("/header/pageHeaderRenderer") {
            title = h["pageTitle"].as_str().unwrap_or_default().to_string();
        }
        if let Some(meta) = root.pointer("/metadata/playlistMetadataRenderer") {
            if title.is_empty() {
                title = meta["title"].as_str().unwrap_or_default().to_string();
            }
        }

        let mut items = Vec::new();
        let mut next_page = None;
        collect_media_items(&root, &mut items, &mut next_page);
        let mut seen = HashSet::new();
        items.retain(|i| i.kind == ItemKind::Video && seen.insert(i.url.clone()));

        if thumb.is_none() {
            thumb = items.first().and_then(|i| i.thumbnail.clone());
        }
        if count < 0 {
            count = items.len() as i64;
        }

        Ok(PlaylistDetails {
            item: MediaItem {
                url: url.to_string(),
                title: if title.is_empty() { "Playlist".to_string() } else { title },
                thumbnail: thumb,
                uploader,
                kind: ItemKind::Playlist,
                stream_count: count,
                ..Default::default()
            },
            videos: PageResult { items, next_page },
        })
    }
}

#[allow(dead_code)]
pub struct VideoNextData {
    pub video_id: String,
    pub title: String,
    pub description: String,
    pub uploader: String,
    pub uploader_url: Option<String>,
    pub uploader_avatar: Option<String>,
    pub view_count: i64,
    pub like_count: i64,
    pub subscriber_count: i64,
    pub upload_date: Option<String>,
    pub related: Vec<MediaItem>,
    pub chapters: Vec<Chapter>,
}

// ---------------- JSON Recursive Parsers ----------------

fn extract_playlist_id(raw: &str) -> Option<String> {
    let parsed = url::Url::parse(raw).ok()?;
    for (k, v) in parsed.query_pairs() {
        if k == "list" && !v.is_empty() {
            return Some(v.to_string());
        }
    }
    None
}

fn extract_text(val: &Value) -> Option<String> {
    if let Some(s) = val.as_str() {
        return Some(s.to_string());
    }
    if let Some(s) = val.get("simpleText").and_then(|v| v.as_str()) {
        return Some(s.to_string());
    }
    if let Some(s) = val.get("content").and_then(|v| v.as_str()) {
        return Some(s.to_string());
    }
    if let Some(runs) = val.get("runs").and_then(|v| v.as_array()) {
        let joined: String = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .collect();
        if !joined.is_empty() {
            return Some(joined);
        }
    }
    None
}

fn best_thumbnail(val: &Value) -> Option<String> {
    let arr = val
        .get("thumbnails")
        .and_then(|v| v.as_array())
        .or_else(|| val.get("sources").and_then(|v| v.as_array()))
        .or_else(|| val.as_array())?;
    let url = arr
        .last()
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())?;
    if url.starts_with("//") {
        Some(format!("https:{}", url))
    } else {
        Some(url.to_string())
    }
}

fn parse_duration(text: &str) -> i64 {
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("LIVE") || trimmed.eq_ignore_ascii_case("SHORTS") {
        return -1;
    }
    let parts: Vec<i64> = trimmed
        .split(':')
        .filter_map(|p| p.trim().parse::<i64>().ok())
        .collect();
    match parts.len() {
        2 => parts[0] * 60 + parts[1],
        3 => parts[0] * 3600 + parts[1] * 60 + parts[2],
        _ => -1,
    }
}

fn parse_count(text: &str) -> i64 {
    let clean = text
        .to_lowercase()
        .replace(',', "")
        .replace("views", "")
        .replace("view", "")
        .replace("subscribers", "")
        .replace("subscriber", "")
        .replace("videos", "")
        .replace("video", "")
        .replace("watching", "")
        .trim()
        .to_string();
    let token = clean.split_whitespace().next().unwrap_or("");
    if token.is_empty() {
        return -1;
    }
    let (num_part, mult) = if let Some(n) = token.strip_suffix('k') {
        (n, 1_000.0)
    } else if let Some(n) = token.strip_suffix('m') {
        (n, 1_000_000.0)
    } else if let Some(n) = token.strip_suffix('b') {
        (n, 1_000_000_000.0)
    } else {
        (token, 1.0)
    };
    num_part
        .parse::<f64>()
        .map(|v| (v * mult) as i64)
        .unwrap_or(-1)
}

fn collect_media_items(val: &Value, out: &mut Vec<MediaItem>, next_page: &mut Option<String>) {
    match val {
        Value::Array(arr) => {
            for item in arr {
                collect_media_items(item, out, next_page);
            }
        }
        Value::Object(map) => {
            if let Some(v) = map.get("videoRenderer")
                .or_else(|| map.get("compactVideoRenderer"))
                .or_else(|| map.get("gridVideoRenderer"))
                .or_else(|| map.get("playlistVideoRenderer"))
            {
                if let Some(item) = parse_video_renderer(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(v) = map.get("lockupViewModel") {
                if let Some(item) = parse_lockup_view_model(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(v) = map.get("reelItemRenderer") {
                if let Some(item) = parse_reel_renderer(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(v) = map.get("shortsLockupViewModel") {
                if let Some(item) = parse_shorts_lockup(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(v) = map.get("channelRenderer").or_else(|| map.get("gridChannelRenderer")) {
                if let Some(item) = parse_channel_renderer(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(v) = map.get("playlistRenderer").or_else(|| map.get("gridPlaylistRenderer")) {
                if let Some(item) = parse_playlist_renderer(v) {
                    out.push(item);
                }
                return;
            }
            if let Some(c) = map.get("continuationItemRenderer") {
                if next_page.is_none() {
                    if let Some(tok) = c
                        .pointer("/continuationEndpoint/continuationCommand/token")
                        .and_then(|v| v.as_str())
                    {
                        *next_page = Some(tok.to_string());
                    }
                }
                return;
            }
            for v in map.values() {
                collect_media_items(v, out, next_page);
            }
        }
        _ => {}
    }
}

fn parse_video_renderer(v: &Value) -> Option<MediaItem> {
    let vid = v.get("videoId").and_then(|x| x.as_str())?;
    if vid.is_empty() {
        return None;
    }
    let title = extract_text(&v["title"]).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let thumb = best_thumbnail(&v["thumbnail"])
        .or_else(|| Some(format!("https://i.ytimg.com/vi/{}/hq720.jpg", vid)));
    let uploader = extract_text(&v["ownerText"])
        .or_else(|| extract_text(&v["longBylineText"]))
        .or_else(|| extract_text(&v["shortBylineText"]))
        .unwrap_or_default();
    let uploader_url = v
        .pointer("/ownerText/runs/0/navigationEndpoint/browseEndpoint/browseId")
        .or_else(|| v.pointer("/longBylineText/runs/0/navigationEndpoint/browseEndpoint/browseId"))
        .or_else(|| v.pointer("/shortBylineText/runs/0/navigationEndpoint/browseEndpoint/browseId"))
        .and_then(|x| x.as_str())
        .map(|id| format!("https://www.youtube.com/channel/{}", id));
    let uploader_avatar = best_thumbnail(
        &v["channelThumbnailSupportedRenderers"]["channelThumbnailWithLinkRenderer"]["thumbnail"],
    )
    .or_else(|| best_thumbnail(&v["channelThumbnail"]));

    let len_str = extract_text(&v["lengthText"]).unwrap_or_default();
    let duration_sec = parse_duration(&len_str);
    let is_live = len_str.eq_ignore_ascii_case("LIVE")
        || v.get("badges")
            .and_then(|b| b.as_array())
            .map(|arr| {
                arr.iter().any(|x| {
                    x.pointer("/metadataBadgeRenderer/style")
                        .and_then(|s| s.as_str())
                        == Some("BADGE_STYLE_TYPE_LIVE_NOW")
                })
            })
            .unwrap_or(false);
    let is_short = v
        .pointer("/navigationEndpoint/reelWatchEndpoint/videoId")
        .is_some()
        || len_str.eq_ignore_ascii_case("SHORTS");
    let view_str = extract_text(&v["viewCountText"])
        .or_else(|| extract_text(&v["shortViewCountText"]))
        .unwrap_or_default();
    let view_count = parse_count(&view_str);
    let upload_date = extract_text(&v["publishedTimeText"]);

    let url = if is_short {
        format!("https://www.youtube.com/shorts/{}", vid)
    } else {
        format!("https://www.youtube.com/watch?v={}", vid)
    };

    Some(MediaItem {
        url,
        title,
        thumbnail: thumb,
        uploader,
        uploader_url,
        uploader_avatar,
        duration_sec,
        view_count,
        upload_date,
        is_live,
        is_short,
        kind: ItemKind::Video,
        ..Default::default()
    })
}

fn parse_lockup_view_model(v: &Value) -> Option<MediaItem> {
    let content_id = v.get("contentId").and_then(|x| x.as_str())?;
    let content_type = v.get("contentType").and_then(|x| x.as_str()).unwrap_or("");
    let title = v
        .pointer("/metadata/lockupMetadataViewModel/title/content")
        .and_then(|x| x.as_str())
        .unwrap_or_default()
        .to_string();
    if title.is_empty() {
        return None;
    }

    let is_playlist = content_type.contains("PLAYLIST") || content_id.starts_with("PL") || content_id.starts_with("RD");
    let url = if is_playlist {
        format!("https://www.youtube.com/playlist?list={}", content_id)
    } else {
        format!("https://www.youtube.com/watch?v={}", content_id)
    };

    let thumb = best_thumbnail(&v["contentImage"]["thumbnailViewModel"]["image"])
        .or_else(|| best_thumbnail(&v["contentImage"]["collectionThumbnailViewModel"]["primaryThumbnail"]["thumbnailViewModel"]["image"]))
        .or_else(|| {
            if !is_playlist {
                Some(format!("https://i.ytimg.com/vi/{}/hq720.jpg", content_id))
            } else {
                None
            }
        });

    let mut uploader = String::new();
    let mut view_count = -1i64;
    let mut upload_date = None;
    if let Some(rows) = v
        .pointer("/metadata/lockupMetadataViewModel/metadata/contentMetadataViewModel/metadataRows")
        .and_then(|x| x.as_array())
    {
        for (idx, row) in rows.iter().enumerate() {
            if let Some(parts) = row["metadataParts"].as_array() {
                for p in parts {
                    if let Some(txt) = p.pointer("/text/content").and_then(|x| x.as_str()) {
                        if idx == 0 && uploader.is_empty() {
                            uploader = txt.to_string();
                        } else if txt.to_lowercase().contains("view") {
                            view_count = parse_count(txt);
                        } else if txt.to_lowercase().contains("ago") {
                            upload_date = Some(txt.to_string());
                        }
                    }
                }
            }
        }
    }

    let duration_sec = v
        .pointer("/contentImage/thumbnailViewModel/overlays/0/thumbnailOverlayBadgeViewModel/thumbnailBadges/0/thumbnailBadgeViewModel/text")
        .and_then(|x| x.as_str())
        .map(parse_duration)
        .unwrap_or(-1);

    Some(MediaItem {
        url,
        title,
        thumbnail: thumb,
        uploader,
        duration_sec,
        view_count,
        upload_date,
        kind: if is_playlist { ItemKind::Playlist } else { ItemKind::Video },
        ..Default::default()
    })
}

fn parse_reel_renderer(v: &Value) -> Option<MediaItem> {
    let vid = v.get("videoId").and_then(|x| x.as_str())?;
    let title = extract_text(&v["headline"]).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let thumb = best_thumbnail(&v["thumbnail"])
        .or_else(|| Some(format!("https://i.ytimg.com/vi/{}/hq720.jpg", vid)));
    let views = extract_text(&v["viewCountText"])
        .map(|s| parse_count(&s))
        .unwrap_or(-1);
    Some(MediaItem {
        url: format!("https://www.youtube.com/shorts/{}", vid),
        title,
        thumbnail: thumb,
        view_count: views,
        is_short: true,
        kind: ItemKind::Video,
        ..Default::default()
    })
}

fn parse_shorts_lockup(v: &Value) -> Option<MediaItem> {
    let vid = v
        .pointer("/onTap/innertubeCommand/reelWatchEndpoint/videoId")
        .and_then(|x| x.as_str())?;
    let title = v
        .pointer("/overlayMetadata/primaryText/content")
        .and_then(|x| x.as_str())
        .unwrap_or_default()
        .to_string();
    if title.is_empty() {
        return None;
    }
    let thumb = best_thumbnail(&v["thumbnail"])
        .or_else(|| Some(format!("https://i.ytimg.com/vi/{}/hq720.jpg", vid)));
    let views = v
        .pointer("/overlayMetadata/secondaryText/content")
        .and_then(|x| x.as_str())
        .map(parse_count)
        .unwrap_or(-1);
    Some(MediaItem {
        url: format!("https://www.youtube.com/shorts/{}", vid),
        title,
        thumbnail: thumb,
        view_count: views,
        is_short: true,
        kind: ItemKind::Video,
        ..Default::default()
    })
}

fn parse_channel_renderer(v: &Value) -> Option<MediaItem> {
    let cid = v.get("channelId").and_then(|x| x.as_str())?;
    let title = extract_text(&v["title"]).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let thumb = best_thumbnail(&v["thumbnail"]);
    let sub_text = extract_text(&v["subscriberCountText"])
        .or_else(|| extract_text(&v["videoCountText"]))
        .unwrap_or_default();
    let subs = parse_count(&sub_text);
    let desc = extract_text(&v["descriptionSnippet"]);
    Some(MediaItem {
        url: format!("https://www.youtube.com/channel/{}", cid),
        title,
        thumbnail: thumb,
        subscriber_count: subs,
        description: desc,
        kind: ItemKind::Channel,
        ..Default::default()
    })
}

fn parse_playlist_renderer(v: &Value) -> Option<MediaItem> {
    let pid = v.get("playlistId").and_then(|x| x.as_str())?;
    let title = extract_text(&v["title"]).unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let thumb = v
        .get("thumbnails")
        .and_then(|t| t.as_array())
        .and_then(|a| a.first())
        .and_then(best_thumbnail)
        .or_else(|| best_thumbnail(&v["thumbnail"]));
    let uploader = extract_text(&v["shortBylineText"])
        .or_else(|| extract_text(&v["longBylineText"]))
        .unwrap_or_default();
    let count = v
        .get("videoCount")
        .and_then(|x| x.as_str())
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(-1);
    Some(MediaItem {
        url: format!("https://www.youtube.com/playlist?list={}", pid),
        title,
        thumbnail: thumb,
        uploader,
        stream_count: count,
        kind: ItemKind::Playlist,
        ..Default::default()
    })
}

fn music_art(url: Option<&str>, page_url: &str) -> Option<String> {
    let u = url?;
    if u.contains("googleusercontent.com") || u.contains("ggpht.com") {
        static SIZE_RE: Lazy<Regex> =
            Lazy::new(|| Regex::new(r"=w\d+-h\d+[^/?]*$|=s\d+[^/?]*$").unwrap());
        let base = SIZE_RE.replace(u, "");
        return Some(format!("{}=w544-h544-l90-rj", base));
    }
    if u.contains("ytimg.com") {
        if let Some(id) = paths::youtube_video_id(page_url) {
            return Some(format!("https://i.ytimg.com/vi/{}/hq720.jpg", id));
        }
    }
    Some(u.to_string())
}

fn parse_chapters_from_description(desc: &str) -> Vec<Chapter> {
    static CHAP_RE: Lazy<Regex> =
        Lazy::new(|| Regex::new(r"(?m)^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—:]?\s*(.+)$").unwrap());
    let mut out = Vec::new();
    for cap in CHAP_RE.captures_iter(desc) {
        let h: i64 = cap.get(1).and_then(|m| m.as_str().parse().ok()).unwrap_or(0);
        let m: i64 = cap.get(2).and_then(|m| m.as_str().parse().ok()).unwrap_or(0);
        let s: i64 = cap.get(3).and_then(|m| m.as_str().parse().ok()).unwrap_or(0);
        let title = cap.get(4).map(|m| m.as_str().trim()).unwrap_or("");
        if !title.is_empty() {
            out.push(Chapter {
                title: title.to_string(),
                start_ms: (h * 3600 + m * 60 + s) * 1000,
            });
        }
    }
    if out.len() >= 2 {
        out
    } else {
        vec![]
    }
}

fn extract_topics(titles: &[String], count: usize) -> Vec<String> {
    let stop: HashSet<&str> = [
        "the", "and", "for", "with", "from", "this", "that", "your", "official", "video",
        "music", "lyrics", "audio", "full", "song", "new", "feat", "part", "episode", "live",
        "remix", "how", "what", "why", "when", "who", "best", "top", "most", "first", "shorts",
    ]
    .into_iter()
    .collect();
    let mut counts: HashMap<String, usize> = HashMap::new();
    for t in titles {
        let mut per_title = HashSet::new();
        for w in t
            .to_lowercase()
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| w.len() >= 3 && !stop.contains(*w) && w.chars().any(|c| c.is_alphabetic()))
        {
            per_title.insert(w.to_string());
        }
        for w in per_title {
            *counts.entry(w).or_insert(0) += 1;
        }
    }
    let mut pairs: Vec<(String, usize)> = counts.into_iter().filter(|(_, c)| *c >= 2).collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    pairs.into_iter().take(count).map(|(w, _)| w).collect()
}

fn round_robin_mix(lists: Vec<Vec<MediaItem>>, watched_ids: &HashSet<String>) -> Vec<MediaItem> {
    let mut iters: Vec<_> = lists
        .into_iter()
        .map(|l| {
            l.into_iter()
                .filter(|i| i.kind == ItemKind::Video && !i.is_short && !i.is_live)
        })
        .collect();
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    loop {
        let mut any = false;
        for it in &mut iters {
            if let Some(item) = it.next() {
                any = true;
                let key = paths::youtube_video_id(&item.url).unwrap_or_else(|| item.url.clone());
                if !watched_ids.contains(&key) && seen.insert(key) {
                    out.push(item);
                }
            }
        }
        if !any {
            break;
        }
    }
    out
}
