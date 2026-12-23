import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  FileText,
  Folder,
  Globe,
  ListVideo,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  api,
  extractPlaylistId,
  extractUrls,
  formatDuration,
  urlHost,
} from "../api";
import { useApp } from "../state/AppContext";
import {
  BATCH_QUALITIES,
  type BulkItem,
  type BulkJob,
  type DownloadTask,
  type PlaylistDetails,
} from "../types";
import { ConfirmDialog, EmptyBox, ErrorBox, PillButton, QtChip, Thumbnail } from "./Ui";

type LinkState =
  | "WAITING"
  | "CHECKING"
  | "DOWNLOADING"
  | "DOWNLOADED"
  | "SKIPPED"
  | "NOT_FOUND"
  | "FAILED";

const STATE_META: Record<LinkState, { label: string; color: string }> = {
  DOWNLOADED: { label: "Downloaded", color: "#1E9E5A" },
  DOWNLOADING: { label: "Downloading", color: "#1DD8B8" },
  CHECKING: { label: "Checking", color: "#6C8CFF" },
  WAITING: { label: "Waiting", color: "#98A2AE" },
  SKIPPED: { label: "Skipped", color: "#3D7BE0" },
  NOT_FOUND: { label: "Not found", color: "#E08A00" },
  FAILED: { label: "Failed", color: "#FF6B6B" },
};

function computeRowState(
  item: BulkItem,
  tasksById: Map<number, DownloadTask>,
): { state: LinkState; task?: DownloadTask; pct: number | null } {
  const task = item.downloadId > 0 ? tasksById.get(item.downloadId) : undefined;
  let state: LinkState = "WAITING";
  switch (item.status) {
    case "PENDING":
      state = "WAITING";
      break;
    case "CHECKING":
      state = "CHECKING";
      break;
    case "SKIPPED":
      state = "SKIPPED";
      break;
    case "NOT_FOUND":
      state = "NOT_FOUND";
      break;
    case "FAILED":
      state = "FAILED";
      break;
    case "QUEUED":
      if (!task || task.status === "COMPLETED") state = "DOWNLOADED";
      else if (task.status === "FAILED") state = "FAILED";
      else state = "DOWNLOADING";
      break;
  }
  let pct: number | null = null;
  if (state === "DOWNLOADING" && task && task.totalBytes > 0) {
    const total = task.totalBytes + Math.max(0, task.audioTotalBytes);
    const done = task.downloadedBytes + task.audioDownloadedBytes;
    pct = Math.min(100, Math.round((done / total) * 100));
  }
  return { state, task, pct };
}

export const BulkSheetHost: React.FC = () => {
  const { bulkSheet, closeBulkSheet, downloads, showToast, openUrl } = useApp();
  const [rendered, setRendered] = useState(bulkSheet);
  const [closing, setClosing] = useState(false);

  // Sheet form state (manual links / .txt mode)
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [quality, setQuality] = useState("P720");
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [jobs, setJobs] = useState<BulkJob[]>([]);

  // Playlist bulk-selector mode
  const [playlistUrl, setPlaylistUrl] = useState<string | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [playlistData, setPlaylistData] = useState<PlaylistDetails | null>(null);
  const [selectedUrls, setSelectedUrls] = useState<Set<string>>(new Set());
  const [playlistSearch, setPlaylistSearch] = useState("");
  const lastClickedIdx = useRef<number | null>(null);

  // In-sheet live job detail view
  const [activeJobId, setActiveJobId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<LinkState | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadJobs = useCallback(() => {
    api.listBulkJobs().then(setJobs).catch(() => {});
  }, []);

  const loadPlaylist = useCallback(async (url: string) => {
    setPlaylistUrl(url);
    setPlaylistLoading(true);
    setPlaylistError(null);
    setPlaylistData(null);
    setPlaylistSearch("");
    lastClickedIdx.current = null;
    try {
      const data = await api.getFullPlaylist(url);
      setPlaylistData(data);
      setName(data.item.title || "Playlist");
      setSelectedUrls(new Set(data.videos.items.map((v) => v.url)));
    } catch (e: unknown) {
      setPlaylistError(String(e));
    } finally {
      setPlaylistLoading(false);
    }
  }, []);

  useEffect(() => {
    if (bulkSheet) {
      setRendered(bulkSheet);
      setClosing(false);
      setFileNote(null);
      setStarting(false);
      setActiveJobId(bulkSheet.jobId ?? null);
      setStatusFilter(null);
      loadJobs();
      if (bulkSheet.playlistUrl) {
        setText("");
        setName(bulkSheet.initialName ?? "");
        loadPlaylist(bulkSheet.playlistUrl);
      } else {
        setPlaylistUrl(null);
        setPlaylistData(null);
        setPlaylistError(null);
        setPlaylistLoading(false);
        setName(bulkSheet.initialName ?? "");
        setText(bulkSheet.initialText ?? "");
      }
    } else if (rendered) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setRendered(null);
        setClosing(false);
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [bulkSheet, loadJobs, loadPlaylist]);

  useEffect(() => {
    if (!rendered) return;
    const unlisten = listen("bulk-updated", loadJobs);
    return () => {
      unlisten.then((f) => f());
    };
  }, [rendered, loadJobs]);

  const links = useMemo(() => extractUrls(text), [text]);
  const detectedPlaylistLink = useMemo(
    () => links.find((l) => extractPlaylistId(l) !== null) ?? null,
    [links],
  );
  const hostCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) {
      const h = urlHost(l) || "Web";
      map.set(h, (map.get(h) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [links]);

  const tasksById = useMemo(() => new Map(downloads.map((d) => [d.id, d])), [downloads]);

  const activeJob = useMemo(
    () => (activeJobId !== null ? jobs.find((j) => j.id === activeJobId) ?? null : null),
    [jobs, activeJobId],
  );

  const activeRows = useMemo(
    () => (activeJob?.items ?? []).map((item) => ({ item, ...computeRowState(item, tasksById) })),
    [activeJob, tasksById],
  );

  const playlistVideos = playlistData?.videos.items ?? [];
  const visiblePlaylistVideos = useMemo(() => {
    const q = playlistSearch.trim().toLowerCase();
    if (!q) return playlistVideos;
    return playlistVideos.filter(
      (v) => v.title.toLowerCase().includes(q) || v.uploader.toLowerCase().includes(q),
    );
  }, [playlistVideos, playlistSearch]);

  if (!rendered) return null;

  const togglePlaylistItem = (idx: number, url: string, shiftKey: boolean) => {
    setSelectedUrls((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdx.current !== null) {
        const lo = Math.min(lastClickedIdx.current, idx);
        const hi = Math.max(lastClickedIdx.current, idx);
        const targetState = !prev.has(url);
        for (let i = lo; i <= hi; i++) {
          const u = visiblePlaylistVideos[i]?.url;
          if (!u) continue;
          if (targetState) next.add(u);
          else next.delete(u);
        }
      } else {
        if (next.has(url)) next.delete(url);
        else next.add(url);
      }
      return next;
    });
    lastClickedIdx.current = idx;
  };

  const toggleAllVisible = () => {
    const allVisibleSelected =
      visiblePlaylistVideos.length > 0 &&
      visiblePlaylistVideos.every((v) => selectedUrls.has(v.url));
    setSelectedUrls((prev) => {
      const next = new Set(prev);
      for (const v of visiblePlaylistVideos) {
        if (allVisibleSelected) next.delete(v.url);
        else next.add(v.url);
      }
      return next;
    });
  };

  const openTxtFile = async () => {
    try {
      const picked = await openFileDialog({
        multiple: false,
        filters: [{ name: "Text files", extensions: ["txt", "csv", "list"] }],
      });
      if (!picked || typeof picked !== "string") return;
      const content = await api.readTextFile(picked);
      const found = extractUrls(content);
      if (found.length === 0) {
        setFileNote("No links found in that file");
        return;
      }
      setFileNote(`${found.length} links added`);
      setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n` : "") + found.join("\n"));
      if (!name.trim()) {
        const base = picked.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || "";
        setName(base);
      }
    } catch (e: unknown) {
      showToast(`Couldn't read file: ${String(e)}`);
    }
  };

  const handleStartManualBulk = async () => {
    if (links.length === 0 || starting) return;
    setStarting(true);
    try {
      const id = await api.startBulkJob(name, links, quality);
      setName("");
      setText("");
      setFileNote(null);
      setStarting(false);
      loadJobs();
      setActiveJobId(id);
      setStatusFilter(null);
      showToast(`Started bulk download (${links.length} links)`);
    } catch (e: unknown) {
      showToast(String(e));
      setStarting(false);
    }
  };

  const handleStartPlaylistBulk = async () => {
    const chosenLinks = playlistVideos
      .filter((v) => selectedUrls.has(v.url))
      .map((v) => v.url);
    if (chosenLinks.length === 0 || starting) return;
    setStarting(true);
    try {
      const folderName = name.trim() || playlistData?.item.title || "YouTube Playlist";
      const id = await api.startBulkJob(folderName, chosenLinks, quality);
      setStarting(false);
      setPlaylistUrl(null);
      setPlaylistData(null);
      loadJobs();
      setActiveJobId(id);
      setStatusFilter(null);
      showToast(`Downloading ${chosenLinks.length} playlist videos`);
    } catch (e: unknown) {
      showToast(String(e));
      setStarting(false);
    }
  };

  const finishedCount = activeRows.filter(
    (r) => r.state !== "WAITING" && r.state !== "CHECKING" && r.state !== "DOWNLOADING",
  ).length;
  const retryableCount = activeRows.filter(
    (r) => r.state === "FAILED" || r.state === "NOT_FOUND",
  ).length;
  const filteredRows = statusFilter
    ? activeRows.filter((r) => r.state === statusFilter)
    : activeRows;

  const isPlaylistMode = !activeJob && playlistUrl !== null;
  const allVisibleSelected =
    visiblePlaylistVideos.length > 0 &&
    visiblePlaylistVideos.every((v) => selectedUrls.has(v.url));

  return (
    <div
      onClick={closeBulkSheet}
      className={`${
        closing ? "qt-backdrop-out pointer-events-none" : "qt-backdrop-in"
      } fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center px-0 sm:px-4`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`${
          closing ? "qt-sheet-out" : "qt-sheet-in"
        } w-full max-w-[620px] max-h-[88vh] flex flex-col rounded-t-[28px] bg-[var(--surface-low)] border-t border-x border-[var(--outline-variant)]/80 shadow-[0_-12px_40px_rgba(0,0,0,0.45)] overflow-hidden`}
      >
        {/* Android Bottom Sheet Drag Handle */}
        <div
          onClick={closeBulkSheet}
          title="Close"
          className="flex justify-center pt-3 pb-1.5 cursor-pointer shrink-0 group"
        >
          <div className="w-9 h-1 rounded-full bg-[var(--on-surface-variant)]/40 group-hover:bg-[var(--on-surface-variant)]/70 transition-colors" />
        </div>

        {/* Header */}
        <div className="px-5 pt-1 pb-3 flex items-center gap-2 shrink-0">
          {activeJob ? (
            <>
              <button
                onClick={() => {
                  setActiveJobId(null);
                  setStatusFilter(null);
                }}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold truncate">{activeJob.name}</h2>
                <p className="text-xs text-[var(--on-surface-variant)] truncate">
                  {finishedCount} of {activeJob.items.length} done · folder “{activeJob.folder}”
                </p>
              </div>
              <button
                onClick={() => setConfirmDeleteId(activeJob.id)}
                title="Remove bulk"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--error)]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                onClick={closeBulkSheet}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          ) : isPlaylistMode ? (
            <>
              <button
                onClick={() => {
                  setPlaylistUrl(null);
                  setPlaylistData(null);
                  setPlaylistError(null);
                }}
                title="Switch to manual bulk links"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              {playlistData?.item.thumbnail && (
                <Thumbnail
                  src={playlistData.item.thumbnail}
                  className="w-14 aspect-video rounded-lg"
                />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold truncate">
                  {playlistData?.item.title || "Loading playlist…"}
                </h2>
                <p className="text-xs text-[var(--on-surface-variant)] truncate">
                  {playlistLoading
                    ? "Fetching videos from YouTube…"
                    : `${selectedUrls.size} of ${playlistVideos.length} selected`}
                </p>
              </div>
              <button
                onClick={closeBulkSheet}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold">Bulk download</h2>
                <p className="text-xs text-[var(--on-surface-variant)]">
                  Paste a YouTube playlist link or multiple video URLs
                </p>
              </div>
              <button
                onClick={closeBulkSheet}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
              >
                <X className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-4 space-y-4">
          {activeJob ? (
            <>
              <div className="h-2 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                <div
                  className="h-full brand-bg transition-all"
                  style={{
                    width: `${
                      activeJob.items.length > 0
                        ? (finishedCount / activeJob.items.length) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(STATE_META) as LinkState[]).map((st) => {
                  const count = activeRows.filter((r) => r.state === st).length;
                  if (count === 0) return null;
                  const meta = STATE_META[st];
                  const active = statusFilter === st;
                  return (
                    <button
                      key={st}
                      onClick={() => setStatusFilter(active ? null : st)}
                      style={{
                        backgroundColor: `${meta.color}${active ? "38" : "1a"}`,
                        color: meta.color,
                      }}
                      className="pressable inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      {count} {meta.label.toLowerCase()}
                    </button>
                  );
                })}
                {retryableCount > 0 && (
                  <button
                    onClick={() => api.retryBulkJob(activeJob.id)}
                    className="pressable ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-high)] hover:bg-[var(--surface-highest)] text-xs font-bold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry {retryableCount}
                  </button>
                )}
              </div>

              {filteredRows.length === 0 ? (
                <EmptyBox title="Nothing here" subtitle="No links with this status" />
              ) : (
                <div className="space-y-1">
                  {filteredRows.map(({ item, state, task, pct }) => {
                    const meta = STATE_META[state];
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          closeBulkSheet();
                          openUrl(item.link);
                        }}
                        className="pressable flex items-center gap-3 p-2 rounded-2xl hover:bg-[var(--surface-high)]/60 cursor-pointer"
                      >
                        <Thumbnail src={task?.thumbnail} className="w-20 aspect-video rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold line-clamp-1">
                            {item.title || task?.title || item.link}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 text-[11px]">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="font-semibold" style={{ color: meta.color }}>
                              {meta.label}
                              {pct !== null ? ` ${pct}%` : ""}
                            </span>
                            <span className="text-[var(--on-surface-variant)] truncate">
                              · {urlHost(item.link)}
                            </span>
                          </div>
                          {(item.message || task?.error) &&
                            (state === "FAILED" || state === "NOT_FOUND") && (
                              <p className="text-[11px] text-[var(--on-surface-variant)] truncate mt-0.5">
                                {item.message || task?.error}
                              </p>
                            )}
                          {pct !== null && (
                            <div className="mt-1.5 h-1 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                              <div className="h-full brand-bg" style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : isPlaylistMode ? (
            playlistLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)]" />
                <p className="text-sm font-medium text-[var(--on-surface-variant)]">
                  Loading playlist videos…
                </p>
              </div>
            ) : playlistError ? (
              <ErrorBox
                message={playlistError}
                onRetry={() => playlistUrl && loadPlaylist(playlistUrl)}
              />
            ) : (
              <>
                {/* Folder name + Quality compact controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/60 focus-within:border-[var(--primary)]">
                    <Folder className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value.slice(0, 60))}
                      placeholder="Folder name"
                      className="flex-1 bg-transparent text-xs font-medium outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/60 focus-within:border-[var(--primary)]">
                    <Search className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
                    <input
                      type="text"
                      value={playlistSearch}
                      onChange={(e) => setPlaylistSearch(e.target.value)}
                      placeholder="Filter videos in playlist…"
                      className="flex-1 bg-transparent text-xs outline-none"
                    />
                    {playlistSearch && (
                      <button onClick={() => setPlaylistSearch("")}>
                        <X className="w-3.5 h-3.5 text-[var(--on-surface-variant)]" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Quality chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {BATCH_QUALITIES.map((q) => (
                    <QtChip
                      key={q.id}
                      label={q.label}
                      selected={quality === q.id}
                      onClick={() => setQuality(q.id)}
                    />
                  ))}
                </div>

                {/* Bulk Selection Toolbar */}
                <div className="flex items-center justify-between pt-1 pb-0.5 border-b border-[var(--outline-variant)]/40">
                  <button
                    onClick={toggleAllVisible}
                    className="pressable inline-flex items-center gap-2 text-xs font-bold text-[var(--primary)] py-1"
                  >
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                        allVisibleSelected
                          ? "bg-[var(--primary)] border-transparent text-[var(--on-primary)]"
                          : "border-[var(--outline)]"
                      }`}
                    >
                      {allVisibleSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <span>{allVisibleSelected ? "Deselect all" : "Select all"}</span>
                  </button>
                  <span className="text-[11px] text-[var(--on-surface-variant)]">
                    Tip: Shift+Click to select a range
                  </span>
                </div>

                {/* Selectable Video Checklist */}
                {visiblePlaylistVideos.length === 0 ? (
                  <EmptyBox title="No matching videos" subtitle="Try clearing the filter." />
                ) : (
                  <div className="space-y-1">
                    {visiblePlaylistVideos.map((v, idx) => {
                      const checked = selectedUrls.has(v.url);
                      return (
                        <div
                          key={v.url}
                          onClick={(e) => togglePlaylistItem(idx, v.url, e.shiftKey)}
                          className={`pressable flex items-center gap-3 p-2 rounded-2xl cursor-pointer transition-colors ${
                            checked
                              ? "bg-[var(--primary)]/10 hover:bg-[var(--primary)]/15"
                              : "hover:bg-[var(--surface-high)]/60 opacity-70"
                          }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                              checked
                                ? "bg-[var(--primary)] border-transparent text-[var(--on-primary)]"
                                : "border-[var(--outline)]"
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                          <span className="text-[11px] font-bold text-[var(--on-surface-variant)] w-5 text-right tabular-nums shrink-0">
                            {idx + 1}
                          </span>
                          <Thumbnail src={v.thumbnail} className="w-20 aspect-video rounded-lg">
                            {v.durationSec > 0 && (
                              <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[9px] font-bold text-white">
                                {formatDuration(v.durationSec)}
                              </span>
                            )}
                          </Thumbnail>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold line-clamp-2 leading-snug">
                              {v.title}
                            </p>
                            {v.uploader && (
                              <p className="text-[11px] text-[var(--on-surface-variant)] truncate mt-0.5">
                                {v.uploader}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )
          ) : (
            <>
              <div>
                <label className="text-xs font-semibold text-[var(--on-surface-variant)]">
                  Folder name
                </label>
                <div className="mt-1.5 flex items-center gap-2.5 px-3.5 h-11 rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/70 focus-within:border-[var(--primary)]">
                  <Folder className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value.slice(0, 60))}
                    placeholder="e.g. Workout songs"
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--on-surface-variant)]">
                  Playlist link or video links (one per line)
                </label>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={5}
                  placeholder={
                    "https://www.youtube.com/playlist?list=PL…\nhttps://youtu.be/…\nhttps://www.tiktok.com/@…/video/…"
                  }
                  className="w-full mt-1.5 p-3.5 rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/70 focus:border-[var(--primary)] text-sm outline-none resize-none"
                />

                {/* Auto-detect YouTube playlist URL pasted in textarea */}
                {detectedPlaylistLink && (
                  <button
                    onClick={() => loadPlaylist(detectedPlaylistLink)}
                    className="pressable mt-2 w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--primary-container)] border border-[var(--primary)]/30 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ListVideo className="w-4 h-4 text-[var(--primary)] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--on-bg)]">
                          YouTube playlist detected
                        </p>
                        <p className="text-[11px] text-[var(--on-surface-variant)] truncate">
                          Load videos to pick & bulk-select from this playlist
                        </p>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold shrink-0">
                      Load
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between mt-1.5 gap-2">
                  <span className="text-xs font-semibold text-[var(--on-surface-variant)]">
                    {links.length === 0
                      ? "No links yet"
                      : `${links.length} ${links.length === 1 ? "link" : "links"}`}
                    {fileNote ? ` · ${fileNote}` : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    {text && (
                      <button
                        onClick={() => {
                          setText("");
                          setFileNote(null);
                        }}
                        className="pressable px-2.5 py-1 rounded-full text-xs font-semibold text-[var(--on-surface-variant)] hover:bg-[var(--surface-high)]"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      onClick={openTxtFile}
                      className="pressable inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-[var(--primary)] hover:bg-[var(--surface-high)]"
                    >
                      <FileText className="w-3.5 h-3.5" /> Open .txt
                    </button>
                  </div>
                </div>

                {hostCounts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {hostCounts.map(([host, count]) => (
                      <span
                        key={host}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-high)] text-xs font-medium"
                      >
                        <Globe className="w-3 h-3 text-[var(--primary)]" />
                        {host} {count}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--on-surface-variant)] mb-2">
                  Quality
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {BATCH_QUALITIES.map((q) => (
                    <QtChip
                      key={q.id}
                      label={q.label}
                      selected={quality === q.id}
                      onClick={() => setQuality(q.id)}
                    />
                  ))}
                </div>
              </div>

              {jobs.length > 0 && (
                <div className="pt-2 border-t border-[var(--outline-variant)]/40 space-y-2">
                  <p className="text-xs font-semibold text-[var(--on-surface-variant)]">
                    Recent bulk downloads
                  </p>
                  {jobs.slice(0, 5).map((job) => {
                    const rows = job.items.map((i) => computeRowState(i, tasksById));
                    const done = rows.filter(
                      (r) =>
                        r.state !== "WAITING" &&
                        r.state !== "CHECKING" &&
                        r.state !== "DOWNLOADING",
                    ).length;
                    const pct =
                      job.items.length > 0 ? Math.round((done / job.items.length) * 100) : 0;
                    return (
                      <button
                        key={job.id}
                        onClick={() => {
                          setActiveJobId(job.id);
                          setStatusFilter(null);
                        }}
                        className="pressable w-full text-left rounded-2xl bg-[var(--surface-high)]/70 hover:bg-[var(--surface-high)] p-3 transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-[var(--primary-container)] text-[var(--primary)] flex items-center justify-center shrink-0">
                            <Folder className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">{job.name}</p>
                            <p className="text-[11px] text-[var(--on-surface-variant)]">
                              {done}/{job.items.length} links · {job.quality}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[var(--on-surface-variant)]" />
                        </div>
                        <div className="mt-2 h-1 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                          <div className="h-full brand-bg" style={{ width: `${pct}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Bottom Action CTA */}
        {!activeJob && isPlaylistMode && !playlistLoading && playlistVideos.length > 0 && (
          <div className="px-5 pt-2.5 pb-4 shrink-0 bg-[var(--surface-low)] border-t border-[var(--outline-variant)]/40">
            <PillButton
              label={
                selectedUrls.size === 0
                  ? "Select videos to download"
                  : `Download ${selectedUrls.size} ${
                      selectedUrls.size === 1 ? "video" : "videos"
                    }`
              }
              onClick={handleStartPlaylistBulk}
              icon={<Download className="w-4 h-4" />}
              disabled={selectedUrls.size === 0 || starting}
              className="w-full"
            />
          </div>
        )}

        {!activeJob && !isPlaylistMode && (
          <div className="px-5 pt-2.5 pb-4 shrink-0 bg-[var(--surface-low)]">
            <PillButton
              label={
                links.length === 0
                  ? "Add links to start"
                  : detectedPlaylistLink && links.length === 1
                  ? "Load playlist videos"
                  : `Download ${links.length} ${links.length === 1 ? "link" : "links"}`
              }
              onClick={() => {
                if (detectedPlaylistLink && links.length === 1) {
                  loadPlaylist(detectedPlaylistLink);
                } else {
                  handleStartManualBulk();
                }
              }}
              icon={
                detectedPlaylistLink && links.length === 1 ? (
                  <ListVideo className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )
              }
              disabled={links.length === 0 || starting}
              className="w-full"
            />
          </div>
        )}
      </div>

      {confirmDeleteId !== null && (
        <ConfirmDialog
          title="Remove this bulk?"
          message="The bulk list is removed. Files already downloaded stay in the folder."
          confirmLabel="Remove"
          destructive
          onConfirm={() => {
            api.deleteBulkJob(confirmDeleteId);
            setConfirmDeleteId(null);
            setActiveJobId(null);
            loadJobs();
          }}
          onCancel={() => setConfirmDeleteId(null)}
        />
      )}
    </div>
  );
};
