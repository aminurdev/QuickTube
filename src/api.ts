import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  BatchProgress,
  BulkJob,
  ChannelDetails,
  DownloadOption,
  DownloadRequest,
  DownloadTask,
  LocalPlaylist,
  LocalPlaylistEntry,
  MediaItem,
  MusicShelf,
  PageResult,
  PlayHistoryEntry,
  PlaylistDetails,
  SavedVideo,
  Site,
  Subscription,
  ToolsStatus,
  TrackedSource,
  TrackedSourceInput,
  VideoDetails,
} from "./types";

export const api = {
  // Settings & tools
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => invoke<void>("save_settings", { settings }),
  getToolsStatus: () => invoke<ToolsStatus>("get_tools_status"),
  updateYtdlp: () => invoke<string>("update_ytdlp"),
  installFfmpeg: () => invoke<string>("install_ffmpeg"),
  showInFolder: (path: string) => invoke<void>("show_in_folder", { path }),
  openWithSystem: (path: string) => invoke<void>("open_with_system", { path }),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),
  writeTextFile: (path: string, contents: string) =>
    invoke<void>("write_text_file", { path, contents }),
  checkFileExists: (path: string) => invoke<boolean>("check_file_exists", { path }),
  performAfterDownloadAction: (action: string) =>
    invoke<void>("perform_after_download_action", { action }),

  // Media proxy
  registerStreamUrl: (url: string, headers: Record<string, string>, mime?: string | null) =>
    invoke<string>("register_stream_url", { url, headers, mime: mime ?? null }),
  localFileStreamUrl: (path: string) => invoke<string>("local_file_stream_url", { path }),

  // Discovery & extraction
  getSuggestions: (query: string) => invoke<string[]>("get_suggestions", { query }),
  searchMedia: (query: string, filter: string, continuation?: string | null) =>
    invoke<PageResult<MediaItem>>("search_media", { query, filter, continuation: continuation ?? null }),
  getFeed: (category: string, continuation?: string | null) =>
    invoke<PageResult<MediaItem>>("get_feed", { category, continuation: continuation ?? null }),
  getMusicMood: (mood: number) => invoke<MusicShelf[]>("get_music_mood", { mood }),
  getVideoDetails: (url: string, forceRefresh = false) =>
    invoke<VideoDetails>("get_video_details", { url, forceRefresh }),
  resolveDownloadUrl: (url: string, forceRefresh = false) =>
    invoke<VideoDetails>("resolve_download_url", { url, forceRefresh }),
  getChannelDetails: (url: string) => invoke<ChannelDetails>("get_channel_details", { url }),
  getChannelTab: (url: string, tab: string, continuation?: string | null) =>
    invoke<PageResult<MediaItem>>("get_channel_tab", { url, tab, continuation: continuation ?? null }),
  getPlaylistDetails: (url: string, continuation?: string | null) =>
    invoke<PlaylistDetails>("get_playlist_details", { url, continuation: continuation ?? null }),
  getFullPlaylist: (url: string) => invoke<PlaylistDetails>("get_full_playlist", { url }),

  // Downloads
  listDownloads: () => invoke<DownloadTask[]>("list_downloads"),
  findExistingDownload: (pageUrl: string | null, title: string, quality: string | null) =>
    invoke<DownloadTask | null>("find_existing_download", { pageUrl, title, quality }),
  enqueueDownload: (request: DownloadRequest) => invoke<number>("enqueue_download", { request }),
  pauseDownload: (id: number) => invoke<void>("pause_download", { id }),
  resumeDownload: (id: number) => invoke<void>("resume_download", { id }),
  pauseAllDownloads: () => invoke<void>("pause_all_downloads"),
  resumeAllDownloads: () => invoke<void>("resume_all_downloads"),
  stopWaitingDownloads: () => invoke<void>("stop_waiting_downloads"),
  removeDownloads: (ids: number[], deleteFile = false) =>
    invoke<void>("remove_downloads", { ids, deleteFile }),
  saveDownloadPosition: (id: number, positionMs: number) =>
    invoke<void>("save_download_position", { id, positionMs }),
  enqueueBatchDownload: (items: MediaItem[], quality: string) =>
    invoke<void>("enqueue_batch_download", { items, quality }),
  getBatchProgress: () => invoke<BatchProgress>("get_batch_progress"),

  // Download History
  listDownloadHistory: () => invoke<DownloadTask[]>("list_download_history"),
  clearDownloadHistory: () => invoke<void>("clear_download_history"),

  // Tracking (Channels & Playlists)
  listTrackedSources: () => invoke<TrackedSource[]>("list_tracked_sources"),
  addTrackedSource: (input: TrackedSourceInput) =>
    invoke<TrackedSource>("add_tracked_source", { input }),
  updateTrackedSource: (
    id: number,
    autoAdd: boolean,
    saveAsAudio: boolean,
    subfolder: string,
    intervalMin: number,
  ) => invoke<void>("update_tracked_source", { id, autoAdd, saveAsAudio, subfolder, intervalMin }),
  deleteTrackedSource: (id: number) => invoke<void>("delete_tracked_source", { id }),
  clearTrackedNewItems: (id: number) => invoke<void>("clear_tracked_new_items", { id }),
  checkTrackedSource: (id: number) => invoke<TrackedSource>("check_tracked_source", { id }),

  // Bulk
  listBulkJobs: () => invoke<BulkJob[]>("list_bulk_jobs"),
  getBulkJob: (id: number) => invoke<BulkJob | null>("get_bulk_job", { id }),
  startBulkJob: (name: string, links: string[], quality: string) =>
    invoke<number>("start_bulk_job", { name, links, quality }),
  retryBulkJob: (id: number) => invoke<void>("retry_bulk_job", { id }),
  deleteBulkJob: (id: number) => invoke<void>("delete_bulk_job", { id }),

  // Local playlists
  listLocalPlaylists: (isMusic?: boolean) =>
    invoke<LocalPlaylist[]>("list_local_playlists", { isMusic: isMusic ?? null }),
  createLocalPlaylist: (name: string, isMusic: boolean) =>
    invoke<number>("create_local_playlist", { name, isMusic }),
  importLocalPlaylist: (url: string, isMusic: boolean) =>
    invoke<number>("import_local_playlist", { url, isMusic }),
  renameLocalPlaylist: (id: number, name: string) =>
    invoke<void>("rename_local_playlist", { id, name }),
  deleteLocalPlaylist: (id: number) => invoke<void>("delete_local_playlist", { id }),
  getLocalPlaylistEntries: (playlistId: number) =>
    invoke<LocalPlaylistEntry[]>("get_local_playlist_entries", { playlistId }),
  addToLocalPlaylist: (playlistId: number, item: MediaItem) =>
    invoke<void>("add_to_local_playlist", { playlistId, item }),
  removeLocalPlaylistEntry: (entryId: number) =>
    invoke<void>("remove_local_playlist_entry", { entryId }),

  // Subscriptions, history, saved, sites
  listSubscriptions: () => invoke<Subscription[]>("list_subscriptions"),
  getSubscriptionsFeed: () => invoke<MediaItem[]>("get_subscriptions_feed"),
  subscribeChannel: (url: string, name: string, avatar: string | null) =>
    invoke<void>("subscribe_channel", { url, name, avatar }),
  unsubscribeChannel: (url: string) => invoke<void>("unsubscribe_channel", { url }),

  listPlayHistory: () => invoke<PlayHistoryEntry[]>("list_play_history"),
  upsertPlayHistory: (entry: PlayHistoryEntry) => invoke<void>("upsert_play_history", { entry }),
  removePlayHistory: (keys: string[]) => invoke<void>("remove_play_history", { keys }),
  clearPlayHistory: () => invoke<void>("clear_play_history"),

  listSavedVideos: () => invoke<SavedVideo[]>("list_saved_videos"),
  toggleSavedVideo: (video: SavedVideo) => invoke<boolean>("toggle_saved_video", { video }),

  listSearchHistory: () => invoke<string[]>("list_search_history"),
  addSearchHistory: (query: string) => invoke<void>("add_search_history", { query }),
  removeSearchHistory: (query: string) => invoke<void>("remove_search_history", { query }),
  clearSearchHistory: () => invoke<void>("clear_search_history"),

  listSites: () => invoke<Site[]>("list_sites"),
  addSite: (name: string, url: string) => invoke<Site>("add_site", { name, url }),
  deleteSite: (id: number) => invoke<void>("delete_site", { id }),
};

// ---------------- Formatting & URL Helpers ----------------

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "--";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return "0 KB/s";
  return `${formatBytes(bps)}/s`;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function formatViews(n: number, isLive = false): string {
  if (isLive) return n > 0 ? `${formatCount(n)} watching` : "LIVE";
  if (n < 0) return "";
  return `${formatCount(n)} views`;
}

export function parseClipTime(text: string): number | null {
  const parts = text
    .trim()
    .split(/[:.]/)
    .map((p) => p.trim());
  if (parts.length === 0 || parts.length > 3) return null;
  if (parts.some((p) => !/^\d{1,4}$/.test(p))) return null;
  const secs = parts.reduce((acc, p) => acc * 60 + parseInt(p, 10), 0);
  return secs * 1000;
}

export function looksLikeUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s);
}

export function normalizeUrl(raw: string): string {
  const s = raw.trim();
  if (/^(https?|quicktube):\/\//i.test(s)) return s;
  return `https://${s}`;
}

export function extractUrls(text: string): string[] {
  const matches =
    text.match(
      /(?:https?:\/\/[^\s<>"'`]+|\b(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|soundcloud\.com|twitch\.tv|reddit\.com|dailymotion\.com|bilibili\.com|rumble\.com|kick\.com)\/[^\s<>"'`]+)/gi,
    ) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const clean = normalizeUrl(m.replace(/[),.;!?]+$/, ""));
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function extractFirstUrl(text: string): string | null {
  const list = extractUrls(text);
  return list[0] ?? null;
}

export function urlHost(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    return new URL(normalizeUrl(raw)).hostname.replace(/^www\./, "").replace(/^m\./, "");
  } catch {
    return "";
  }
}

export function youtubeVideoId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function extractPlaylistId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(normalizeUrl(raw));
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    if (host !== "youtube.com" && host !== "music.youtube.com" && host !== "youtu.be") {
      return null;
    }
    const list = u.searchParams.get("list");
    return list && list.length >= 2 ? list : null;
  } catch {
    return null;
  }
}

export function isYouTubePlaylistUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const list = extractPlaylistId(raw);
  if (!list) return false;
  try {
    const u = new URL(normalizeUrl(raw));
    // Pure playlist URLs (/playlist?list=...) or watch URLs with a non-radio list
    if (u.pathname.startsWith("/playlist")) return true;
    return !youtubeVideoId(raw);
  } catch {
    return false;
  }
}

export function classifyLink(raw: string): "VIDEO" | "PLAYLIST" | "CHANNEL" | "OTHER" {
  const url = normalizeUrl(raw);
  const host = urlHost(url);
  if (host === "youtu.be" || host === "youtube.com" || host === "music.youtube.com") {
    if (isYouTubePlaylistUrl(url)) return "PLAYLIST";
    if (youtubeVideoId(url) || url.includes("/clip/")) return "VIDEO";
    if (
      url.includes("/channel/") ||
      url.includes("/@") ||
      url.includes("/c/") ||
      url.includes("/user/")
    ) {
      return "CHANNEL";
    }
  }
  return "OTHER";
}

export function isSupportedDownloadHost(raw: string): boolean {
  const h = urlHost(raw);
  const known = [
    "youtube.com",
    "youtu.be",
    "music.youtube.com",
    "tiktok.com",
    "instagram.com",
    "facebook.com",
    "fb.watch",
    "x.com",
    "twitter.com",
    "vimeo.com",
    "dailymotion.com",
    "soundcloud.com",
    "bilibili.com",
    "twitch.tv",
    "reddit.com",
    "v.redd.it",
    "pinterest.com",
    "rumble.com",
    "kick.com",
  ];
  return known.some((k) => h === k || h.endsWith(`.${k}`));
}

export function optionTotalSize(o: DownloadOption): number {
  if (o.sizeBytes < 0) return -1;
  return o.sizeBytes + Math.max(0, o.audioSizeBytes);
}

export function optionToRequest(
  o: DownloadOption,
  title: string,
  pageUrl: string | null,
  thumbnail: string | null,
  durationSec: number,
  headers: Record<string, string>,
  clip?: [number, number] | null,
  startAfter = 0,
): DownloadRequest {
  let quality: string | null = null;
  if (o.kind === "VIDEO") {
    quality = o.height > 0 ? `${o.height}p` : "Video";
  } else if (o.kind === "AUDIO") {
    quality = o.bitrate > 0 ? `${o.ext.toUpperCase()} ${o.bitrate}K` : o.ext.toUpperCase();
  }

  let finalTitle = title.trim() || "video";
  let finalDur = durationSec;
  let sizeBytes = o.sizeBytes;
  let audioSizeBytes = o.audioSizeBytes;

  if (clip && clip[1] > clip[0]) {
    const fmt = (ms: number) => {
      const t = Math.floor(ms / 1000);
      const h = Math.floor(t / 3600);
      const m = Math.floor((t % 3600) / 60);
      const s = t % 60;
      return `${h > 0 ? `${h}h` : ""}${h > 0 || m > 0 ? `${m}m` : ""}${s}s`;
    };
    finalTitle = `${finalTitle} (cut ${fmt(clip[0])}-${fmt(clip[1])})`;
    finalDur = Math.max(1, Math.floor((clip[1] - clip[0]) / 1000));
    if (durationSec > 0) {
      const share = Math.min(1, Math.max(0.01, (clip[1] - clip[0]) / 1000 / durationSec));
      if (sizeBytes > 0) sizeBytes = Math.max(1, Math.floor(sizeBytes * share));
      if (audioSizeBytes > 0) audioSizeBytes = Math.max(1, Math.floor(audioSizeBytes * share));
    }
  }

  return {
    title: finalTitle,
    url: o.url,
    audioUrl: o.audioUrl,
    ext: o.ext,
    mimeType: o.mimeType,
    pageUrl,
    thumbnail,
    quality,
    sizeBytes,
    audioSizeBytes,
    durationSec: finalDur,
    headers,
    protocol: o.protocol,
    extractAudio: o.extractAudio,
    clipStartMs: clip ? clip[0] : 0,
    clipEndMs: clip ? clip[1] : 0,
    folder: null,
    startAfter,
  };
}
