import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Link as LinkIcon,
  ListChecks,
  MoreVertical,
  Music,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api, formatBytes, formatDuration, formatSpeed } from "../api";
import { Badge, ConfirmDialog, EmptyBox, QtChip, QtTopBar, Thumbnail } from "../components/Ui";
import { useApp } from "../state/AppContext";
import type { DownloadTask } from "../types";

type LibFilter = "ALL" | "VIDEO" | "MUSIC" | "ACTIVE" | "FAILED";

const FILTERS: { id: LibFilter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "VIDEO", label: "Videos" },
  { id: "MUSIC", label: "Music" },
  { id: "ACTIVE", label: "Downloading" },
  { id: "FAILED", label: "Failed" },
];

export const LibraryScreen: React.FC = () => {
  const { back, openBulkSheet, downloads, speeds, playLocalTask, openUrl, showToast, settings } = useApp();
  const [filter, setFilter] = useState<LibFilter>("ALL");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DownloadTask | null>(null);

  const tasks = useMemo(() => {
    return downloads
      .filter((t) => {
        switch (filter) {
          case "VIDEO":
            return t.contentType === "VIDEO" && t.status === "COMPLETED";
          case "MUSIC":
            return t.contentType === "AUDIO" && t.status === "COMPLETED";
          case "ACTIVE":
            return (
              t.status === "QUEUED" ||
              t.status === "RUNNING" ||
              t.status === "MERGING" ||
              t.status === "WAITING_NETWORK" ||
              t.status === "PAUSED"
            );
          case "FAILED":
            return t.status === "FAILED";
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const aDone = a.status === "COMPLETED" ? 1 : 0;
        const bDone = b.status === "COMPLETED" ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.createdAt - a.createdAt;
      });
  }, [downloads, filter]);

  const activeCount = downloads.filter(
    (t) =>
      t.status === "RUNNING" ||
      t.status === "QUEUED" ||
      t.status === "MERGING" ||
      t.status === "WAITING_NETWORK",
  ).length;
  const resumableCount = downloads.filter(
    (t) => t.status === "PAUSED" || t.status === "FAILED",
  ).length;

  const openFolder = async () => {
    const firstPath = downloads[0]?.filePath || settings.downloadDir;
    if (firstPath) {
      await api.showInFolder(firstPath);
    } else {
      const tools = await api.getToolsStatus();
      await api.showInFolder(tools.defaultDownloadDir);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden" onClick={() => setMenuId(null)}>
      <QtTopBar
        title="Library"
        onBack={back}
        actions={
          <>
            <button
              onClick={() => openBulkSheet()}
              title="Bulk download"
              className="pressable w-9 h-9 rounded-full hover:bg-[var(--surface-high)] flex items-center justify-center"
            >
              <ListChecks className="w-4 h-4" />
            </button>
            {activeCount > 0 && (
              <button
                onClick={() => api.pauseAllDownloads()}
                title="Pause all"
                className="pressable w-9 h-9 rounded-full hover:bg-[var(--surface-high)] flex items-center justify-center"
              >
                <Pause className="w-4 h-4" />
              </button>
            )}
            {resumableCount > 0 && (
              <button
                onClick={() => api.resumeAllDownloads()}
                title="Resume all"
                className="pressable w-9 h-9 rounded-full hover:bg-[var(--surface-high)] flex items-center justify-center"
              >
                <Play className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={openFolder}
              title="Open download folder"
              className="pressable w-9 h-9 rounded-full hover:bg-[var(--surface-high)] flex items-center justify-center"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
          </>
        }
      />

      <div className="shrink-0 flex items-center gap-2 px-5 py-2.5 overflow-x-auto no-scrollbar border-b border-[var(--outline-variant)]/30">
        {FILTERS.map((f) => (
          <QtChip key={f.id} label={f.label} selected={filter === f.id} onClick={() => setFilter(f.id)} />
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {tasks.length === 0 ? (
          <EmptyBox
            title="No downloads yet"
            subtitle="Search or paste a link on the Download tab, then choose a quality."
            icon={<CheckCircle2 className="w-7 h-7" />}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {tasks.map((t) => {
              const done = t.status === "COMPLETED";
              const total = t.totalBytes + Math.max(0, t.audioTotalBytes);
              const downloaded = t.downloadedBytes + t.audioDownloadedBytes;
              const pct =
                done
                  ? 100
                  : total > 0
                  ? Math.min(100, Math.max(0, (downloaded / total) * 100))
                  : 0;
              const speed = speeds[t.id] ?? t.speedBps ?? 0;

              return (
                <div
                  key={t.id}
                  className="group flex flex-col rounded-2xl p-2 hover:bg-[var(--surface-low)] transition-colors"
                >
                  <div
                    onClick={() => {
                      if (done) playLocalTask(t);
                      else if (t.status === "PAUSED" || t.status === "FAILED") api.resumeDownload(t.id);
                    }}
                    className="pressable relative cursor-pointer"
                  >
                    <Thumbnail src={t.thumbnail} className="w-full aspect-video rounded-2xl">
                      {t.contentType === "AUDIO" && (
                        <div className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                          <Music className="w-3.5 h-3.5" />
                        </div>
                      )}
                      {done && t.durationSec > 0 && (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[11px] font-bold text-white">
                          {formatDuration(t.durationSec)}
                        </span>
                      )}
                      {!done && (
                        <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                          {t.status === "PAUSED" ? (
                            <Pause className="w-9 h-9 text-white" />
                          ) : t.status === "FAILED" ? (
                            <AlertCircle className="w-9 h-9 text-[#FF6B6B]" />
                          ) : t.status === "MERGING" ? (
                            <RefreshCw className="w-9 h-9 text-white animate-spin" />
                          ) : (
                            <Download className="w-9 h-9 text-white animate-bounce" />
                          )}
                        </div>
                      )}
                    </Thumbnail>
                  </div>

                  <div className="flex items-start gap-2 pt-2.5 px-0.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold line-clamp-2 leading-snug">{t.title}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        {t.quality && <Badge text={t.quality} />}
                        <span
                          className={`text-xs truncate ${
                            t.status === "FAILED"
                              ? "text-[var(--error)]"
                              : "text-[var(--on-surface-variant)]"
                          }`}
                        >
                          {statusText(t, speed, pct)}
                        </span>
                      </div>
                    </div>

                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setMenuId(menuId === t.id ? null : t.id)}
                        className="pressable w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {menuId === t.id && (
                        <div className="absolute right-0 top-9 z-30 min-w-[195px] rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)] py-1.5 shadow-2xl">
                          {done && (
                            <MenuBtn
                              icon={<Play className="w-4 h-4" />}
                              label="Play"
                              onClick={() => {
                                setMenuId(null);
                                playLocalTask(t);
                              }}
                            />
                          )}
                          {done && (
                            <MenuBtn
                              icon={<ExternalLink className="w-4 h-4" />}
                              label="Open with system player"
                              onClick={() => {
                                setMenuId(null);
                                api.openWithSystem(t.filePath);
                              }}
                            />
                          )}
                          <MenuBtn
                            icon={<FolderOpen className="w-4 h-4" />}
                            label="Show in folder"
                            onClick={() => {
                              setMenuId(null);
                              api.showInFolder(t.filePath);
                            }}
                          />
                          {(t.status === "RUNNING" || t.status === "QUEUED") && (
                            <MenuBtn
                              icon={<Pause className="w-4 h-4" />}
                              label="Pause"
                              onClick={() => {
                                setMenuId(null);
                                api.pauseDownload(t.id);
                              }}
                            />
                          )}
                          {(t.status === "PAUSED" || t.status === "FAILED") && (
                            <MenuBtn
                              icon={<RefreshCw className="w-4 h-4" />}
                              label={t.status === "FAILED" ? "Retry" : "Resume"}
                              onClick={() => {
                                setMenuId(null);
                                api.resumeDownload(t.id);
                              }}
                            />
                          )}
                          {t.pageUrl && (
                            <MenuBtn
                              icon={<LinkIcon className="w-4 h-4" />}
                              label="Go to video page"
                              onClick={() => {
                                setMenuId(null);
                                openUrl(t.pageUrl!);
                              }}
                            />
                          )}
                          <MenuBtn
                            icon={<Trash2 className="w-4 h-4 text-[var(--error)]" />}
                            label={done ? "Remove" : "Cancel download"}
                            onClick={() => {
                              setMenuId(null);
                              if (done) setConfirmDelete(t);
                              else api.removeDownloads([t.id], false);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {!done && t.status !== "FAILED" && (
                    <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
                      <div
                        className="h-full brand-bg transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title="Remove download?"
          message={`Remove "${confirmDelete.title}" from Library and delete the file from disk?`}
          confirmLabel="Delete file"
          destructive
          onConfirm={async () => {
            await api.removeDownloads([confirmDelete.id], true);
            setConfirmDelete(null);
            showToast("Deleted");
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
};

const MenuBtn: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({
  icon,
  label,
  onClick,
}) => (
  <button
    onClick={onClick}
    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium hover:bg-[var(--surface-highest)] text-left"
  >
    {icon}
    <span>{label}</span>
  </button>
);

function statusText(t: DownloadTask, speed: number, pct: number): string {
  switch (t.status) {
    case "COMPLETED":
      return [formatBytes(t.totalBytes), t.sourceHost].filter((x) => x && x !== "--").join(" · ");
    case "RUNNING": {
      const total = t.totalBytes + Math.max(0, t.audioTotalBytes);
      const done = t.downloadedBytes + t.audioDownloadedBytes;
      return `${formatBytes(done)} / ${total > 0 ? formatBytes(total) : "…"} · ${formatSpeed(speed)}`;
    }
    case "QUEUED":
      return t.startAfter > Date.now()
        ? `Scheduled ${new Date(t.startAfter).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : "Waiting…";
    case "WAITING_NETWORK":
      return "Waiting for internet";
    case "MERGING":
      return "Finishing with FFmpeg…";
    case "PAUSED":
      return `Paused · ${Math.round(pct)}%`;
    case "FAILED":
      return t.error || "Download failed";
  }
}
