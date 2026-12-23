import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl as openExternalUrl } from "@tauri-apps/plugin-opener";
import { api, classifyLink, normalizeUrl, urlHost } from "../api";
import {
  ACCENT_SPECS,
  type AppSettings,
  type BatchProgress,
  type DownloadTask,
  type MediaItem,
  type Route,
} from "../types";

export interface PlaybackItem {
  key: string;
  historyKey?: string;
  downloadId?: number;
  title: string;
  subtitle: string;
  artwork: string | null;
  isVideo: boolean;
  /** Direct local proxy URL for video (or audio-only when isVideo = false) */
  src: string;
  /** Optional separate audio stream URL (for HD YouTube video+audio sync) */
  audioSrc?: string | null;
  startMs?: number;
}

export interface MusicQueueState {
  items: MediaItem[];
  index: number;
  isMusic: boolean;
}

export interface SheetRequest {
  url: string;
  preview?: Partial<MediaItem>;
}

export interface BulkSheetRequest {
  initialText?: string;
  initialName?: string;
  jobId?: number;
  playlistUrl?: string;
}

interface ToastMsg {
  id: number;
  text: string;
}

interface AppContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  isDark: boolean;

  // Navigation
  route: Route;
  canGoBack: boolean;
  homeTab: number;
  setHomeTab: (tab: number) => void;
  navigate: (route: Route) => void;
  replace: (route: Route) => void;
  back: () => boolean;
  selectRootTab: (tab: "home" | "library" | "settings") => void;
  openUrl: (raw: string) => void;
  downloadUrl: (raw: string) => void;
  openItem: (item: MediaItem) => void;
  openExternal: (url: string, withHint?: boolean) => void;

  // Toast
  toast: ToastMsg | null;
  showToast: (text: string, durationMs?: number) => void;

  // Download sheet
  sheet: SheetRequest | null;
  openSheet: (url: string, preview?: Partial<MediaItem>) => void;
  closeSheet: () => void;

  // Bulk download bottom sheet
  bulkSheet: BulkSheetRequest | null;
  openBulkSheet: (req?: BulkSheetRequest) => void;
  closeBulkSheet: () => void;

  // Downloads & speeds
  downloads: DownloadTask[];
  speeds: Record<number, number>;
  refreshDownloads: () => Promise<void>;
  batchProgress: BatchProgress;

  // Global Media Player (single persistent HTML5 video/audio engine)
  nowPlaying: PlaybackItem | null;
  playing: boolean;
  buffering: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  speed: number;
  ended: boolean;
  playerError: string | null;
  fullscreen: boolean;
  setFullscreen: (on: boolean) => Promise<void>;
  playMedia: (item: PlaybackItem) => void;
  playLocalTask: (task: DownloadTask) => Promise<void>;
  playMusicQueue: (songs: MediaItem[], index: number) => Promise<void>;
  videoQueue: { name: string; items: MediaItem[] } | null;
  setVideoQueue: (q: { name: string; items: MediaItem[] } | null) => void;
  musicQueue: MusicQueueState | null;
  nextTrack: () => void;
  prevTrack: () => void;
  togglePlay: () => void;
  seekTo: (ms: number) => void;
  seekBy: (deltaMs: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  setSpeed: (s: number) => void;
  stopPlayer: () => void;
  videoHostRef: React.MutableRefObject<HTMLDivElement | null>;
  attachVideoHost: (el: HTMLDivElement | null) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  themeMode: "SYSTEM",
  accent: "MINT",
  amoled: false,
  downloadDir: "",
  maxTasks: 4,
  speedLimitKbps: 0,
  defaultQuality: "ASK",
  saveSubtitles: true,
  autoSubtitles: true,
  playHistory: true,
  resumePlayback: true,
  playbackSpeed: 1,
  seekStepSec: 10,
  videoEndMode: "REPEAT_ONE",
  autoplayNext: true,
  sponsorBlock: true,
  showTrending: false,
  contentRegion: "",
};

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = useState(() =>
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true,
  );
  const [stack, setStack] = useState<Route[]>([{ name: "home" }]);
  const [homeTab, setHomeTab] = useState(0);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [sheet, setSheet] = useState<SheetRequest | null>(null);
  const [bulkSheet, setBulkSheet] = useState<BulkSheetRequest | null>(null);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [speeds, setSpeeds] = useState<Record<number, number>>({});
  const [batchProgress, setBatchProgress] = useState<BatchProgress>({
    total: 0,
    added: 0,
    failed: 0,
    running: false,
  });

  // Global Player state
  const [nowPlaying, setNowPlaying] = useState<PlaybackItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeedState] = useState(1);
  const [ended, setEnded] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [fullscreen, setFullscreenState] = useState(false);
  const [videoQueue, setVideoQueue] = useState<{ name: string; items: MediaItem[] } | null>(null);
  const [musicQueue, setMusicQueue] = useState<MusicQueueState | null>(null);

  // Persistent off-DOM/re-parented <video> and synced <audio> elements for seamless playback across routes!
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const videoHostRef = useRef<HTMLDivElement | null>(null);
  const nowPlayingRef = useRef<PlaybackItem | null>(null);
  nowPlayingRef.current = nowPlaying;
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;

  const isDark =
    settings.themeMode === "DARK" || (settings.themeMode === "SYSTEM" && systemDark);

  // Track system dark mode
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Apply QuickTube Theme CSS variables
  useEffect(() => {
    const root = document.documentElement;
    const spec = ACCENT_SPECS[settings.accent] ?? ACCENT_SPECS.MINT;
    const primary = isDark ? spec.dark : spec.light;
    const amoled = isDark && settings.amoled;

    root.style.setProperty("--primary", primary);
    root.style.setProperty("--secondary", spec.partner);
    root.style.setProperty("--brand-gradient", `linear-gradient(135deg, ${primary}, ${spec.partner})`);
    root.style.setProperty("--on-primary", isDark ? "#0B0F14" : "#FFFFFF");

    if (isDark) {
      root.style.setProperty("--bg", amoled ? "#000000" : "#0C0F14");
      root.style.setProperty("--on-bg", "#EDF1F5");
      root.style.setProperty("--on-surface-variant", "#98A2AE");
      root.style.setProperty("--surface-lowest", amoled ? "#000000" : "#090B0F");
      root.style.setProperty("--surface-low", amoled ? "#0A0B0D" : "#12161C");
      root.style.setProperty("--surface", amoled ? "#101214" : "#161B22");
      root.style.setProperty("--surface-high", amoled ? "#16181B" : "#1D232B");
      root.style.setProperty("--surface-highest", amoled ? "#1E2024" : "#252C35");
      root.style.setProperty("--outline", "#3A434F");
      root.style.setProperty("--outline-variant", "#262D36");
      root.style.setProperty("--primary-container", `${primary}29`);
      root.style.setProperty("--on-primary-container", "#EDF1F5");
      root.style.setProperty("--error", "#FF6B6B");
    } else {
      root.style.setProperty("--bg", "#F7F8FA");
      root.style.setProperty("--on-bg", "#12161B");
      root.style.setProperty("--on-surface-variant", "#5D6873");
      root.style.setProperty("--surface-lowest", "#FFFFFF");
      root.style.setProperty("--surface-low", "#F2F4F7");
      root.style.setProperty("--surface", "#EDF0F3");
      root.style.setProperty("--surface-high", "#E7EBEF");
      root.style.setProperty("--surface-highest", "#E0E5EA");
      root.style.setProperty("--outline", "#C6CDD5");
      root.style.setProperty("--outline-variant", "#E1E6EB");
      root.style.setProperty("--primary-container", `${primary}20`);
      root.style.setProperty("--on-primary-container", "#12161B");
      root.style.setProperty("--error", "#D93F3F");
    }
  }, [isDark, settings.accent, settings.amoled]);

  // Initial load & Tauri event listeners
  const refreshDownloads = useCallback(async () => {
    try {
      const list = await api.listDownloads();
      setDownloads(list);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      setSpeedState(s.playbackSpeed || 1);
    });
    refreshDownloads();
    api.getBatchProgress().then(setBatchProgress).catch(() => {});

    const unlistenPromise = Promise.all([
      listen("downloads-updated", () => {
        refreshDownloads();
      }),
      listen<Record<number, number>>("download-speeds", (e) => {
        setSpeeds(e.payload || {});
      }),
      listen<BatchProgress>("batch-progress", (e) => {
        setBatchProgress(e.payload);
      }),
    ]);

    return () => {
      unlistenPromise.then((fns) => fns.forEach((f) => f()));
    };
  }, [refreshDownloads]);

  const showToast = useCallback((text: string, durationMs = 2800) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text });
    toastTimer.current = window.setTimeout(() => setToast(null), durationMs);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      api.saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  // Navigation helpers
  const route = stack[stack.length - 1];
  const canGoBack = stack.length > 1;

  const navigate = useCallback((next: Route) => {
    setStack((prev) => [...prev, next]);
  }, []);

  const replace = useCallback((next: Route) => {
    setStack((prev) => [...prev.slice(0, -1), next]);
  }, []);

  const back = useCallback(() => {
    let popped = false;
    setStack((prev) => {
      if (prev.length > 1) {
        popped = true;
        return prev.slice(0, -1);
      }
      return prev;
    });
    return popped;
  }, []);

  const selectRootTab = useCallback((tab: "home" | "library" | "settings") => {
    if (tab === "home") {
      setStack([{ name: "home" }]);
    } else {
      setStack([{ name: "home" }, { name: tab }]);
    }
  }, []);

  const openSheet = useCallback((url: string, preview?: Partial<MediaItem>) => {
    setSheet({ url, preview });
  }, []);

  const closeSheet = useCallback(() => setSheet(null), []);

  const openBulkSheet = useCallback((req?: BulkSheetRequest) => {
    setBulkSheet(req ?? {});
  }, []);

  const closeBulkSheet = useCallback(() => setBulkSheet(null), []);

  const openExternal = useCallback(
    (url: string, withHint = false) => {
      openExternalUrl(url).catch(() => {});
      if (withHint) {
        showToast("Opened in your browser. Copy a video's link there and paste it here", 4200);
      }
    },
    [showToast],
  );

  const openUrl = useCallback(
    (raw: string) => {
      if (raw === "quicktube://youtube") {
        setHomeTab(1);
        selectRootTab("home");
        return;
      }
      const url = normalizeUrl(raw);
      const kind = classifyLink(url);
      if (kind === "VIDEO") navigate({ name: "video", url });
      else if (kind === "PLAYLIST") navigate({ name: "playlist", url });
      else if (kind === "CHANNEL") navigate({ name: "channel", url });
      else {
        // Check if it looks like a specific media post vs homepage
        try {
          const parsed = new URL(url);
          if (parsed.pathname && parsed.pathname !== "/" && parsed.pathname.length > 3) {
            openSheet(url);
          } else {
            openExternal(url, true);
          }
        } catch {
          openSheet(url);
        }
      }
    },
    [navigate, openExternal, openSheet, selectRootTab],
  );

  const downloadUrl = useCallback(
    (raw: string) => {
      const url = normalizeUrl(raw);
      const kind = classifyLink(url);
      if (kind === "PLAYLIST") {
        setBulkSheet({ playlistUrl: url });
        return;
      }
      if (kind === "VIDEO") {
        navigate({ name: "video", url });
        openSheet(url);
        return;
      }
      try {
        const parsed = new URL(url);
        if (!parsed.pathname || parsed.pathname === "/") {
          const host = urlHost(url) || "a site";
          showToast(
            `That's ${host}'s home page, not one video. Open the video or post, copy its link and paste it here`,
            4200,
          );
          return;
        }
      } catch {
        // fall through
      }
      openSheet(url);
    },
    [navigate, openSheet, showToast],
  );

  const openItem = useCallback(
    (item: MediaItem) => {
      if (item.kind === "CHANNEL") navigate({ name: "channel", url: item.url });
      else if (item.kind === "PLAYLIST") navigate({ name: "playlist", url: item.url });
      else navigate({ name: "video", url: item.url, title: item.title, thumbnail: item.thumbnail });
    },
    [navigate],
  );

  // ---------------- Persistent Hardware-Accelerated Media Engine ----------------

  const saveProgress = useCallback(() => {
    const cur = nowPlayingRef.current;
    const v = videoElRef.current;
    if (!cur || !v) return;
    const posMs = Math.floor((v.currentTime || 0) * 1000);
    const durMs = Math.floor((v.duration || 0) * 1000);
    if (cur.downloadId && posMs > 0) {
      api.saveDownloadPosition(cur.downloadId, posMs).catch(() => {});
    }
    if (cur.historyKey && settingsRef.current.playHistory && durMs > 0) {
      api
        .upsertPlayHistory({
          key: cur.historyKey,
          title: cur.title,
          positionMs: posMs,
          durationMs: durMs,
          openedAt: Date.now(),
          thumbnail: cur.artwork,
          uploader: cur.subtitle || null,
        })
        .catch(() => {});
    }
  }, []);

  // Create persistent media elements once
  useEffect(() => {
    const v = document.createElement("video");
    v.playsInline = true;
    v.preload = "auto";
    v.className = "w-full h-full object-contain bg-black";
    const a = document.createElement("audio");
    a.preload = "auto";
    videoElRef.current = v;
    audioElRef.current = a;

    const syncAudioToVideo = () => {
      if (!a.src) return;
      const diff = Math.abs(a.currentTime - v.currentTime);
      if (diff > 0.25) {
        a.currentTime = v.currentTime;
      }
    };

    const onPlay = () => {
      setPlaying(true);
      setEnded(false);
      setPlayerError(null);
      if (a.src) {
        syncAudioToVideo();
        a.playbackRate = v.playbackRate;
        a.play().catch(() => {});
      }
    };
    const onPause = () => {
      setPlaying(false);
      if (a.src) a.pause();
      saveProgress();
    };
    const onWaiting = () => {
      setBuffering(true);
      if (a.src) a.pause();
    };
    const onPlaying = () => {
      setBuffering(false);
      if (a.src) {
        syncAudioToVideo();
        a.play().catch(() => {});
      }
    };
    const onTimeUpdate = () => {
      setPositionMs(Math.floor((v.currentTime || 0) * 1000));
      if (Number.isFinite(v.duration)) {
        setDurationMs(Math.floor(v.duration * 1000));
      }
      if (a.src && !v.paused && Math.abs(a.currentTime - v.currentTime) > 0.35) {
        a.currentTime = v.currentTime;
      }
    };
    const onLoadedMeta = () => {
      if (Number.isFinite(v.duration)) {
        setDurationMs(Math.floor(v.duration * 1000));
      }
    };
    const onSeeked = () => {
      if (a.src) {
        a.currentTime = v.currentTime;
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setEnded(true);
      if (a.src) a.pause();
      saveProgress();
    };
    const onError = () => {
      setBuffering(false);
      setPlaying(false);
      if (v.src) {
        setPlayerError("Couldn't play this media stream. Try switching quality or downloading it.");
      }
    };

    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("waiting", onWaiting);
    v.addEventListener("playing", onPlaying);
    v.addEventListener("canplay", () => setBuffering(false));
    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("loadedmetadata", onLoadedMeta);
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("ended", onEnded);
    v.addEventListener("error", onError);

    const saveInterval = window.setInterval(() => {
      if (!v.paused) saveProgress();
    }, 5000);

    return () => {
      window.clearInterval(saveInterval);
      v.pause();
      a.pause();
    };
  }, [saveProgress]);

  const attachVideoHost = useCallback((el: HTMLDivElement | null) => {
    videoHostRef.current = el;
    const v = videoElRef.current;
    if (!v) return;
    if (el && v.parentElement !== el) {
      el.innerHTML = "";
      el.appendChild(v);
    }
  }, []);

  const playMedia = useCallback(
    (item: PlaybackItem) => {
      saveProgress();
      const v = videoElRef.current;
      const a = audioElRef.current;
      if (!v || !a) return;

      setNowPlaying(item);
      setEnded(false);
      setPlayerError(null);
      setBuffering(true);
      setPositionMs(item.startMs ?? 0);
      setDurationMs(0);

      v.pause();
      a.pause();

      v.src = item.src;
      v.playbackRate = speed;
      if (item.audioSrc) {
        v.muted = true; // Separate audio element plays sound
        a.src = item.audioSrc;
        a.volume = muted ? 0 : volume;
        a.muted = muted;
        a.playbackRate = speed;
      } else {
        a.removeAttribute("src");
        a.load();
        v.muted = muted;
        v.volume = volume;
      }

      if (item.startMs && item.startMs > 0) {
        v.currentTime = item.startMs / 1000;
        if (item.audioSrc) a.currentTime = item.startMs / 1000;
      }

      v.play().catch((err) => {
        setBuffering(false);
        setPlayerError(err?.message || "Playback blocked");
      });
    },
    [muted, saveProgress, speed, volume],
  );

  const playLocalTask = useCallback(
    async (task: DownloadTask) => {
      const streamUrl = await api.localFileStreamUrl(task.filePath);
      setMusicQueue(null);
      playMedia({
        key: task.filePath,
        historyKey: task.filePath,
        downloadId: task.id,
        title: task.title,
        subtitle: task.quality || task.sourceHost || "",
        artwork: task.thumbnail,
        isVideo: task.contentType === "VIDEO",
        src: streamUrl,
        audioSrc: null,
        startMs: settingsRef.current.resumePlayback ? task.lastPlayedPositionMs : 0,
      });
      navigate({ name: "player" });
    },
    [navigate, playMedia],
  );

  const loadMusicTrack = useCallback(
    async (songs: MediaItem[], idx: number) => {
      const song = songs[idx];
      if (!song) return;
      setMusicQueue({ items: songs, index: idx, isMusic: true });
      setBuffering(true);
      setNowPlaying({
        key: song.url,
        historyKey: `music:${song.url}`,
        title: song.title,
        subtitle: song.uploader,
        artwork: song.thumbnail,
        isVideo: false,
        src: "",
      });
      try {
        const details = await api.getVideoDetails(song.url, false);
        const audioUrl = details.audioPlaybackUrl || details.playbackUrl;
        if (!audioUrl) throw new Error("No audio stream found");
        const proxied = await api.registerStreamUrl(audioUrl, details.headers, "audio/mp4");
        playMedia({
          key: song.url,
          historyKey: `music:${song.url}`,
          title: details.item.title || song.title,
          subtitle: details.item.uploader || song.uploader,
          artwork: details.item.thumbnail || song.thumbnail,
          isVideo: false,
          src: proxied,
          audioSrc: null,
        });
      } catch (e: unknown) {
        setBuffering(false);
        setPlayerError(String(e));
        showToast("Couldn't play that song");
      }
    },
    [playMedia, showToast],
  );

  const playMusicQueue = useCallback(
    async (songs: MediaItem[], index: number) => {
      navigate({ name: "player" });
      await loadMusicTrack(songs, index);
    },
    [loadMusicTrack, navigate],
  );

  const nextTrack = useCallback(() => {
    if (!musicQueue || musicQueue.items.length === 0) return;
    const nextIdx = (musicQueue.index + 1) % musicQueue.items.length;
    loadMusicTrack(musicQueue.items, nextIdx);
  }, [loadMusicTrack, musicQueue]);

  const prevTrack = useCallback(() => {
    if (!musicQueue || musicQueue.items.length === 0) return;
    const prevIdx = (musicQueue.index - 1 + musicQueue.items.length) % musicQueue.items.length;
    loadMusicTrack(musicQueue.items, prevIdx);
  }, [loadMusicTrack, musicQueue]);

  // Auto-advance music queue on track end
  useEffect(() => {
    if (ended && musicQueue && nowPlaying && !nowPlaying.isVideo) {
      if (musicQueue.index + 1 < musicQueue.items.length) {
        loadMusicTrack(musicQueue.items, musicQueue.index + 1);
      }
    }
  }, [ended, loadMusicTrack, musicQueue, nowPlaying]);

  const togglePlay = useCallback(() => {
    const v = videoElRef.current;
    if (!v || !v.src) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, []);

  const seekTo = useCallback((ms: number) => {
    const v = videoElRef.current;
    const a = audioElRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min(ms / 1000, Number.isFinite(v.duration) ? v.duration : ms / 1000));
    v.currentTime = clamped;
    if (a && a.src) a.currentTime = clamped;
    setPositionMs(Math.floor(clamped * 1000));
  }, []);

  const seekBy = useCallback(
    (deltaMs: number) => {
      const v = videoElRef.current;
      if (!v) return;
      seekTo(v.currentTime * 1000 + deltaMs);
    },
    [seekTo],
  );

  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    setMuted(clamped === 0);
    const v = videoElRef.current;
    const a = audioElRef.current;
    if (a && a.src) {
      a.volume = clamped;
      a.muted = clamped === 0;
    } else if (v) {
      v.volume = clamped;
      v.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      const v = videoElRef.current;
      const a = audioElRef.current;
      if (a && a.src) a.muted = next;
      else if (v) v.muted = next;
      return next;
    });
  }, []);

  const setSpeed = useCallback((s: number) => {
    setSpeedState(s);
    const v = videoElRef.current;
    const a = audioElRef.current;
    if (v) v.playbackRate = s;
    if (a && a.src) a.playbackRate = s;
  }, []);

  const stopPlayer = useCallback(() => {
    saveProgress();
    const v = videoElRef.current;
    const a = audioElRef.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    setNowPlaying(null);
    setPlaying(false);
    setBuffering(false);
    setPositionMs(0);
    setDurationMs(0);
    setMusicQueue(null);
  }, [saveProgress]);

  const setFullscreen = useCallback(async (on: boolean) => {
    setFullscreenState(on);
    try {
      await getCurrentWindow().setFullscreen(on);
    } catch {
      // ignore outside Tauri
    }
  }, []);

  // Global desktop keyboard shortcuts: Esc (exit fullscreen / close sheet / back), F11 (fullscreen), Ctrl+L (search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        setFullscreen(!fullscreen);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setStack([{ name: "home" }]);
        return;
      }
      if (e.key === "Escape") {
        if (fullscreen) {
          e.preventDefault();
          setFullscreen(false);
        } else if (sheet) {
          e.preventDefault();
          setSheet(null);
        } else if (bulkSheet) {
          e.preventDefault();
          setBulkSheet(null);
        } else if (canGoBack) {
          e.preventDefault();
          back();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [back, bulkSheet, canGoBack, fullscreen, navigate, setFullscreen, sheet]);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      updateSettings,
      isDark,
      route,
      canGoBack,
      homeTab,
      setHomeTab,
      navigate,
      replace,
      back,
      selectRootTab,
      openUrl,
      downloadUrl,
      openItem,
      openExternal,
      toast,
      showToast,
      sheet,
      openSheet,
      closeSheet,
      bulkSheet,
      openBulkSheet,
      closeBulkSheet,
      downloads,
      speeds,
      refreshDownloads,
      batchProgress,
      nowPlaying,
      playing,
      buffering,
      positionMs,
      durationMs,
      volume,
      muted,
      speed,
      ended,
      playerError,
      fullscreen,
      setFullscreen,
      playMedia,
      playLocalTask,
      playMusicQueue,
      videoQueue,
      setVideoQueue,
      musicQueue,
      nextTrack,
      prevTrack,
      togglePlay,
      seekTo,
      seekBy,
      setVolume,
      toggleMute,
      setSpeed,
      stopPlayer,
      videoHostRef,
      attachVideoHost,
    }),
    [
      settings,
      updateSettings,
      isDark,
      route,
      canGoBack,
      homeTab,
      navigate,
      replace,
      back,
      selectRootTab,
      openUrl,
      downloadUrl,
      openItem,
      openExternal,
      toast,
      showToast,
      sheet,
      openSheet,
      closeSheet,
      bulkSheet,
      openBulkSheet,
      closeBulkSheet,
      downloads,
      speeds,
      refreshDownloads,
      batchProgress,
      nowPlaying,
      playing,
      buffering,
      positionMs,
      durationMs,
      volume,
      muted,
      speed,
      ended,
      playerError,
      fullscreen,
      setFullscreen,
      playMedia,
      playLocalTask,
      playMusicQueue,
      videoQueue,
      musicQueue,
      nextTrack,
      prevTrack,
      togglePlay,
      seekTo,
      seekBy,
      setVolume,
      toggleMute,
      setSpeed,
      stopPlayer,
      attachVideoHost,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
