import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  Music,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { extractUrls } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { QueueItem } from "../../types";
import { QueueRow } from "./QueueRow";

interface ContextMenuState {
  x: number;
  y: number;
  target: QueueItem;
}

export const QueueList: React.FC = () => {
  const {
    items,
    filteredItems,
    selectedUids,
    selectRow,
    clearSelection,
    addUrls,
    pasteFromClipboard,
    startItem,
    pauseItem,
    resetItem,
    removeItems,
    toggleItemAudioOnly,
    locateFile,
    openFileInPlayer,
    openSystemFile,
    openInBrowser,
    copyText,
    setModal,
    filterTab,
    setFilterTab,
  } = useDownloader();

  const [dragActive, setDragActive] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close context menu on outside click / scroll
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", close);
    };
  }, [ctxMenu]);

  // 100% Drag & Drop support (URLs, text, or .txt files)
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!dragActive) setDragActive(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragActive(false);
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);

    const uriList = e.dataTransfer.getData("text/uri-list");
    const plain = e.dataTransfer.getData("text/plain");
    const urls = extractUrls(`${uriList}\n${plain}`);
    if (urls.length > 0) {
      await addUrls(urls);
      return;
    }

    // Dropped .txt file of links
    const files = Array.from(e.dataTransfer.files || []);
    const collected: string[] = [];
    for (const f of files) {
      if (f.name.endsWith(".txt") || f.type.startsWith("text/")) {
        const text = await f.text().catch(() => "");
        collected.push(...extractUrls(text));
      }
    }
    if (collected.length > 0) {
      await addUrls(collected);
    }
  };

  const openContextMenu = (e: React.MouseEvent, item: QueueItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedUids.has(item.uid)) {
      selectRow(item.uid);
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuW = 225;
    const menuH = 340;
    const x = Math.min(e.clientX, vw - menuW - 8);
    const y = Math.min(e.clientY, vh - menuH - 8);
    setCtxMenu({ x: Math.max(8, x), y: Math.max(8, y), target: item });
  };

  // Multi-selection helper for context menu actions
  const actionUids = (target: QueueItem) =>
    selectedUids.has(target.uid) && selectedUids.size > 1
      ? Array.from(selectedUids)
      : [target.uid];

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={() => clearSelection()}
      className="relative flex-1 min-h-0 overflow-y-auto bg-[var(--mh-window-bg)]"
    >
      {/* Drag & Drop Full Overlay */}
      {dragActive && (
        <div className="absolute inset-2 z-40 rounded-xl border-2 border-dashed border-[var(--mh-accent)] bg-[var(--mh-accent-soft)] backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 pointer-events-none">
          <div className="w-12 h-12 rounded-full bg-[var(--mh-accent)] text-white flex items-center justify-center shadow-lg">
            <ArrowDown className="w-6 h-6 stroke-[2.5]" />
          </div>
          <p className="text-[15px] font-bold text-[var(--mh-accent)]">
            Drop link or text file to add to download queue
          </p>
          <p className="text-[12px] text-[var(--mh-text-muted)]">
            Supports YouTube videos, playlists, channels & 1,000+ sites
          </p>
        </div>
      )}

      {items.length === 0 ? (
        /* Authentic MediaHuman v4.0 Minimal Drop Zone */
        <div
          onClick={(e) => {
            e.stopPropagation();
            pasteFromClipboard(e.altKey);
          }}
          title="Click to paste link from clipboard (or drag & drop a link here)"
          className="h-full flex flex-col items-center justify-center px-6 py-8 text-center cursor-pointer group select-none"
        >
          {/* Dashed Rounded-Square Drop Icon */}
          <svg
            viewBox="0 0 80 80"
            className="w-[74px] h-[74px] mb-4 text-[var(--mh-text-muted)]/70 group-hover:text-[var(--mh-text)] transition-colors"
            fill="none"
          >
            <rect
              x="7"
              y="7"
              width="66"
              height="66"
              rx="15"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeDasharray="13 7"
              strokeLinecap="round"
            />
            <path
              d="M40 23V49"
              stroke="currentColor"
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <path
              d="M27.5 40.5L40 54.5L52.5 40.5"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>

          <h2 className="text-[22px] font-semibold tracking-tight text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] transition-colors mb-1.5">
            Drop zone
          </h2>
          <p className="text-[13px] text-[var(--mh-text-subtle)]">
            Drop link here or Paste it from the clipboard
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center px-6 text-center">
          <p className="text-[13.5px] font-medium text-[var(--mh-text-muted)] mb-2">
            No items in this view
          </p>
          {filterTab !== "ALL" && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFilterTab("ALL");
              }}
              className="mh-pill-btn h-[28px] px-3 rounded-md text-[12px] font-medium text-[var(--mh-accent)]"
            >
              Show all ({items.length})
            </button>
          )}
        </div>
      ) : (
        <div className="pb-2">
          {filteredItems.map((item, idx) => (
            <QueueRow
              key={item.uid}
              item={item}
              index={idx}
              selected={selectedUids.has(item.uid)}
              onSelect={(e) => {
                e.stopPropagation();
                selectRow(item.uid, {
                  ctrl: e.ctrlKey || e.metaKey,
                  shift: e.shiftKey,
                });
              }}
              onContextMenu={(e) => openContextMenu(e, item)}
            />
          ))}
        </div>
      )}

      {/* RIGHT-CLICK CONTEXT MENU (Exact MediaHuman Commands) */}
      {ctxMenu && (
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="mh-menu mh-pop-in fixed z-[80] w-[225px] rounded-lg py-1 select-none"
        >
          {actionUids(ctxMenu.target).length > 1 && (
            <div className="px-3 py-1 text-[11px] font-semibold text-[var(--mh-text-subtle)] border-b border-[var(--mh-row-border)] mb-1">
              {actionUids(ctxMenu.target).length} items selected
            </div>
          )}

          {ctxMenu.target.state === "EXISTS" ? (
            <CtxItem
              icon={<ArrowDown className="w-3.5 h-3.5 text-[var(--mh-warning)]" />}
              label="Force download"
              onClick={() => {
                const ids = actionUids(ctxMenu.target);
                setCtxMenu(null);
                ids.forEach((id) => startItem(id, true));
              }}
            />
          ) : ctxMenu.target.state === "DOWNLOADING" || ctxMenu.target.state === "QUEUED" ? (
            <CtxItem
              icon={<Pause className="w-3.5 h-3.5" />}
              label="Pause"
              onClick={() => {
                const ids = actionUids(ctxMenu.target);
                setCtxMenu(null);
                ids.forEach((id) => pauseItem(id));
              }}
            />
          ) : ctxMenu.target.state !== "COMPLETED" ? (
            <CtxItem
              icon={<ArrowDown className="w-3.5 h-3.5 text-[var(--mh-accent)]" />}
              label="Start download"
              onClick={() => {
                const ids = actionUids(ctxMenu.target);
                setCtxMenu(null);
                ids.forEach((id) => startItem(id, false));
              }}
            />
          ) : null}

          {ctxMenu.target.state === "COMPLETED" && ctxMenu.target.filePath && (
            <>
              <CtxItem
                icon={<Play className="w-3.5 h-3.5 text-[var(--mh-accent)]" />}
                label="Open in player"
                onClick={() => {
                  const t = ctxMenu.target;
                  setCtxMenu(null);
                  openFileInPlayer({
                    title: t.title,
                    filePath: t.filePath!,
                    isVideo: !t.audioOnly,
                    artwork: t.thumbnail,
                  });
                }}
              />
              <CtxItem
                icon={<ExternalLink className="w-3.5 h-3.5" />}
                label="Open with system player"
                onClick={() => {
                  const p = ctxMenu.target.filePath!;
                  setCtxMenu(null);
                  openSystemFile(p);
                }}
              />
            </>
          )}

          {(ctxMenu.target.filePath || ctxMenu.target.existingFilePath) && (
            <CtxItem
              icon={<FolderOpen className="w-3.5 h-3.5" />}
              label="Locate in folder"
              onClick={() => {
                const p = ctxMenu.target.filePath || ctxMenu.target.existingFilePath!;
                setCtxMenu(null);
                locateFile(p);
              }}
            />
          )}

          <div className="my-1 border-t border-[var(--mh-row-border)]" />

          <CtxItem
            icon={<Tag className="w-3.5 h-3.5" />}
            label="Edit tags & title…"
            onClick={() => {
              const uid = ctxMenu.target.uid;
              setCtxMenu(null);
              setModal({ type: "tags", uid });
            }}
          />

          {ctxMenu.target.state !== "COMPLETED" &&
            ctxMenu.target.state !== "DOWNLOADING" &&
            ctxMenu.target.durationSec > 0 && (
              <CtxItem
                icon={<Scissors className="w-3.5 h-3.5" />}
                label="Cut / trim clip…"
                onClick={() => {
                  const uid = ctxMenu.target.uid;
                  setCtxMenu(null);
                  setModal({ type: "clip", uid });
                }}
              />
            )}

          {ctxMenu.target.state !== "COMPLETED" && ctxMenu.target.state !== "DOWNLOADING" && (
            <CtxItem
              icon={
                ctxMenu.target.audioOnly ? (
                  <Film className="w-3.5 h-3.5" />
                ) : (
                  <Music className="w-3.5 h-3.5" />
                )
              }
              label={ctxMenu.target.audioOnly ? "Switch to Video" : "Switch to Audio only"}
              onClick={() => {
                const ids = actionUids(ctxMenu.target);
                setCtxMenu(null);
                ids.forEach((id) => toggleItemAudioOnly(id));
              }}
            />
          )}

          {ctxMenu.target.url && (
            <>
              <CtxItem
                icon={<Globe className="w-3.5 h-3.5" />}
                label="Open in browser"
                onClick={() => {
                  const u = ctxMenu.target.url;
                  setCtxMenu(null);
                  openInBrowser(u);
                }}
              />
              <CtxItem
                icon={<Copy className="w-3.5 h-3.5" />}
                label="Copy link"
                onClick={() => {
                  const u = ctxMenu.target.url;
                  setCtxMenu(null);
                  copyText(u, "Link copied");
                }}
              />
            </>
          )}

          <div className="my-1 border-t border-[var(--mh-row-border)]" />

          <CtxItem
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            label="Reset"
            onClick={() => {
              const ids = actionUids(ctxMenu.target);
              setCtxMenu(null);
              ids.forEach((id) => resetItem(id));
            }}
          />

          <CtxItem
            icon={<X className="w-3.5 h-3.5" />}
            label="Remove from list"
            onClick={() => {
              const ids = actionUids(ctxMenu.target);
              setCtxMenu(null);
              removeItems(ids, false);
            }}
          />

          {ctxMenu.target.state === "COMPLETED" && (
            <CtxItem
              icon={<Trash2 className="w-3.5 h-3.5" />}
              label="Move to trash (delete file)"
              danger
              onClick={() => {
                const ids = actionUids(ctxMenu.target);
                setCtxMenu(null);
                removeItems(ids, true);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

const CtxItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon, label, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full px-3 py-1.5 flex items-center gap-2.5 text-[12.5px] text-left transition-colors cursor-pointer ${
      danger
        ? "text-[var(--mh-danger)] hover:bg-[var(--mh-danger)]/10"
        : "text-[var(--mh-text)] hover:bg-[var(--mh-accent)] hover:text-white"
    }`}
  >
    <span className="shrink-0">{icon}</span>
    <span className="truncate">{label}</span>
  </button>
);
