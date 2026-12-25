import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { openUrl as openExternalUrl } from "@tauri-apps/plugin-opener";
import {
  api,
  classifyLink,
  extractPlaylistId,
  extractUrls,
  isSupportedDownloadHost,
  isYouTubePlaylistUrl,
  normalizeUrl,
  urlHost,
} from "../api";
import type {
  AfterDownloadAction,
  AppSettings,
  DownloadOption,
  DownloadRequest,
  DownloadTask,
  MediaItem,
  QueueFilterTab,
  QueueItem,
  QueueItemState,
  ToolsStatus,
  TrackedSource,
  TrackedSourceInput,
} from "../types";
import {
  applyFilenameTemplate,
  AUDIO_FORMAT_OPTIONS,
  DEFAULT_APP_SETTINGS,
  formatQualityShort,
  isTauriRuntime,
  parseArtistAndTitle,
  pickOptionForMode,
  playCompletionSound,
  VIDEO_FORMAT_OPTIONS,
} from "../utils/mediahuman";

export interface PlayerMedia {
  title: string;
  filePath: string;
  isVideo: boolean;
  artwork: string | null;
}

export type ActiveModal =
  | null
  | { type: "preferences"; tab?: string }
  | { type: "format" }
  | { type: "tracking" }
  | { type: "multipleLinks" }
  | { type: "history" }
  | { type: "tags"; uid: string }
  | { type: "clip"; uid: string }
  | { type: "search"; initialQuery?: string }
  | { type: "playlistPicker"; url: string; isChannel?: boolean }
  | { type: "about" };

interface ToastState {
  id: number;
  text: string;
  kind?: "info" | "success" | "error";
}

interface PendingAfterAction {
  action: AfterDownloadAction;
  secondsLeft: number;
}

interface AddUrlOptions {
  expandPlaylist?: boolean;
  audioOnly?: boolean;
  subfolder?: string | null;
  playlistTitle?: string | null;
  fromPlaylist?: boolean;
  trackNumber?: number | null;
  preview?: Partial<MediaItem>;
}

interface DownloaderContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  isDark: boolean;
  tools: ToolsStatus | null;
  refreshTools: () => Promise<void>;

  // Queue & selection
  items: QueueItem[];
  filteredItems: QueueItem[];
  counts: Record<QueueFilterTab, number>;
  filterTab: QueueFilterTab;
  setFilterTab: (tab: QueueFilterTab) => void;
  searchFilter: string;
  setSearchFilter: (q: string) => void;
  selectedUids: Set<string>;
  selectRow: (uid: string, opts?: { ctrl?: boolean; shift?: boolean }) => void;
  selectAllVisible: () => void;
  clearSelection: () => void;

  // Adding links
  addUrls: (urls: string[], opts?: AddUrlOptions) => Promise<void>;
  pasteFromClipboard: (expandPlaylist?: boolean) => Promise<void>;
  expandPlaylistForItem: (uid: string) => Promise<void>;
  splitItemByChapters: (uid: string) => void;

  // Item actions
  selectItemOption: (uid: string, optionId: string) => void;
  toggleItemAudioOnly: (uid: string) => void;
  setGlobalAudioOnly: (audioOnly: boolean) => void;
  updateItemMeta: (
    uid: string,
    patch: Partial<Pick<QueueItem, "title" | "artist" | "album" | "year" | "trackNumber" | "thumbnail">>,
  ) => void;
  setItemClip: (uid: string, startMs: number, endMs: number) => void;
  startItem: (uid: string, force?: boolean) => Promise<void>;
  pauseItem: (uid: string) => Promise<void>;
  resumeItem: (uid: string) => Promise<void>;
  resetItem: (uid: string) => Promise<void>;
  removeItems: (uids: string[], deleteFile?: boolean) => Promise<void>;
  retryItemResolve: (uid: string) => Promise<void>;

  // Global queue actions
  startAll: () => Promise<void>;
  pauseAll: () => Promise<void>;
  stopWaiting: () => Promise<void>;
  clearList: (mode: "completed" | "existing" | "failed" | "selected" | "all") => Promise<void>;

  // Utilities
  playerMedia: PlayerMedia | null;
  openFileInPlayer: (item: PlayerMedia) => void;
  closePlayer: () => void;
  locateFile: (path: string) => Promise<void>;
  openSystemFile: (path: string) => Promise<void>;
  openInBrowser: (url: string) => void;
  copyText: (text: string, label?: string) => Promise<void>;

  // Tracking
  trackedSources: TrackedSource[];
  trackingChecking: boolean;
  totalTrackedNew: number;
  refreshTrackedSources: () => Promise<void>;
  addTrackedSource: (input: TrackedSourceInput) => Promise<TrackedSource>;
  updateTrackedSource: (
    id: number,
    autoAdd: boolean,
    saveAsAudio: boolean,
    subfolder: string,
    intervalMin: number,
  ) => Promise<void>;
  deleteTrackedSource: (id: number) => Promise<void>;
  checkTrackedSource: (id: number) => Promise<TrackedSource | null>;
  checkAllTrackedSources: () => Promise<void>;
  addTrackedNewToQueue: (sourceId?: number) => Promise<void>;

  // Aggregates & modals
  totalSpeedBps: number;
  activeCount: number;
  modal: ActiveModal;
  setModal: (m: ActiveModal) => void;
  toast: ToastState | null;
  showToast: (text: string, kind?: "info" | "success" | "error", durationMs?: number) => void;
  pendingAfterAction: PendingAfterAction | null;
  cancelAfterAction: () => void;
}

const DownloaderContext = createContext<DownloaderContextValue | null>(null);

const LOCAL_SETTINGS_KEY = "qt_mh_settings_v1";
let uidCounter = 1;
const nextUid = () => `q-${Date.now()}-${uidCounter++}`;

function mapTaskStatus(status: DownloadTask["status"]): QueueItemState {
  switch (status) {
    case "QUEUED":
    case "WAITING_NETWORK":
      return "QUEUED";
    case "RUNNING":
      return "DOWNLOADING";
    case "MERGING":
      return "MERGING";
    case "PAUSED":
      return "PAUSED";
    case "COMPLETED":
      return "COMPLETED";
    case "FAILED":
      return "FAILED";
    default:
      return "READY";
  }
}

function taskToQueueItem(task: DownloadTask): QueueItem {
  const isAudio = task.contentType === "AUDIO" || task.extractAudio;
  const artist = task.headers?.["x-qt-tag-artist"] || "";
  const album = task.headers?.["x-qt-tag-album"] || "";
  const year = task.headers?.["x-qt-tag-year"] || "";
  const trackRaw = task.headers?.["x-qt-tag-track"];
  const trackNumber = trackRaw ? parseInt(trackRaw, 10) || null : null;
  const total = Math.max(0, task.totalBytes) + Math.max(0, task.audioTotalBytes);
  const done = Math.max(0, task.downloadedBytes) + Math.max(0, task.audioDownloadedBytes);

  return {
    uid: `task-${task.id}`,
    url: task.pageUrl || task.url || "",
    sourceHost: task.sourceHost || urlHost(task.pageUrl || task.url) || "local",
    state: mapTaskStatus(task.status),
    title: task.title,
    artist,
    album,
    year,
    trackNumber,
    thumbnail: task.thumbnail,
    durationSec: task.durationSec,
    audioOnly: isAudio,
    selectedOptionId: null,
    details: null,
    error: task.error,
    playlistId: null,
    playlistUrl: null,
    playlistTitle: null,
    fromPlaylist: false,
    chapterIndex: null,
    chapterTotal: null,
    clipStartMs: task.clipStartMs,
    clipEndMs: task.clipEndMs,
    subfolder: null,
    taskId: task.id,
    existingFilePath: null,
    filePath: task.filePath,
    qualityLabel: task.quality,
    totalBytes: total > 0 ? total : task.totalBytes,
    downloadedBytes: done,
    speedBps: task.speedBps || 0,
    createdAt: task.createdAt,
  };
}

export const DownloaderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_SETTINGS_KEY);
      if (saved) return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_APP_SETTINGS;
  });

  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false,
  );
  const [tools, setTools] = useState<ToolsStatus | null>(null);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [filterTab, setFilterTab] = useState<QueueFilterTab>("ALL");
  const [searchFilter, setSearchFilter] = useState("");
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const lastClickedUidRef = useRef<string | null>(null);

  const [trackedSources, setTrackedSources] = useState<TrackedSource[]>([]);
  const [trackingChecking, setTrackingChecking] = useState(false);

  const [modal, setModal] = useState<ActiveModal>(null);
  const [playerMedia, setPlayerMedia] = useState<PlayerMedia | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [pendingAfterAction, setPendingAfterAction] = useState<PendingAfterAction | null>(null);

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const itemsRef = useRef<QueueItem[]>(items);
  itemsRef.current = items;
  const hiddenTaskIdsRef = useRef<Set<number>>(new Set());
  const lastClipboardRef = useRef<string>("");
  const wasActiveRef = useRef<boolean>(false);

  const isDark =
    settings.themeMode === "DARK" || (settings.themeMode === "SYSTEM" && systemDark);

  // Sync system dark mode
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Apply data-theme attribute for MediaHuman CSS variables
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  }, [isDark]);

  const showToast = useCallback(
    (text: string, kind: "info" | "success" | "error" = "info", durationMs = 2800) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), text, kind });
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
    },
    [],
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const nextSnapshot = { ...settingsRef.current, ...patch };
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (isTauriRuntime()) {
        api.saveSettings(next).catch(() => {});
      }
      return next;
    });

    if (patch.videoQuality !== undefined) {
      setItems((prev) =>
        prev.map((it) => {
          if (it.state !== "READY" || it.audioOnly || !it.details) return it;
          const nextOpt = pickOptionForMode(it.details.options, false, nextSnapshot);
          if (!nextOpt) return it;
          return {
            ...it,
            selectedOptionId: nextOpt.id,
            qualityLabel: formatQualityShort(nextOpt),
            totalBytes:
              Math.max(0, nextOpt.sizeBytes) + Math.max(0, nextOpt.audioSizeBytes),
          };
        }),
      );
    }
  }, []);

  const refreshTools = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const st = await api.getToolsStatus();
      setTools(st);
    } catch {
      // ignore
    }
  }, []);

  const refreshTrackedSources = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await api.listTrackedSources();
      setTrackedSources(list);
    } catch {
      // ignore
    }
  }, []);

  // Merge backend DownloadTask updates into unified MediaHuman queue
  const syncTasksFromBackend = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const tasks = await api.listDownloads();
      const taskMap = new Map<number, DownloadTask>();
      for (const t of tasks) {
        if (!hiddenTaskIdsRef.current.has(t.id)) {
          taskMap.set(t.id, t);
        }
      }

      setItems((prev) => {
        const linkedIds = new Set<number>();
        const updated: QueueItem[] = [];

        for (const item of prev) {
          if (item.taskId != null) {
            const t = taskMap.get(item.taskId);
            if (t) {
              linkedIds.add(t.id);
              const total = Math.max(0, t.totalBytes) + Math.max(0, t.audioTotalBytes);
              const done = Math.max(0, t.downloadedBytes) + Math.max(0, t.audioDownloadedBytes);
              updated.push({
                ...item,
                state: mapTaskStatus(t.status),
                filePath: t.filePath || item.filePath,
                error: t.error,
                qualityLabel: t.quality || item.qualityLabel,
                totalBytes: total > 0 ? total : item.totalBytes,
                downloadedBytes: done,
                speedBps: t.speedBps || 0,
                durationSec: t.durationSec > 0 ? t.durationSec : item.durationSec,
              });
            }
            // If backend task was deleted, drop it unless item was reset
            continue;
          }
          updated.push(item);
        }

        // Prepend any active/recent backend tasks not yet represented in the list
        // (e.g., downloads that were active or paused when the app reopened)
        const unlinked: QueueItem[] = [];
        for (const t of tasks) {
          if (linkedIds.has(t.id) || hiddenTaskIdsRef.current.has(t.id)) continue;
          // Show active, paused, queued, failed, or recent completed tasks from this session
          unlinked.push(taskToQueueItem(t));
        }

        return [...updated, ...unlinked];
      });
    } catch {
      // ignore
    }
  }, []);

  // Boot: load settings, tools, downloads, tracked sources, and Tauri events
  useEffect(() => {
    if (!isTauriRuntime()) return;
    api
      .getSettings()
      .then((s) => {
        const merged = { ...DEFAULT_APP_SETTINGS, ...s };
        setSettings(merged);
      })
      .catch(() => {});
    refreshTools();
    syncTasksFromBackend();
    refreshTrackedSources();

    const unlistenPromise = Promise.all([
      listen("downloads-updated", () => {
        syncTasksFromBackend();
      }),
      listen<Record<number, number>>("download-speeds", (e) => {
        const map = e.payload || {};
        setItems((prev) =>
          prev.map((it) => {
            if (it.taskId == null) return it;
            const spd = map[it.taskId];
            if (spd === undefined && it.speedBps === 0) return it;
            return { ...it, speedBps: spd ?? 0 };
          }),
        );
      }),
    ]);

    return () => {
      unlistenPromise.then((fns) => fns.forEach((f) => f()));
    };
  }, [refreshTools, refreshTrackedSources, syncTasksFromBackend]);

  // Build a DownloadRequest from a QueueItem and enqueue it in Rust
  const startItem = useCallback(
    async (uid: string, force = false) => {
      const item = itemsRef.current.find((i) => i.uid === uid);
      if (!item) return;

      // If linked to a paused/failed backend task and not forcing a fresh re-download
      if (item.taskId != null && !force && (item.state === "PAUSED" || item.state === "FAILED")) {
        setItems((prev) =>
          prev.map((it) => (it.uid === uid ? { ...it, state: "QUEUED", error: null } : it)),
        );
        if (isTauriRuntime()) {
          await api.resumeDownload(item.taskId).catch(() => {});
        }
        return;
      }

      if (item.state === "LOADING") {
        showToast("Still loading video info…");
        return;
      }

      if (item.state === "EXISTS" && !force) {
        showToast("Already downloaded. Right-click → Force download to re-download.");
        return;
      }

      // If retrying/re-enqueueing a previously failed or paused backend task, remove the old DB row
      // so it never lingers as a ghost item in the Failed list!
      if (item.taskId != null && item.state !== "COMPLETED" && isTauriRuntime()) {
        const oldTaskId = item.taskId;
        hiddenTaskIdsRef.current.add(oldTaskId);
        setItems((prev) =>
          prev.map((it) => (it.uid === uid ? { ...it, taskId: null, error: null } : it)),
        );
        await api.removeDownloads([oldTaskId], false).catch(() => {});
      }

      const st = settingsRef.current;

      // If we don't have details yet (e.g. reset from an imported task), resolve first!
      let details = item.details;
      if (!details) {
        if (!item.url) {
          showToast("No source URL available to download", "error");
          return;
        }
        setItems((prev) =>
          prev.map((it) => (it.uid === uid ? { ...it, state: "LOADING", error: null } : it)),
        );
        try {
          details = await api.resolveDownloadUrl(item.url, true);
        } catch (e: unknown) {
          setItems((prev) =>
            prev.map((it) =>
              it.uid === uid ? { ...it, state: "FAILED", error: String(e) } : it,
            ),
          );
          return;
        }
      }

      const chosen =
        details.options.find((o) => o.id === item.selectedOptionId) ??
        pickOptionForMode(details.options, item.audioOnly, st);

      if (!chosen) {
        setItems((prev) =>
          prev.map((it) =>
            it.uid === uid ? { ...it, state: "FAILED", error: "No downloadable format found" } : it,
          ),
        );
        return;
      }

      // Apply Video/Audio output format overrides from MediaHuman settings
      let ext = chosen.ext;
      let mimeType = chosen.mimeType;
      let extractAudio = chosen.extractAudio || item.audioOnly;
      let qualityLabel = formatQualityShort(chosen);

      if (item.audioOnly) {
        const afmt =
          AUDIO_FORMAT_OPTIONS.find(
            (f) => f.id === (item.audioFormatOverride || st.audioOutputFormat),
          ) ?? AUDIO_FORMAT_OPTIONS[0];
        ext = afmt.ext;
        mimeType = afmt.mime;
        extractAudio = afmt.id !== "M4A" || chosen.ext !== "m4a";
        const bitrate = item.audioBitrateOverride ?? st.audioBitrate ?? chosen.bitrate;
        qualityLabel =
          afmt.hasBitrate && bitrate > 0 ? `${afmt.short} ${bitrate}K` : afmt.short;
      } else {
        const vfmt =
          VIDEO_FORMAT_OPTIONS.find(
            (f) => f.id === (item.videoFormatOverride || st.videoOutputFormat),
          ) ?? VIDEO_FORMAT_OPTIONS[0];
        if (vfmt.id === "CONVERT_MKV") {
          ext = "mkv";
          mimeType = "video/x-matroska";
        } else if (vfmt.id === "CONVERT_MOV") {
          ext = "mov";
          mimeType = "video/quicktime";
        } else if (vfmt.id === "CONVERT_MP4") {
          ext = "mp4";
          mimeType = "video/mp4";
        } else if (vfmt.id === "ORIGINAL_WEBM" && chosen.ext === "webm") {
          ext = "webm";
          mimeType = "video/webm";
        }
        qualityLabel = chosen.height > 0 ? `${chosen.height}p ${ext.toUpperCase()}` : ext.toUpperCase();
      }

      const customFilename = applyFilenameTemplate(item, st, qualityLabel);
      const subfolder =
        item.subfolder ??
        (st.playlistSubfolder && item.playlistTitle ? item.playlistTitle : null);

      const req: DownloadRequest = {
        title: item.title || details.item.title || "video",
        url: chosen.url,
        audioUrl: item.audioOnly ? null : chosen.audioUrl,
        ext,
        mimeType,
        pageUrl: item.url,
        thumbnail: item.thumbnail || details.item.thumbnail,
        quality: qualityLabel,
        sizeBytes: chosen.sizeBytes,
        audioSizeBytes: item.audioOnly ? -1 : chosen.audioSizeBytes,
        durationSec:
          item.clipEndMs > item.clipStartMs
            ? Math.max(1, Math.floor((item.clipEndMs - item.clipStartMs) / 1000))
            : item.durationSec > 0
            ? item.durationSec
            : details.item.durationSec,
        headers: { ...details.headers },
        protocol: chosen.protocol,
        extractAudio,
        clipStartMs: item.clipStartMs,
        clipEndMs: item.clipEndMs,
        folder: subfolder,
        startAfter: 0,
        artist: item.artist || details.item.uploader || null,
        album: item.album || item.playlistTitle || null,
        year: item.year || details.uploadDate?.slice(0, 4) || null,
        trackNumber: item.trackNumber,
        customFilename,
        targetDir: item.audioOnly
          ? st.audioDownloadDir || null
          : st.downloadDir || null,
      };

      try {
        const taskId = await api.enqueueDownload(req);
        setItems((prev) =>
          prev
            // Drop any synthetic unlinked row created if downloads-updated fired before enqueueDownload returned
            .filter((it) => it.uid === uid || it.taskId !== taskId)
            .map((it) =>
              it.uid === uid
                ? {
                    ...it,
                    details,
                    taskId,
                    state: "QUEUED",
                    error: null,
                    qualityLabel,
                    totalBytes:
                      Math.max(0, chosen.sizeBytes) +
                      (item.audioOnly ? 0 : Math.max(0, chosen.audioSizeBytes)),
                    downloadedBytes: 0,
                  }
                : it,
            ),
        );
      } catch (e: unknown) {
        setItems((prev) =>
          prev.map((it) =>
            it.uid === uid ? { ...it, state: "FAILED", error: String(e) } : it,
          ),
        );
        showToast(`Download failed: ${String(e)}`, "error");
      }
    },
    [showToast],
  );

  // Resolve metadata for a newly added queue item
  const resolveQueueItem = useCallback(
    async (uid: string, url: string, audioOnly: boolean) => {
      if (!isTauriRuntime()) return;
      try {
        const details = await api.resolveDownloadUrl(url, false);
        const st = settingsRef.current;
        const best = pickOptionForMode(details.options, audioOnly, st);
        const parsed = parseArtistAndTitle(details.item.title || "Untitled", details.item.uploader || "");

        // Check if already downloaded (Exists detection)
        let existingTask: DownloadTask | null = null;
        if (st.skipExisting) {
          try {
            existingTask = await api.findExistingDownload(url, details.item.title, null);
          } catch {
            existingTask = null;
          }
        }

        const nextState: QueueItemState = existingTask ? "EXISTS" : "READY";

        setItems((prev) =>
          prev.map((it) => {
            if (it.uid !== uid) return it;
            const totalSize = best
              ? Math.max(0, best.sizeBytes) + (audioOnly ? 0 : Math.max(0, best.audioSizeBytes))
              : -1;
            const hasResolvedClip =
              (details.clipEndMs ?? 0) > (details.clipStartMs ?? 0);
            const hasExistingClip = it.clipEndMs > it.clipStartMs;
            return {
              ...it,
              state: nextState,
              title: it.chapterIndex ? it.title : parsed.title || details.item.title || it.title,
              artist: it.artist || parsed.artist || details.item.uploader || "",
              album: it.album || it.playlistTitle || "",
              year: it.year || details.uploadDate?.slice(0, 4) || "",
              thumbnail: details.item.thumbnail || it.thumbnail,
              durationSec: details.item.durationSec > 0 ? details.item.durationSec : it.durationSec,
              clipStartMs: hasExistingClip
                ? it.clipStartMs
                : hasResolvedClip
                ? details.clipStartMs ?? 0
                : it.clipStartMs,
              clipEndMs: hasExistingClip
                ? it.clipEndMs
                : hasResolvedClip
                ? details.clipEndMs ?? 0
                : it.clipEndMs,
              details,
              selectedOptionId: best?.id ?? null,
              qualityLabel: best ? formatQualityShort(best) : null,
              totalBytes: totalSize,
              existingFilePath: existingTask?.filePath ?? null,
              filePath: existingTask?.filePath ?? it.filePath,
              error: null,
            };
          }),
        );

        if (nextState === "READY" && st.autoDownload) {
          window.setTimeout(() => {
            startItem(uid, false);
          }, 50);
        }
      } catch (e: unknown) {
        setItems((prev) =>
          prev.map((it) =>
            it.uid === uid
              ? {
                  ...it,
                  state: "FAILED",
                  error: String(e),
                }
              : it,
          ),
        );
      }
    },
    [startItem],
  );

  // Add one or more URLs (supports single video, playlist, channel, multi-links)
  const addUrls = useCallback(
    async (rawUrls: string[], opts?: AddUrlOptions) => {
      const st = settingsRef.current;
      const audioOnly = opts?.audioOnly ?? st.audioOnlyMode;
      const cleaned = rawUrls
        .map((u) => normalizeUrl(u))
        .filter((u) => /^https?:\/\//i.test(u));

      if (!cleaned.length) {
        showToast("No valid video links found", "error");
        return;
      }

      const singleItemsToResolve: { uid: string; url: string; audioOnly: boolean }[] = [];

      for (const url of cleaned) {
        const kind = classifyLink(url);
        const listId = extractPlaylistId(url);
        const shouldExpand =
          kind === "PLAYLIST" ||
          kind === "CHANNEL" ||
          (Boolean(opts?.expandPlaylist) && Boolean(listId));

        if (shouldExpand && isTauriRuntime()) {
          const loadingUid = nextUid();
          setItems((prev) => [
            {
              uid: loadingUid,
              url,
              sourceHost: urlHost(url) || "youtube.com",
              state: "LOADING",
              title: kind === "CHANNEL" ? "Loading channel videos…" : "Loading playlist videos…",
              artist: "",
              album: "",
              year: "",
              trackNumber: null,
              thumbnail: null,
              durationSec: -1,
              audioOnly,
              selectedOptionId: null,
              details: null,
              error: null,
              playlistId: listId,
              playlistUrl: url,
              playlistTitle: null,
              fromPlaylist: true,
              chapterIndex: null,
              chapterTotal: null,
              clipStartMs: 0,
              clipEndMs: 0,
              subfolder: opts?.subfolder ?? null,
              taskId: null,
              existingFilePath: null,
              filePath: null,
              qualityLabel: null,
              totalBytes: -1,
              downloadedBytes: 0,
              speedBps: 0,
              createdAt: Date.now(),
            },
            ...prev,
          ]);

          try {
            let groupTitle = "Playlist";
            let videos: MediaItem[] = [];
            if (kind === "CHANNEL") {
              const ch = await api.getChannelDetails(url);
              groupTitle = ch.item.title || "Channel";
              videos = ch.videos.items;
            } else {
              const targetPlUrl =
                listId && !isYouTubePlaylistUrl(url)
                  ? `https://www.youtube.com/playlist?list=${listId}`
                  : url;
              const pl = await api.getFullPlaylist(targetPlUrl);
              groupTitle = pl.item.title || "Playlist";
              videos = pl.videos.items;
            }

            // Remove placeholder row and insert all playlist/channel items
            setItems((prev) => prev.filter((it) => it.uid !== loadingUid));

            if (!videos.length) {
              showToast("No videos found in that link", "error");
              continue;
            }

            const newRows: QueueItem[] = videos.map((v, idx) => {
              const uid = nextUid();
              const parsed = parseArtistAndTitle(v.title, v.uploader);
              singleItemsToResolve.push({ uid, url: v.url, audioOnly });
              return {
                uid,
                url: v.url,
                sourceHost: urlHost(v.url) || "youtube.com",
                state: "LOADING",
                title: parsed.title || v.title || v.url,
                artist: parsed.artist || v.uploader || "",
                album: groupTitle,
                year: "",
                trackNumber: idx + 1,
                thumbnail: v.thumbnail,
                durationSec: v.durationSec,
                audioOnly,
                selectedOptionId: null,
                details: null,
                error: null,
                playlistId: listId,
                playlistUrl: url,
                playlistTitle: groupTitle,
                fromPlaylist: true,
                chapterIndex: null,
                chapterTotal: null,
                clipStartMs: 0,
                clipEndMs: 0,
                subfolder: opts?.subfolder ?? (st.playlistSubfolder ? groupTitle : null),
                taskId: null,
                existingFilePath: null,
                filePath: null,
                qualityLabel: null,
                totalBytes: -1,
                downloadedBytes: 0,
                speedBps: 0,
                createdAt: Date.now() - idx,
              };
            });

            setItems((prev) => [...newRows, ...prev]);
            showToast(`Added ${newRows.length} videos from "${groupTitle}"`, "success");
          } catch (e: unknown) {
            setItems((prev) =>
              prev.map((it) =>
                it.uid === loadingUid ? { ...it, state: "FAILED", error: String(e) } : it,
              ),
            );
          }
          continue;
        }

        // Single video URL
        const uid = nextUid();
        const playlistUrl =
          listId && !isYouTubePlaylistUrl(url)
            ? `https://www.youtube.com/playlist?list=${listId}`
            : null;
        const previewTitle = opts?.preview?.title || url;
        const parsed = opts?.preview?.title
          ? parseArtistAndTitle(opts.preview.title, opts.preview.uploader || "")
          : { title: previewTitle, artist: opts?.preview?.uploader || "" };

        const newItem: QueueItem = {
          uid,
          url,
          sourceHost: urlHost(url) || "web",
          state: isTauriRuntime() ? "LOADING" : "READY",
          title: parsed.title,
          artist: parsed.artist,
          album: opts?.playlistTitle || "",
          year: "",
          trackNumber: opts?.trackNumber ?? null,
          thumbnail: opts?.preview?.thumbnail ?? null,
          durationSec: opts?.preview?.durationSec ?? -1,
          audioOnly,
          selectedOptionId: null,
          details: null,
          error: null,
          playlistId: listId,
          playlistUrl,
          playlistTitle: opts?.playlistTitle ?? null,
          fromPlaylist: Boolean(opts?.fromPlaylist || listId),
          chapterIndex: null,
          chapterTotal: null,
          clipStartMs: 0,
          clipEndMs: 0,
          subfolder: opts?.subfolder ?? null,
          taskId: null,
          existingFilePath: null,
          filePath: null,
          qualityLabel: null,
          totalBytes: -1,
          downloadedBytes: 0,
          speedBps: 0,
          createdAt: Date.now(),
        };

        setItems((prev) => [newItem, ...prev]);
        singleItemsToResolve.push({ uid, url, audioOnly });
      }

      // Resolve metadata with concurrency of 3
      const queue = [...singleItemsToResolve];
      const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length > 0) {
          const next = queue.shift();
          if (!next) break;
          await resolveQueueItem(next.uid, next.url, next.audioOnly);
        }
      });
      await Promise.all(workers);
    },
    [resolveQueueItem, showToast],
  );

  // Paste link from clipboard (Toolbar button or Ctrl+V)
  const pasteFromClipboard = useCallback(
    async (expandPlaylist = false) => {
      let text = "";
      try {
        if (isTauriRuntime()) {
          text = (await readText()) || "";
        } else if (navigator.clipboard?.readText) {
          text = (await navigator.clipboard.readText()) || "";
        }
      } catch {
        // Clipboard permission denied
      }

      const urls = extractUrls(text);
      if (!urls.length) {
        showToast("Copy a video link first, then click Paste link or press Ctrl+V");
        return;
      }
      lastClipboardRef.current = text;
      await addUrls(urls, { expandPlaylist });
    },
    [addUrls, showToast],
  );

  // Live Clipboard Monitor (MediaHuman "Auto add from clipboard")
  useEffect(() => {
    if (!settings.autoPasteClipboard || !isTauriRuntime()) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const text = (await readText())?.trim() || "";
        if (cancelled || !text || text === lastClipboardRef.current) return;
        lastClipboardRef.current = text;
        const urls = extractUrls(text).filter((u) => isSupportedDownloadHost(u));
        if (urls.length > 0) {
          addUrls(urls);
        }
      } catch {
        // ignore
      }
    };
    // Prime with current clipboard so toggling ON doesn't unexpectedly grab stale clipboard
    readText()
      .then((t) => {
        if (t) lastClipboardRef.current = t.trim();
      })
      .catch(() => {});

    const id = window.setInterval(poll, 1600);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [settings.autoPasteClipboard, addUrls]);

  // Expand "Whole playlist" for a single video item that came with ?list=
  const expandPlaylistForItem = useCallback(
    async (uid: string) => {
      const item = itemsRef.current.find((i) => i.uid === uid);
      if (!item || !item.playlistUrl) return;
      setModal({ type: "playlistPicker", url: item.playlistUrl, isChannel: false });
    },
    [],
  );

  // MediaHuman "Split by chapters" — replaces item with 1..N chapter rows!
  const splitItemByChapters = useCallback(
    (uid: string) => {
      const item = itemsRef.current.find((i) => i.uid === uid);
      if (!item || !item.details || item.details.chapters.length < 2) return;
      const st = settingsRef.current;
      const chapters = item.details.chapters;
      const totalDurationMs = Math.max(0, item.durationSec * 1000);

      const chapterItems: QueueItem[] = chapters.map((ch, idx) => {
        const startMs = ch.startMs;
        const endMs =
          idx + 1 < chapters.length
            ? chapters[idx + 1].startMs
            : totalDurationMs > startMs
            ? totalDurationMs
            : startMs + 60_000;
        const durSec = Math.max(1, Math.floor((endMs - startMs) / 1000));
        return {
          ...item,
          uid: nextUid(),
          title: ch.title || `Chapter ${idx + 1}`,
          album: item.title,
          trackNumber: idx + 1,
          durationSec: durSec,
          chapterIndex: idx + 1,
          chapterTotal: chapters.length,
          clipStartMs: startMs,
          clipEndMs: endMs,
          subfolder: st.playlistSubfolder ? item.title : item.subfolder,
          playlistTitle: item.title,
          taskId: null,
          state: "READY",
          error: null,
          createdAt: Date.now() - idx,
        };
      });

      setItems((prev) => {
        const idx = prev.findIndex((i) => i.uid === uid);
        if (idx === -1) return prev;
        return [...prev.slice(0, idx), ...chapterItems, ...prev.slice(idx + 1)];
      });
      showToast(`Split into ${chapterItems.length} chapters`, "success");
    },
    [showToast],
  );

  const selectItemOption = useCallback((uid: string, optionId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.uid !== uid || !it.details) return it;
        const opt = it.details.options.find((o) => o.id === optionId);
        if (!opt) return it;
        const size =
          Math.max(0, opt.sizeBytes) + (opt.kind === "VIDEO" ? Math.max(0, opt.audioSizeBytes) : 0);
        return {
          ...it,
          selectedOptionId: opt.id,
          qualityLabel: formatQualityShort(opt),
          totalBytes: size,
          audioOnly: opt.kind === "AUDIO",
          audioFormatOverride:
            opt.kind === "AUDIO"
              ? ((opt.ext.toUpperCase() as QueueItem["audioFormatOverride"]) ?? null)
              : it.audioFormatOverride,
          audioBitrateOverride: opt.kind === "AUDIO" && opt.bitrate > 0 ? opt.bitrate : null,
        };
      }),
    );
  }, []);

  const toggleItemAudioOnly = useCallback((uid: string) => {
    const st = settingsRef.current;
    setItems((prev) =>
      prev.map((it) => {
        if (it.uid !== uid) return it;
        if (it.state !== "READY" && it.state !== "PAUSED" && it.state !== "FAILED" && it.state !== "EXISTS") {
          return it;
        }
        const nextAudio = !it.audioOnly;
        const nextOpt = it.details ? pickOptionForMode(it.details.options, nextAudio, st) : null;
        return {
          ...it,
          audioOnly: nextAudio,
          selectedOptionId: nextOpt?.id ?? it.selectedOptionId,
          qualityLabel: nextOpt ? formatQualityShort(nextOpt) : it.qualityLabel,
          audioFormatOverride: null,
          audioBitrateOverride: null,
          totalBytes: nextOpt
            ? Math.max(0, nextOpt.sizeBytes) + (nextAudio ? 0 : Math.max(0, nextOpt.audioSizeBytes))
            : it.totalBytes,
        };
      }),
    );
  }, []);

  const setGlobalAudioOnly = useCallback(
    (audioOnly: boolean) => {
      updateSettings({ audioOnlyMode: audioOnly });
      const st = { ...settingsRef.current, audioOnlyMode: audioOnly };
      setItems((prev) =>
        prev.map((it) => {
          if (it.state !== "READY") return it;
          const nextOpt = it.details ? pickOptionForMode(it.details.options, audioOnly, st) : null;
          return {
            ...it,
            audioOnly,
            selectedOptionId: nextOpt?.id ?? it.selectedOptionId,
            qualityLabel: nextOpt ? formatQualityShort(nextOpt) : it.qualityLabel,
            audioFormatOverride: null,
            audioBitrateOverride: null,
          };
        }),
      );
    },
    [updateSettings],
  );

  const updateItemMeta = useCallback(
    (
      uid: string,
      patch: Partial<Pick<QueueItem, "title" | "artist" | "album" | "year" | "trackNumber" | "thumbnail">>,
    ) => {
      setItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, ...patch } : it)));
    },
    [],
  );

  const setItemClip = useCallback((uid: string, startMs: number, endMs: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.uid === uid
          ? {
              ...it,
              clipStartMs: Math.max(0, startMs),
              clipEndMs: endMs > startMs ? endMs : 0,
            }
          : it,
      ),
    );
  }, []);

  const pauseItem = useCallback(async (uid: string) => {
    const item = itemsRef.current.find((i) => i.uid === uid);
    if (item?.taskId != null && isTauriRuntime()) {
      await api.pauseDownload(item.taskId).catch(() => {});
    }
  }, []);

  const resumeItem = useCallback(
    async (uid: string) => {
      const item = itemsRef.current.find((i) => i.uid === uid);
      if (!item) return;
      if (item.taskId != null && isTauriRuntime()) {
        await api.resumeDownload(item.taskId).catch(() => {});
      } else {
        await startItem(uid, true);
      }
    },
    [startItem],
  );

  // MediaHuman "Reset": returns item to Ready so you can download again in another quality/format (keeps file!)
  const resetItem = useCallback(async (uid: string) => {
    const item = itemsRef.current.find((i) => i.uid === uid);
    if (!item) return;
    if (item.taskId != null) {
      hiddenTaskIdsRef.current.add(item.taskId);
      if (isTauriRuntime()) {
        if (item.state !== "COMPLETED") {
          await api.removeDownloads([item.taskId], false).catch(() => {});
        }
      }
    }
    setItems((prev) =>
      prev.map((it) =>
        it.uid === uid
          ? {
              ...it,
              taskId: null,
              state: "READY",
              error: null,
              downloadedBytes: 0,
              speedBps: 0,
            }
          : it,
      ),
    );
  }, []);

  const retryItemResolve = useCallback(
    async (uid: string) => {
      const item = itemsRef.current.find((i) => i.uid === uid);
      if (!item || !item.url) return;
      if (item.taskId != null && item.state !== "COMPLETED" && isTauriRuntime()) {
        const oldTaskId = item.taskId;
        hiddenTaskIdsRef.current.add(oldTaskId);
        await api.removeDownloads([oldTaskId], false).catch(() => {});
      }
      setItems((prev) =>
        prev.map((it) =>
          it.uid === uid ? { ...it, taskId: null, state: "LOADING", error: null } : it,
        ),
      );
      await resolveQueueItem(uid, item.url, item.audioOnly);
    },
    [resolveQueueItem],
  );

  const removeItems = useCallback(async (uids: string[], deleteFile = false) => {
    if (!uids.length) return;
    const uidSet = new Set(uids);
    const toRemove = itemsRef.current.filter((i) => uidSet.has(i.uid));
    const taskIds = toRemove.map((i) => i.taskId).filter((id): id is number => id != null);

    setItems((prev) => prev.filter((i) => !uidSet.has(i.uid)));
    setSelectedUids((prev) => {
      const next = new Set(prev);
      uids.forEach((u) => next.delete(u));
      return next;
    });

    if (taskIds.length && isTauriRuntime()) {
      taskIds.forEach((id) => hiddenTaskIdsRef.current.add(id));
      // Always persist removal in DB: deleteFile=false soft-deletes completed items (keeping files on disk & history)
      await api.removeDownloads(taskIds, deleteFile).catch(() => {});
    }
  }, []);

  const startAll = useCallback(async () => {
    const startable = itemsRef.current.filter(
      (i) => i.state === "READY" || i.state === "PAUSED" || i.state === "FAILED",
    );
    if (!startable.length) {
      showToast("Nothing waiting to download");
      return;
    }
    for (const item of startable) {
      await startItem(item.uid, false);
    }
  }, [startItem, showToast]);

  const pauseAll = useCallback(async () => {
    if (isTauriRuntime()) {
      await api.pauseAllDownloads().catch(() => {});
    }
    showToast("Paused all downloads");
  }, [showToast]);

  const stopWaiting = useCallback(async () => {
    if (isTauriRuntime()) {
      await api.stopWaitingDownloads().catch(() => {});
    }
    showToast("Stopped waiting items (active downloads will finish)");
  }, [showToast]);

  const clearList = useCallback(
    async (mode: "completed" | "existing" | "failed" | "selected" | "all") => {
      const current = itemsRef.current;
      const isActiveDownload = (s: QueueItemState) =>
        s === "DOWNLOADING" || s === "MERGING" || s === "QUEUED";

      let targets: string[] = [];
      let keptActiveCount = 0;

      if (mode === "completed") {
        targets = current.filter((i) => i.state === "COMPLETED").map((i) => i.uid);
      } else if (mode === "existing") {
        targets = current.filter((i) => i.state === "EXISTS").map((i) => i.uid);
      } else if (mode === "failed") {
        targets = current.filter((i) => i.state === "FAILED").map((i) => i.uid);
      } else if (mode === "selected") {
        targets = Array.from(selectedUids);
      } else {
        keptActiveCount = current.filter((i) => isActiveDownload(i.state)).length;
        targets = current.filter((i) => !isActiveDownload(i.state)).map((i) => i.uid);
      }

      if (!targets.length) {
        if (mode === "all" && keptActiveCount > 0) {
          showToast(
            `Active download${keptActiveCount === 1 ? " is" : "s are"} running and kept in list`,
          );
        }
        return;
      }
      await removeItems(targets, false);
      if (keptActiveCount > 0) {
        showToast(
          `Cleared ${targets.length} item${targets.length === 1 ? "" : "s"} (kept ${keptActiveCount} active download${keptActiveCount === 1 ? "" : "s"})`,
        );
      } else {
        showToast(`Removed ${targets.length} item${targets.length === 1 ? "" : "s"} from list`);
      }
    },
    [removeItems, selectedUids, showToast],
  );

  // Selection helpers (single, Ctrl+Click, Shift+Click range)
  const counts = useMemo<Record<QueueFilterTab, number>>(() => {
    const c: Record<QueueFilterTab, number> = {
      ALL: items.length,
      WAITING: 0,
      DOWNLOADING: 0,
      COMPLETED: 0,
      EXISTS: 0,
      FAILED: 0,
    };
    for (const it of items) {
      if (it.state === "LOADING" || it.state === "READY" || it.state === "QUEUED" || it.state === "PAUSED") {
        c.WAITING++;
      } else if (it.state === "DOWNLOADING" || it.state === "MERGING") {
        c.DOWNLOADING++;
      } else if (it.state === "COMPLETED") {
        c.COMPLETED++;
      } else if (it.state === "EXISTS") {
        c.EXISTS++;
      } else if (it.state === "FAILED") {
        c.FAILED++;
      }
    }
    return c;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return items.filter((it) => {
      if (filterTab === "WAITING") {
        if (!["LOADING", "READY", "QUEUED", "PAUSED"].includes(it.state)) return false;
      } else if (filterTab === "DOWNLOADING") {
        if (!["DOWNLOADING", "MERGING"].includes(it.state)) return false;
      } else if (filterTab === "COMPLETED") {
        if (it.state !== "COMPLETED") return false;
      } else if (filterTab === "EXISTS") {
        if (it.state !== "EXISTS") return false;
      } else if (filterTab === "FAILED") {
        if (it.state !== "FAILED") return false;
      }
      if (q) {
        const hay = `${it.title} ${it.artist} ${it.sourceHost} ${it.qualityLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filterTab, searchFilter]);

  const selectRow = useCallback(
    (uid: string, opts?: { ctrl?: boolean; shift?: boolean }) => {
      if (opts?.shift && lastClickedUidRef.current) {
        const ids = filteredItems.map((i) => i.uid);
        const a = ids.indexOf(lastClickedUidRef.current);
        const b = ids.indexOf(uid);
        if (a !== -1 && b !== -1) {
          const [start, end] = a < b ? [a, b] : [b, a];
          setSelectedUids(new Set(ids.slice(start, end + 1)));
          return;
        }
      }
      if (opts?.ctrl) {
        setSelectedUids((prev) => {
          const next = new Set(prev);
          if (next.has(uid)) next.delete(uid);
          else next.add(uid);
          return next;
        });
      } else {
        setSelectedUids(new Set([uid]));
      }
      lastClickedUidRef.current = uid;
    },
    [filteredItems],
  );

  const selectAllVisible = useCallback(() => {
    setSelectedUids(new Set(filteredItems.map((i) => i.uid)));
  }, [filteredItems]);

  const clearSelection = useCallback(() => {
    setSelectedUids(new Set());
  }, []);

  // Tracking methods
  const addTrackedSource = useCallback(
    async (input: TrackedSourceInput) => {
      const added = await api.addTrackedSource(input);
      await refreshTrackedSources();
      return added;
    },
    [refreshTrackedSources],
  );

  const updateTrackedSource = useCallback(
    async (
      id: number,
      autoAdd: boolean,
      saveAsAudio: boolean,
      subfolder: string,
      intervalMin: number,
    ) => {
      await api.updateTrackedSource(id, autoAdd, saveAsAudio, subfolder, intervalMin);
      await refreshTrackedSources();
    },
    [refreshTrackedSources],
  );

  const deleteTrackedSource = useCallback(
    async (id: number) => {
      await api.deleteTrackedSource(id);
      await refreshTrackedSources();
    },
    [refreshTrackedSources],
  );

  const checkTrackedSource = useCallback(
    async (id: number) => {
      if (!isTauriRuntime()) return null;
      setTrackingChecking(true);
      try {
        const updated = await api.checkTrackedSource(id);
        await refreshTrackedSources();
        if (updated.autoAdd && updated.newItems.length > 0) {
          await addUrls(
            updated.newItems.map((i) => i.url),
            {
              audioOnly: updated.saveAsAudio,
              subfolder: updated.subfolder || updated.title,
              playlistTitle: updated.title,
            },
          );
          await api.clearTrackedNewItems(id);
          await refreshTrackedSources();
        }
        return updated;
      } catch (e: unknown) {
        showToast(`Tracking check failed: ${String(e)}`, "error");
        return null;
      } finally {
        setTrackingChecking(false);
      }
    },
    [addUrls, refreshTrackedSources, showToast],
  );

  const checkAllTrackedSources = useCallback(async () => {
    if (!isTauriRuntime() || !trackedSources.length) return;
    setTrackingChecking(true);
    let totalNew = 0;
    try {
      for (const src of trackedSources) {
        const res = await api.checkTrackedSource(src.id).catch(() => null);
        if (res) {
          totalNew += res.newItems.length;
          if (res.autoAdd && res.newItems.length > 0) {
            await addUrls(
              res.newItems.map((i) => i.url),
              {
                audioOnly: res.saveAsAudio,
                subfolder: res.subfolder || res.title,
                playlistTitle: res.title,
              },
            );
            await api.clearTrackedNewItems(src.id);
          }
        }
      }
      await refreshTrackedSources();
      showToast(
        totalNew > 0
          ? `Found ${totalNew} new video${totalNew === 1 ? "" : "s"}`
          : "All tracked channels & playlists are up to date",
        totalNew > 0 ? "success" : "info",
      );
    } finally {
      setTrackingChecking(false);
    }
  }, [trackedSources, addUrls, refreshTrackedSources, showToast]);

  const addTrackedNewToQueue = useCallback(
    async (sourceId?: number) => {
      const sources =
        sourceId != null
          ? trackedSources.filter((s) => s.id === sourceId)
          : trackedSources;
      let added = 0;
      for (const src of sources) {
        if (!src.newItems.length) continue;
        added += src.newItems.length;
        await addUrls(
          src.newItems.map((i) => i.url),
          {
            audioOnly: src.saveAsAudio,
            subfolder: src.subfolder || src.title,
            playlistTitle: src.title,
          },
        );
        if (isTauriRuntime()) {
          await api.clearTrackedNewItems(src.id).catch(() => {});
        }
      }
      await refreshTrackedSources();
      if (added > 0) {
        showToast(`Added ${added} new tracked video${added === 1 ? "" : "s"} to queue`, "success");
      }
    },
    [trackedSources, addUrls, refreshTrackedSources, showToast],
  );

  const totalTrackedNew = useMemo(
    () => trackedSources.reduce((acc, s) => acc + s.newItems.length, 0),
    [trackedSources],
  );

  // Utility actions
  const openFileInPlayer = useCallback((info: PlayerMedia) => {
    setPlayerMedia(info);
  }, []);

  const closePlayer = useCallback(() => {
    setPlayerMedia(null);
  }, []);

  const locateFile = useCallback(async (path: string) => {
    if (!isTauriRuntime()) return;
    await api.showInFolder(path).catch(() => {});
  }, []);

  const openSystemFile = useCallback(async (path: string) => {
    if (!isTauriRuntime()) return;
    await api.openWithSystem(path).catch(() => {});
  }, []);

  const openInBrowser = useCallback((url: string) => {
    if (!url) return;
    if (isTauriRuntime()) {
      openExternalUrl(url).catch(() => {});
    } else {
      window.open(url, "_blank", "noopener");
    }
  }, []);

  const copyText = useCallback(
    async (text: string, label = "Copied to clipboard") => {
      try {
        if (isTauriRuntime()) {
          await writeText(text);
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        }
        showToast(label);
      } catch {
        // ignore
      }
    },
    [showToast],
  );

  // Totals & After-download action watcher
  const activeCount = counts.DOWNLOADING;
  const totalSpeedBps = useMemo(
    () =>
      items.reduce(
        (sum, it) => (it.state === "DOWNLOADING" ? sum + (it.speedBps || 0) : sum),
        0,
      ),
    [items],
  );

  useEffect(() => {
    const hasRunningOrQueued = items.some(
      (i) => i.state === "DOWNLOADING" || i.state === "MERGING" || i.state === "QUEUED",
    );
    if (hasRunningOrQueued) {
      wasActiveRef.current = true;
      return;
    }
    if (wasActiveRef.current && !hasRunningOrQueued) {
      wasActiveRef.current = false;
      const action = (settingsRef.current.afterDownloadAction || "NONE") as AfterDownloadAction;
      if (action === "SOUND") {
        playCompletionSound();
        showToast("All downloads finished", "success");
      } else if (action === "QUIT" || action === "SLEEP" || action === "SHUTDOWN") {
        playCompletionSound();
        setPendingAfterAction({ action, secondsLeft: 10 });
      }
    }
  }, [items, showToast]);

  // Countdown for Quit / Sleep / Shutdown
  useEffect(() => {
    if (!pendingAfterAction) return;
    if (pendingAfterAction.secondsLeft <= 0) {
      const act = pendingAfterAction.action;
      setPendingAfterAction(null);
      if (isTauriRuntime()) {
        api.performAfterDownloadAction(act).catch(() => {});
      }
      return;
    }
    const t = window.setTimeout(() => {
      setPendingAfterAction((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null,
      );
    }, 1000);
    return () => window.clearTimeout(t);
  }, [pendingAfterAction]);

  const cancelAfterAction = useCallback(() => {
    setPendingAfterAction(null);
    showToast("Scheduled action cancelled");
  }, [showToast]);

  // Global keyboard shortcuts (Ctrl+V, Ctrl+M, Ctrl+,, Ctrl+H, Ctrl+A, Delete, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        if (modal) {
          e.preventDefault();
          setModal(null);
        } else if (selectedUids.size > 0) {
          clearSelection();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setModal({ type: "preferences" });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setModal({ type: "multipleLinks" });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
        e.preventDefault();
        setModal({ type: "history" });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setModal({ type: "search" });
        return;
      }

      if (typing || modal) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        pasteFromClipboard(e.altKey);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAllVisible();
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedUids.size > 0) {
        e.preventDefault();
        removeItems(Array.from(selectedUids), false);
      }
    };

    const onWindowPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (typing || modal) return;
      const text = e.clipboardData?.getData("text/plain") || "";
      const urls = extractUrls(text);
      if (urls.length > 0) {
        e.preventDefault();
        lastClipboardRef.current = text;
        addUrls(urls);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onWindowPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onWindowPaste);
    };
  }, [modal, selectedUids, clearSelection, pasteFromClipboard, selectAllVisible, removeItems, addUrls]);

  const value = useMemo<DownloaderContextValue>(
    () => ({
      settings,
      updateSettings,
      isDark,
      tools,
      refreshTools,
      items,
      filteredItems,
      counts,
      filterTab,
      setFilterTab,
      searchFilter,
      setSearchFilter,
      selectedUids,
      selectRow,
      selectAllVisible,
      clearSelection,
      addUrls,
      pasteFromClipboard,
      expandPlaylistForItem,
      splitItemByChapters,
      selectItemOption,
      toggleItemAudioOnly,
      setGlobalAudioOnly,
      updateItemMeta,
      setItemClip,
      startItem,
      pauseItem,
      resumeItem,
      resetItem,
      removeItems,
      retryItemResolve,
      startAll,
      pauseAll,
      stopWaiting,
      clearList,
      playerMedia,
      openFileInPlayer,
      closePlayer,
      locateFile,
      openSystemFile,
      openInBrowser,
      copyText,
      trackedSources,
      trackingChecking,
      totalTrackedNew,
      refreshTrackedSources,
      addTrackedSource,
      updateTrackedSource,
      deleteTrackedSource,
      checkTrackedSource,
      checkAllTrackedSources,
      addTrackedNewToQueue,
      totalSpeedBps,
      activeCount,
      modal,
      setModal,
      toast,
      showToast,
      pendingAfterAction,
      cancelAfterAction,
    }),
    [
      settings,
      updateSettings,
      isDark,
      tools,
      refreshTools,
      items,
      filteredItems,
      counts,
      filterTab,
      searchFilter,
      selectedUids,
      selectRow,
      selectAllVisible,
      clearSelection,
      addUrls,
      pasteFromClipboard,
      expandPlaylistForItem,
      splitItemByChapters,
      selectItemOption,
      toggleItemAudioOnly,
      setGlobalAudioOnly,
      updateItemMeta,
      setItemClip,
      startItem,
      pauseItem,
      resumeItem,
      resetItem,
      removeItems,
      retryItemResolve,
      startAll,
      pauseAll,
      stopWaiting,
      clearList,
      playerMedia,
      openFileInPlayer,
      closePlayer,
      locateFile,
      openSystemFile,
      openInBrowser,
      copyText,
      trackedSources,
      trackingChecking,
      totalTrackedNew,
      refreshTrackedSources,
      addTrackedSource,
      updateTrackedSource,
      deleteTrackedSource,
      checkTrackedSource,
      checkAllTrackedSources,
      addTrackedNewToQueue,
      totalSpeedBps,
      activeCount,
      modal,
      toast,
      showToast,
      pendingAfterAction,
      cancelAfterAction,
    ],
  );

  return <DownloaderContext.Provider value={value}>{children}</DownloaderContext.Provider>;
};

export function useDownloader(): DownloaderContextValue {
  const ctx = useContext(DownloaderContext);
  if (!ctx) throw new Error("useDownloader must be used inside DownloaderProvider");
  return ctx;
}
