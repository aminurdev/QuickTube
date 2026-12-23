import React, { useCallback, useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import {
  ChevronRight,
  Download,
  FileText,
  Folder,
  Globe,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, extractUrls, urlHost } from "../api";
import {
  ConfirmDialog,
  EmptyBox,
  PillButton,
  QtCard,
  QtChip,
  QtTopBar,
  Thumbnail,
} from "../components/Ui";
import { useApp } from "../state/AppContext";
import { BATCH_QUALITIES, type BulkItem, type BulkJob, type DownloadTask } from "../types";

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

export const BulkScreen: React.FC<{ initialText?: string; initialName?: string }> = ({
  initialText = "",
  initialName = "",
}) => {
  const { back, navigate, replace, downloads, showToast } = useApp();
  const [name, setName] = useState(initialName);
  const [text, setText] = useState(initialText);
  const [quality, setQuality] = useState("P720");
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [jobs, setJobs] = useState<BulkJob[]>([]);

  const loadJobs = useCallback(() => {
    api.listBulkJobs().then(setJobs).catch(() => {});
  }, []);

  useEffect(() => {
    loadJobs();
    const unlisten = listen("bulk-updated", loadJobs);
    return () => {
      unlisten.then((f) => f());
    };
  }, [loadJobs]);

  const links = useMemo(() => extractUrls(text), [text]);
  const hostCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of links) {
      const h = urlHost(l) || "Web";
      map.set(h, (map.get(h) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [links]);

  const tasksById = useMemo(() => new Map(downloads.map((d) => [d.id, d])), [downloads]);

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

  const handleStart = async () => {
    if (links.length === 0 || starting) return;
    setStarting(true);
    try {
      const id = await api.startBulkJob(name, links, quality);
      replace({ name: "bulkJob", id });
    } catch (e: unknown) {
      showToast(String(e));
      setStarting(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar title="Bulk download" subtitle="Many links at once, saved in one folder" onBack={back} />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-[780px] mx-auto space-y-6 pb-10">
          <QtCard className="p-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-[var(--on-surface-variant)]">
                Folder name
              </label>
              <div className="mt-1.5 flex items-center gap-2.5 px-3.5 h-11 rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/70 focus-within:border-[var(--primary)]">
                <Folder className="w-4 h-4 text-[var(--on-surface-variant)]" />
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
                Links, one per line
              </label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                placeholder={
                  "https://youtu.be/…\nhttps://www.tiktok.com/@…/video/…\nhttps://www.instagram.com/reel/…"
                }
                className="w-full mt-1.5 p-3.5 rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)]/70 focus:border-[var(--primary)] text-sm outline-none resize-y"
              />
              <div className="flex items-center justify-between mt-2 gap-2">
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
                      className="pressable px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--on-surface-variant)] hover:bg-[var(--surface-high)]"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    onClick={openTxtFile}
                    className="pressable inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--primary)] hover:bg-[var(--surface-high)]"
                  >
                    <FileText className="w-3.5 h-3.5" /> Open .txt
                  </button>
                </div>
              </div>

              {hostCounts.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2.5">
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
              <p className="text-xs font-semibold text-[var(--on-surface-variant)] mb-2">Quality</p>
              <div className="flex flex-wrap gap-2">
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

            <PillButton
              label={
                links.length === 0
                  ? "Add links to start"
                  : `Download ${links.length} ${links.length === 1 ? "link" : "links"}`
              }
              onClick={handleStart}
              icon={<Download className="w-4 h-4" />}
              disabled={links.length === 0 || starting}
              className="w-full"
            />
          </QtCard>

          {jobs.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-base font-bold px-1">Your bulk downloads</h2>
              {jobs.map((job) => {
                const rows = job.items.map((i) => computeRowState(i, tasksById));
                const finished = rows.filter(
                  (r) => r.state !== "WAITING" && r.state !== "CHECKING" && r.state !== "DOWNLOADING",
                ).length;
                const pct = job.items.length > 0 ? Math.round((finished / job.items.length) * 100) : 0;
                return (
                  <button
                    key={job.id}
                    onClick={() => navigate({ name: "bulkJob", id: job.id })}
                    className="pressable w-full text-left rounded-[20px] bg-[var(--surface-low)] border border-[var(--outline-variant)]/50 p-4 hover:border-[var(--primary)]/40 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--primary-container)] text-[var(--primary)] flex items-center justify-center shrink-0">
                        <Folder className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold truncate">{job.name}</p>
                        <p className="text-xs text-[var(--on-surface-variant)]">
                          {job.items.length} links · {job.quality}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--on-surface-variant)]" />
                    </div>
                    <div className="mt-3 h-1.5 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                      <div className="h-full brand-bg" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export const BulkJobScreen: React.FC<{ id: number }> = ({ id }) => {
  const { back, openUrl, selectRootTab, downloads } = useApp();
  const [job, setJob] = useState<BulkJob | null>(null);
  const [filter, setFilter] = useState<LinkState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(() => {
    api.getBulkJob(id).then(setJob).catch(() => {});
  }, [id]);

  useEffect(() => {
    load();
    const unlisten = listen("bulk-updated", load);
    return () => {
      unlisten.then((f) => f());
    };
  }, [load]);

  const tasksById = useMemo(() => new Map(downloads.map((d) => [d.id, d])), [downloads]);
  const rows = useMemo(
    () => (job?.items ?? []).map((item) => ({ item, ...computeRowState(item, tasksById) })),
    [job, tasksById],
  );

  const finished = rows.filter(
    (r) => r.state !== "WAITING" && r.state !== "CHECKING" && r.state !== "DOWNLOADING",
  ).length;
  const retryable = rows.filter((r) => r.state === "FAILED" || r.state === "NOT_FOUND").length;
  const shown = filter ? rows.filter((r) => r.state === filter) : rows;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title={job?.name || "Bulk download"}
        subtitle={
          job ? `${finished} of ${job.items.length} done · folder “${job.folder}”` : undefined
        }
        onBack={back}
        actions={
          <>
            <button
              onClick={() => selectRootTab("library")}
              title="Library"
              className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              title="Remove bulk"
              className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--error)]"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        }
      />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-[820px] mx-auto space-y-4 pb-10">
          {job && (
            <>
              <div className="h-2 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                <div
                  className="h-full brand-bg transition-all"
                  style={{
                    width: `${job.items.length > 0 ? (finished / job.items.length) * 100 : 0}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(STATE_META) as LinkState[]).map((st) => {
                  const count = rows.filter((r) => r.state === st).length;
                  if (count === 0) return null;
                  const meta = STATE_META[st];
                  const active = filter === st;
                  return (
                    <button
                      key={st}
                      onClick={() => setFilter(active ? null : st)}
                      style={{
                        backgroundColor: `${meta.color}${active ? "38" : "1a"}`,
                        color: meta.color,
                      }}
                      className="pressable inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      {count} {meta.label.toLowerCase()}
                    </button>
                  );
                })}
                {retryable > 0 && (
                  <PillButton
                    label={`Retry ${retryable}`}
                    onClick={() => api.retryBulkJob(id)}
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    secondary
                    className="ml-auto !py-1.5 !px-3.5 !text-xs"
                  />
                )}
              </div>

              {shown.length === 0 ? (
                <EmptyBox title="Nothing here" subtitle="No links with this status" />
              ) : (
                <div className="space-y-1.5">
                  {shown.map(({ item, state, task, pct }) => {
                    const meta = STATE_META[state];
                    return (
                      <div
                        key={item.id}
                        onClick={() => openUrl(item.link)}
                        className="pressable flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[var(--surface-low)] cursor-pointer"
                      >
                        <Thumbnail src={task?.thumbnail} className="w-24 aspect-video rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold line-clamp-1">
                            {item.title || task?.title || item.link}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 text-xs">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="font-semibold" style={{ color: meta.color }}>
                              {meta.label}
                              {pct !== null ? ` ${pct}%` : ""}
                            </span>
                            <span className="text-[var(--on-surface-variant)]">
                              · {urlHost(item.link)}
                            </span>
                          </div>
                          {(item.message || task?.error) &&
                            (state === "FAILED" || state === "NOT_FOUND") && (
                              <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">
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
          )}
        </div>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title="Remove this bulk?"
          message="The bulk list is removed. Files already downloaded stay in the folder."
          confirmLabel="Remove"
          destructive
          onConfirm={() => {
            api.deleteBulkJob(id);
            setConfirmDelete(false);
            back();
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
};
