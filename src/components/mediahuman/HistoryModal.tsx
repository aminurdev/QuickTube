import React, { useEffect, useMemo, useState } from "react";
import { save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import {
  Download,
  FileDown,
  Film,
  FolderOpen,
  History,
  Music,
  Play,
  RotateCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api, formatBytes, formatDuration } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { DownloadTask } from "../../types";
import { exportHistoryToCsv, isTauriRuntime } from "../../utils/mediahuman";

export const HistoryModal: React.FC = () => {
  const {
    locateFile,
    openFileInPlayer,
    addUrls,
    showToast,
    setModal,
  } = useDownloader();

  const [history, setHistory] = useState<DownloadTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      if (isTauriRuntime()) {
        const list = await api.listDownloadHistory();
        setHistory(list);
      } else {
        setHistory([]);
      }
    } catch {
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history;
    return history.filter((t) =>
      `${t.title} ${t.quality || ""} ${t.sourceHost || ""} ${t.filePath}`
        .toLowerCase()
        .includes(q),
    );
  }, [history, query]);

  const handleExport = async (format: "csv" | "json") => {
    const content =
      format === "csv"
        ? exportHistoryToCsv(filtered)
        : JSON.stringify(filtered, null, 2);

    if (isTauriRuntime()) {
      try {
        const outPath = await saveFileDialog({
          defaultPath: `quicktube-history.${format}`,
          filters: [
            {
              name: format === "csv" ? "CSV Spreadsheet" : "JSON File",
              extensions: [format],
            },
          ],
        });
        if (outPath) {
          await api.writeTextFile(outPath, content);
          showToast(`Exported ${filtered.length} records to ${format.toUpperCase()}`, "success");
        }
      } catch (e: unknown) {
        showToast(`Export failed: ${String(e)}`, "error");
      }
    } else {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quicktube-history.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${format.toUpperCase()}`, "success");
    }
  };

  const handleClearHistory = async () => {
    if (isTauriRuntime()) {
      await api.clearDownloadHistory().catch(() => {});
    }
    setHistory([]);
    setConfirmClear(false);
    showToast("Download history cleared (files on disk were kept)");
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[700px] h-[500px] max-h-[85vh] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--mh-accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">
              History Browser ({history.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Export bar */}
        <div className="px-4 py-2 border-b border-[var(--mh-row-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 max-w-[300px]">
            <Search className="w-3.5 h-3.5 text-[var(--mh-text-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search download history…"
              className="w-full h-[28px] pl-8 pr-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12px] outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() => handleExport("csv")}
              className="mh-pill-btn h-[28px] px-2.5 rounded-md text-[11.5px] font-medium flex items-center gap-1 disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={!filtered.length}
              onClick={() => handleExport("json")}
              className="mh-pill-btn h-[28px] px-2.5 rounded-md text-[11.5px] font-medium flex items-center gap-1 disabled:opacity-40"
            >
              <FileDown className="w-3.5 h-3.5" />
              JSON
            </button>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--mh-row-border)]">
          {loading ? (
            <div className="py-12 text-center text-[12.5px] text-[var(--mh-text-muted)]">
              Loading history…
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center">
              <History className="w-8 h-8 text-[var(--mh-text-subtle)] mx-auto mb-2 opacity-60" />
              <p className="text-[13px] font-medium text-[var(--mh-text)]">No download history yet</p>
              <p className="text-[12px] text-[var(--mh-text-muted)] mt-0.5">
                Completed downloads appear here for quick access and duplicate detection.
              </p>
            </div>
          ) : (
            filtered.map((t) => {
              const isAudio = t.contentType === "AUDIO" || t.extractAudio;
              return (
                <div
                  key={t.id}
                  className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-[var(--mh-row-hover)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-8 h-8 rounded-md bg-[var(--surface)] flex items-center justify-center shrink-0 overflow-hidden">
                      {t.thumbnail ? (
                        <img src={t.thumbnail} alt="" className="w-full h-full object-cover" />
                      ) : isAudio ? (
                        <Music className="w-4 h-4 text-[var(--mh-accent)]" />
                      ) : (
                        <Film className="w-4 h-4 text-[var(--mh-accent)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-[var(--mh-text)] truncate">
                        {t.title}
                      </p>
                      <p className="text-[11px] text-[var(--mh-text-muted)] truncate tabular-nums">
                        {t.quality ? `${t.quality} · ` : ""}
                        {t.totalBytes > 0 ? `${formatBytes(t.totalBytes)} · ` : ""}
                        {t.durationSec > 0 ? `${formatDuration(t.durationSec)} · ` : ""}
                        {t.completedAt ? new Date(t.completedAt).toLocaleString() : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        openFileInPlayer({
                          title: t.title,
                          filePath: t.filePath,
                          isVideo: !isAudio,
                          artwork: t.thumbnail,
                        })
                      }
                      title="Open in player"
                      className="mh-pill-btn w-[26px] h-[26px] rounded-md flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-accent)]"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => locateFile(t.filePath)}
                      title="Locate in folder"
                      className="mh-pill-btn w-[26px] h-[26px] rounded-md flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-accent)]"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                    {t.pageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setModal(null);
                          addUrls([t.pageUrl!]);
                        }}
                        title="Add link back to queue"
                        className="mh-pill-btn w-[26px] h-[26px] rounded-md flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-accent)]"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between shrink-0">
          {confirmClear ? (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-[var(--mh-danger)] font-medium">
                Clear all history records?
              </span>
              <button
                type="button"
                onClick={handleClearHistory}
                className="h-[26px] px-2.5 rounded-md bg-[var(--mh-danger)] text-white text-[11.5px] font-semibold cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="mh-pill-btn h-[26px] px-2.5 rounded-md text-[11.5px]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={!history.length}
              onClick={() => setConfirmClear(true)}
              className="mh-pill-btn h-[28px] px-2.5 rounded-md text-[12px] font-medium text-[var(--mh-danger)] flex items-center gap-1.5 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear history
            </button>
          )}
          <button
            type="button"
            onClick={() => setModal(null)}
            className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 hidden" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
