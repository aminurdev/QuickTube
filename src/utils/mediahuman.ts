import type {
  AppSettings,
  AudioOutputFormat,
  DownloadOption,
  DownloadTask,
  QueueItem,
  VideoOutputFormat,
} from "../types";

export const DEFAULT_APP_SETTINGS: AppSettings = {
  themeMode: "SYSTEM",
  accent: "OCEAN",
  amoled: false,
  downloadDir: "",
  audioDownloadDir: "",
  maxTasks: 4,
  speedLimitKbps: 2048,
  speedLimitEnabled: false,
  defaultQuality: "BEST",
  saveSubtitles: false,
  autoSubtitles: false,
  playHistory: true,
  resumePlayback: true,
  playbackSpeed: 1,
  seekStepSec: 10,
  videoEndMode: "REPEAT_ONE",
  autoplayNext: true,
  sponsorBlock: true,
  showTrending: false,
  contentRegion: "",
  autoPasteClipboard: false,
  autoDownload: false,
  showFilterPanel: true,
  audioOnlyMode: false,
  videoOutputFormat: "ORIGINAL_MP4",
  videoQuality: "BEST",
  audioOutputFormat: "MP3",
  audioBitrate: 320,
  videoFilenameTemplate: "{Title}",
  audioFilenameTemplate: "{Artist} - {Title}",
  addTrackNumber: false,
  playlistSubfolder: true,
  skipExisting: true,
  afterDownloadAction: "NONE",
  trackingIntervalMin: 60,
  trackingAutoAdd: false,
  proxyUrl: "",
};

export const VIDEO_FORMAT_OPTIONS: {
  id: VideoOutputFormat;
  label: string;
  short: string;
  ext: string;
  hint: string;
}[] = [
  {
    id: "ORIGINAL_MP4",
    label: "Original MP4 or WebM",
    short: "Original MP4 or WebM",
    ext: "mp4",
    hint: "Fastest · no re-encoding when original quality is available",
  },
  {
    id: "ORIGINAL_WEBM",
    label: "Original quality (WebM)",
    short: "Original (WebM)",
    ext: "webm",
    hint: "VP9 / AV1 original quality without conversion",
  },
  {
    id: "CONVERT_MP4",
    label: "MP4 (Universal)",
    short: "MP4",
    ext: "mp4",
    hint: "Remux or convert to standard MP4 container",
  },
  {
    id: "CONVERT_MKV",
    label: "MKV (Matroska)",
    short: "MKV",
    ext: "mkv",
    hint: "Supports all codecs, chapters, and subtitles",
  },
  {
    id: "CONVERT_MOV",
    label: "MOV (QuickTime)",
    short: "MOV",
    ext: "mov",
    hint: "Apple QuickTime / Final Cut compatible container",
  },
];

export const VIDEO_QUALITY_OPTIONS: {
  id: string;
  label: string;
  short: string;
  height: number;
}[] = [
  { id: "BEST", label: "Best available (8K / 16K+)", short: "Best", height: Number.MAX_SAFE_INTEGER },
  { id: "8640", label: "16K Ultra HD (8640p)", short: "16K", height: 8640 },
  { id: "4320", label: "8K Ultra HD (4320p)", short: "8K", height: 4320 },
  { id: "2880", label: "5K Ultra HD (2880p)", short: "5K", height: 2880 },
  { id: "2160", label: "4K Ultra HD (2160p)", short: "4K", height: 2160 },
  { id: "1440", label: "2K Quad HD (1440p)", short: "2K", height: 1440 },
  { id: "1080", label: "Full HD (1080p)", short: "1080p", height: 1080 },
  { id: "720", label: "HD (720p)", short: "720p", height: 720 },
  { id: "480", label: "SD (480p)", short: "480p", height: 480 },
  { id: "360", label: "Low (360p)", short: "360p", height: 360 },
];

export const AUDIO_FORMAT_OPTIONS: {
  id: AudioOutputFormat;
  label: string;
  short: string;
  ext: string;
  mime: string;
  hasBitrate: boolean;
  hint: string;
}[] = [
  {
    id: "MP3",
    label: "MP3",
    short: "MP3",
    ext: "mp3",
    mime: "audio/mpeg",
    hasBitrate: true,
    hint: "Universal compatibility with ID3 tags",
  },
  {
    id: "M4A",
    label: "M4A / AAC (Original)",
    short: "M4A",
    ext: "m4a",
    mime: "audio/mp4",
    hasBitrate: false,
    hint: "Fastest · native AAC stream without re-encoding",
  },
  {
    id: "OPUS",
    label: "OGG / Opus",
    short: "OPUS",
    ext: "opus",
    mime: "audio/ogg",
    hasBitrate: true,
    hint: "Best quality per megabyte",
  },
  {
    id: "FLAC",
    label: "FLAC (Lossless)",
    short: "FLAC",
    ext: "flac",
    mime: "audio/flac",
    hasBitrate: false,
    hint: "Uncompressed lossless audio archive",
  },
  {
    id: "WAV",
    label: "WAV (PCM)",
    short: "WAV",
    ext: "wav",
    mime: "audio/wav",
    hasBitrate: false,
    hint: "Studio editing uncompressed audio",
  },
];

export const AUDIO_BITRATE_OPTIONS = [320, 256, 192, 128] as const;

export const SPEED_LIMIT_PRESETS = [
  { kbps: 256, label: "256 KB/s" },
  { kbps: 512, label: "512 KB/s" },
  { kbps: 1024, label: "1 MB/s" },
  { kbps: 2048, label: "2 MB/s" },
  { kbps: 5120, label: "5 MB/s" },
  { kbps: 10240, label: "10 MB/s" },
] as const;

export const AFTER_DOWNLOAD_OPTIONS = [
  { id: "NONE", label: "Do nothing" },
  { id: "SOUND", label: "Play notification sound" },
  { id: "QUIT", label: "Quit application" },
  { id: "SLEEP", label: "Put computer to sleep" },
  { id: "SHUTDOWN", label: "Shut down computer" },
] as const;

export function getToolbarFormatSummary(settings: AppSettings): {
  primary: string;
  secondary: string;
} {
  if (settings.audioOnlyMode) {
    const fmt =
      AUDIO_FORMAT_OPTIONS.find((f) => f.id === settings.audioOutputFormat) ??
      AUDIO_FORMAT_OPTIONS[0];
    if (fmt.hasBitrate) {
      return {
        primary: fmt.short,
        secondary: `${settings.audioBitrate || 320} kbps`,
      };
    }
    return {
      primary: fmt.short,
      secondary: fmt.id === "FLAC" ? "Lossless" : fmt.id === "WAV" ? "PCM" : "Original",
    };
  }
  const vfmt =
    VIDEO_FORMAT_OPTIONS.find((f) => f.id === settings.videoOutputFormat) ??
    VIDEO_FORMAT_OPTIONS[0];
  const vq =
    VIDEO_QUALITY_OPTIONS.find((q) => q.id === settings.videoQuality) ?? VIDEO_QUALITY_OPTIONS[0];
  return {
    primary: vfmt.short,
    secondary: vq.short,
  };
}

/**
 * Splits YouTube titles like "Artist - Song Title (Official Video)" into { artist, title }
 * just like MediaHuman's automatic ID3 tag detector.
 */
export function parseArtistAndTitle(rawTitle: string, uploader: string): {
  artist: string;
  title: string;
} {
  const clean = rawTitle.trim();
  const sep = clean.match(/^(.{2,60}?)\s[-–—]\s(.{2,})$/);
  if (sep) {
    return {
      artist: sep[1].trim(),
      title: sep[2].trim(),
    };
  }
  return {
    artist: uploader.replace(/\s*-\s*Topic$/i, "").trim(),
    title: clean || "Untitled",
  };
}

/**
 * Resolves a video quality setting (e.g. "BEST", "8640", "4320", "P2160") into a max height.
 */
export function resolveTargetVideoHeight(videoQuality: string): number {
  const raw = (videoQuality || "BEST").trim().toUpperCase();
  if (raw === "BEST" || raw === "ORIGINAL" || raw === "MAX") {
    return Number.MAX_SAFE_INTEGER;
  }
  const preset = VIDEO_QUALITY_OPTIONS.find((q) => q.id === raw);
  if (preset) return preset.height;
  const digits = raw.replace(/^P/, "").replace(/P$/, "");
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 144 ? parsed : Number.MAX_SAFE_INTEGER;
}

/**
 * Picks the best matching DownloadOption from a video's available streams for the active mode & settings.
 */
export function pickOptionForMode(
  options: DownloadOption[],
  audioOnly: boolean,
  settings: AppSettings,
): DownloadOption | null {
  if (!options.length) return null;

  if (audioOnly) {
    const audioOpts = options.filter((o) => o.kind === "AUDIO");
    if (!audioOpts.length) return options[0];

    const wantFmt = (settings.audioOutputFormat || "MP3").toUpperCase();
    const wantBitrate = settings.audioBitrate || 320;

    if (wantFmt === "MP3") {
      const mp3s = audioOpts.filter((o) => o.ext === "mp3");
      if (mp3s.length) {
        return (
          mp3s.find((o) => o.bitrate === wantBitrate) ??
          mp3s.sort((a, b) => Math.abs(a.bitrate - wantBitrate) - Math.abs(b.bitrate - wantBitrate))[0]
        );
      }
    }
    if (wantFmt === "M4A") {
      const m4a = audioOpts.find((o) => o.ext === "m4a" && !o.extractAudio) ?? audioOpts.find((o) => o.ext === "m4a");
      if (m4a) return m4a;
    }
    if (wantFmt === "OPUS") {
      const op = audioOpts.find((o) => o.ext === "opus" || o.ext === "ogg" || o.ext === "webm");
      if (op) return op;
    }
    if (wantFmt === "FLAC") {
      const fl = audioOpts.find((o) => o.ext === "flac");
      if (fl) return fl;
    }
    if (wantFmt === "WAV") {
      const wv = audioOpts.find((o) => o.ext === "wav");
      if (wv) return wv;
    }
    return audioOpts[0];
  }

  const videoOpts = options.filter((o) => o.kind === "VIDEO" && !o.extractAudio);
  if (!videoOpts.length) return options[0];

  const targetH = resolveTargetVideoHeight(settings.videoQuality);

  const sorted = [...videoOpts].sort(
    (a, b) =>
      b.height - a.height ||
      (b.width || 0) - (a.width || 0) ||
      (b.fps || 0) - (a.fps || 0) ||
      b.bitrate - a.bitrate,
  );
  if (targetH >= Number.MAX_SAFE_INTEGER) {
    return sorted[0];
  }
  const atOrBelow = sorted.find((o) => o.height > 0 && o.height <= targetH);
  return atOrBelow ?? sorted[sorted.length - 1];
}

export function getResolutionBadge(opt: { height: number; width?: number }): string | null {
  const w = opt.width || 0;
  const h = opt.height || 0;
  const longSide = Math.max(w, h);
  const shortSide = w > 0 && h > 0 ? Math.min(w, h) : Math.max(w, h);
  if (shortSide >= 8640 || longSide >= 15000) return "16K";
  if (shortSide >= 6480 || longSide >= 11500) return "12K";
  if (shortSide >= 4320 || longSide >= 7200) return "8K";
  if (shortSide >= 3160 || longSide >= 5760) return "6K";
  if (shortSide >= 2880 || longSide >= 4800) return "5K";
  if (shortSide >= 2160 || longSide >= 3600) return "4K";
  if (shortSide >= 1440 || longSide >= 2400) return "2K";
  if (shortSide >= 720 || longSide >= 1200) return "HD";
  return null;
}

export function formatQualityShort(opt: DownloadOption): string {
  if (opt.kind === "AUDIO") {
    const ext = opt.ext.toUpperCase();
    if (opt.bitrate > 0) return `${ext} ${opt.bitrate}k`;
    if (ext === "FLAC") return "FLAC";
    if (ext === "WAV") return "WAV";
    return ext;
  }
  const badge = getResolutionBadge(opt);
  if (opt.height > 0) {
    if (badge && badge !== "HD") return `${opt.height}p ${badge}`;
    return `${opt.height}p`;
  }
  return badge || "Video";
}

export function applyFilenameTemplate(
  item: QueueItem,
  settings: AppSettings,
  qualityLabel: string,
): string {
  const tpl = item.audioOnly
    ? settings.audioFilenameTemplate || "{Artist} - {Title}"
    : settings.videoFilenameTemplate || "{Title}";

  const numStr =
    item.trackNumber != null && item.trackNumber > 0
      ? String(item.trackNumber).padStart(2, "0")
      : "";

  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  let result = tpl
    .replace(/\{Title\}/gi, item.title || "Untitled")
    .replace(/\{Artist\}/gi, item.artist || item.details?.item.uploader || "Unknown")
    .replace(/\{Uploader\}/gi, item.details?.item.uploader || item.artist || "Unknown")
    .replace(/\{Album\}/gi, item.album || "")
    .replace(/\{Year\}/gi, item.year || "")
    .replace(/\{Number\}/gi, numStr)
    .replace(/\{Quality\}/gi, qualityLabel || "")
    .replace(/\{DownloadedQuality\}/gi, qualityLabel || "")
    .replace(/\{PlaylistTitle\}/gi, item.playlistTitle || "")
    .replace(/\{DownloadDate\}/gi, dateStr);

  // Clean up dangling separators when optional fields were empty
  result = result
    .replace(/^\s*[-–—]\s*/, "")
    .replace(/\s*[-–—]\s*$/, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (settings.addTrackNumber && numStr && !tpl.toLowerCase().includes("{number}")) {
    result = `${numStr} - ${result}`;
  }

  return result || item.title || "video";
}

export function formatEta(remainingBytes: number, speedBps: number): string {
  if (!Number.isFinite(remainingBytes) || !Number.isFinite(speedBps) || speedBps <= 0 || remainingBytes <= 0) {
    return "";
  }
  const secs = Math.ceil(remainingBytes / speedBps);
  if (secs < 60) return `${secs}s left`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m < 60) return `${m}m ${String(s).padStart(2, "0")}s left`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m left`;
}

export function formatRelativeTime(timestampMs: number): string {
  if (!timestampMs) return "Never";
  const diff = Date.now() - timestampMs;
  if (diff < 60_000) return "Just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}

export function playCompletionSound(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 880]; // D5 -> A5 pleasant desktop chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.13;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  } catch {
    // ignore Web Audio failure
  }
}

export function exportHistoryToCsv(tasks: DownloadTask[]): string {
  const esc = (s: string) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const header = ["Title", "URL", "Quality", "Format", "SizeBytes", "DurationSec", "CompletedAt", "FilePath"].join(",");
  const rows = tasks.map((t) =>
    [
      esc(t.title),
      esc(t.pageUrl || t.url || ""),
      esc(t.quality || ""),
      esc(t.contentType),
      t.totalBytes,
      t.durationSec,
      esc(t.completedAt ? new Date(t.completedAt).toISOString() : ""),
      esc(t.filePath),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
