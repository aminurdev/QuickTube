import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  Check,
  Film,
  ListTree,
  ListVideo,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCw,
  Scissors,
  Search,
  Tag,
  X,
} from "lucide-react";
import { formatBytes, formatDuration, formatDurationMs, formatSpeed } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { DownloadOption, QueueItem } from "../../types";
import { formatEta, formatQualityShort } from "../../utils/mediahuman";

interface QueueRowProps {
  item: QueueItem;
  index: number;
  selected: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

export const QueueRow: React.FC<QueueRowProps> = ({
  item,
  index,
  selected,
  onSelect,
  onContextMenu,
}) => {
  const {
    selectItemOption,
    toggleItemAudioOnly,
    updateItemMeta,
    startItem,
    pauseItem,
    resumeItem,
    removeItems,
    retryItemResolve,
    expandPlaylistForItem,
    splitItemByChapters,
    locateFile,
    openFileInPlayer,
    setModal,
  } = useDownloader();

  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(item.title);
  }, [item.title]);

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  const canEdit =
    item.state === "READY" || item.state === "PAUSED" || item.state === "FAILED" || item.state === "EXISTS";

  const modeOptions = useMemo<DownloadOption[]>(() => {
    if (!item.details) return [];
    if (item.audioOnly) {
      return item.details.options.filter((o) => o.kind === "AUDIO").slice(0, 7);
    }
    return item.details.options
      .filter((o) => o.kind === "VIDEO" && !o.extractAudio)
      .sort((a, b) => b.height - a.height)
      .slice(0, 6);
  }, [item.details, item.audioOnly]);

  const pct =
    item.state === "COMPLETED"
      ? 100
      : item.totalBytes > 0
      ? Math.min(100, Math.max(0, (item.downloadedBytes / item.totalBytes) * 100))
      : 0;

  const hasChapters =
    (item.details?.chapters?.length ?? 0) >= 2 && item.chapterIndex == null && canEdit;
  const hasWholePlaylist = Boolean(item.playlistUrl) && !item.chapterIndex && canEdit;

  const commitTitle = () => {
    setEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== item.title) {
      updateItemMeta(item.uid, { title: trimmed });
    } else {
      setDraftTitle(item.title);
    }
  };

  return (
    <div
      onClick={onSelect}
      onContextMenu={onContextMenu}
      className={`group relative flex items-center gap-3 px-3 py-2 border-b border-[var(--mh-row-border)] transition-colors ${
        selected
          ? "bg-[var(--mh-row-selected)]"
          : index % 2 === 1
          ? "bg-[var(--mh-row-alt)] hover:bg-[var(--mh-row-hover)]"
          : "bg-[var(--mh-row-bg)] hover:bg-[var(--mh-row-hover)]"
      }`}
    >
      {/* LEFT: Thumbnail with hover X remove, playlist badge, chapter badge, duration */}
      <div className="relative w-[112px] h-[63px] rounded-md overflow-hidden bg-[var(--surface-high)] shrink-0 border border-[var(--mh-row-border)]">
        {item.thumbnail ? (
          <img
            src={item.thumbnail}
            alt=""
            loading="lazy"
            onClick={(e) => {
              e.stopPropagation();
              setModal({ type: "tags", uid: item.uid });
            }}
            title="Click to edit cover & tags"
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setModal({ type: "tags", uid: item.uid });
            }}
            className="w-full h-full flex items-center justify-center text-[var(--mh-text-subtle)] cursor-pointer"
          >
            {item.audioOnly ? <Music className="w-6 h-6" /> : <Film className="w-6 h-6" />}
          </div>
        )}

        {/* Top-left hover X Remove button (exact MediaHuman corner cross) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            removeItems([item.uid], false);
          }}
          title="Remove from list (keeps downloaded file)"
          className="absolute top-1 left-1 w-[19px] h-[19px] rounded-full bg-black/72 hover:bg-[var(--mh-danger)] text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <X className="w-3 h-3 stroke-[2.8]" />
        </button>

        {/* Top-right chapter indicator (e.g. 3/10) */}
        {item.chapterIndex != null && item.chapterTotal != null && (
          <span className="absolute top-1 right-1 px-1.5 py-0 rounded bg-[var(--mh-accent)] text-white text-[10px] font-bold leading-[16px] shadow">
            {item.chapterIndex}/{item.chapterTotal}
          </span>
        )}

        {/* Bottom-left platform / playlist badge (iconic MediaHuman corner badge) */}
        {item.fromPlaylist && item.chapterIndex == null ? (
          <span
            title={item.playlistTitle ? `From playlist: ${item.playlistTitle}` : "Part of a playlist"}
            className="absolute bottom-1 left-1 w-[18px] h-[18px] rounded bg-black/75 text-white flex items-center justify-center"
          >
            <ListVideo className="w-3 h-3" />
          </span>
        ) : (
          <PlatformMiniBadge host={item.sourceHost} />
        )}

        {/* Bottom-right duration badge */}
        {item.durationSec > 0 && (
          <span className="absolute bottom-1 right-1 px-1 py-0 rounded bg-black/75 text-white text-[10px] font-semibold leading-[15px] tabular-nums">
            {formatDuration(item.durationSec)}
          </span>
        )}
      </div>

      {/* MIDDLE: Title / Tags + Quality Pills or Progress Bar */}
      <div className="min-w-0 flex-1 flex flex-col justify-center gap-1">
        {/* Line 1: Editable Title + Audio Artist/Tag button */}
        <div className="flex items-center gap-1.5 min-w-0">
          {editingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={draftTitle}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitTitle();
                if (e.key === "Escape") {
                  setDraftTitle(item.title);
                  setEditingTitle(false);
                }
              }}
              className="flex-1 h-[22px] px-1.5 rounded bg-[var(--mh-input-bg)] border border-[var(--mh-accent)] text-[13px] font-semibold text-[var(--mh-text)] outline-none"
            />
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {item.audioOnly && item.artist && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setModal({ type: "tags", uid: item.uid });
                  }}
                  title="Click to edit artist, album, year tags"
                  className="text-[12.5px] font-semibold text-[var(--mh-accent)] hover:underline truncate max-w-[160px] shrink-0 cursor-pointer"
                >
                  {item.artist}
                </button>
              )}
              {item.audioOnly && item.artist && (
                <span className="text-[var(--mh-text-subtle)] text-[12px] shrink-0">—</span>
              )}
              <span
                onClick={(e) => {
                  if (!canEdit) return;
                  e.stopPropagation();
                  setEditingTitle(true);
                }}
                title={canEdit ? "Click to edit title before downloading" : item.title}
                className={`text-[13px] font-semibold text-[var(--mh-text)] truncate ${
                  canEdit ? "hover:text-[var(--mh-accent)] cursor-text" : ""
                }`}
              >
                {item.title}
              </span>
              {canEdit && item.audioOnly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setModal({ type: "tags", uid: item.uid });
                  }}
                  title="Edit ID3 tags (Artist, Title, Album, Year, Cover)"
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] hover:text-[var(--mh-accent)] transition-opacity shrink-0 cursor-pointer"
                >
                  <Tag className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Subtle host badge */}
          <span className="text-[10.5px] text-[var(--mh-text-subtle)] shrink-0 hidden md:inline">
            {item.sourceHost}
          </span>
        </div>

        {/* Line 2: Context-aware body (Loading / Quality pills / Progress bar / Done / Exists / Error) */}
        {item.state === "LOADING" ? (
          <div className="flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 text-[var(--mh-accent)] animate-spin shrink-0" />
            <span className="text-[11.5px] text-[var(--mh-text-muted)]">Loading video info…</span>
            <div className="h-1.5 w-28 rounded-full shimmer" />
          </div>
        ) : item.state === "DOWNLOADING" || item.state === "MERGING" || item.state === "QUEUED" ? (
          <div className="space-y-1">
            <div className="h-[6px] w-full rounded-full bg-[var(--mh-progress-track)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  item.state === "MERGING"
                    ? "bg-[var(--mh-accent)] mh-progress-stripes w-full"
                    : item.state === "QUEUED"
                    ? "bg-[var(--mh-accent)]/45 w-[12%]"
                    : "bg-[var(--mh-accent)]"
                }`}
                style={
                  item.state === "DOWNLOADING"
                    ? { width: `${Math.max(2, pct)}%` }
                    : undefined
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--mh-text-muted)] tabular-nums">
              <span className="truncate">
                {item.state === "QUEUED"
                  ? "Waiting in queue…"
                  : item.state === "MERGING"
                  ? item.audioOnly
                    ? "Converting audio & writing tags…"
                    : "Merging video & audio…"
                  : `${Math.round(pct)}% · ${formatBytes(item.downloadedBytes)}${
                      item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ""
                    }`}
              </span>
              <span className="shrink-0 font-medium text-[var(--mh-text)]">
                {item.state === "DOWNLOADING" && item.speedBps > 0
                  ? `${formatSpeed(item.speedBps)}${
                      item.totalBytes > item.downloadedBytes
                        ? ` · ${formatEta(item.totalBytes - item.downloadedBytes, item.speedBps)}`
                        : ""
                    }`
                  : item.qualityLabel || ""}
              </span>
            </div>
          </div>
        ) : item.state === "COMPLETED" ? (
          <div className="flex items-center gap-2 text-[11.5px]">
            <span className="inline-flex items-center gap-1 px-1.5 py-0 rounded bg-[var(--mh-success)]/15 text-[var(--mh-success)] font-semibold leading-[18px]">
              <Check className="w-3 h-3 stroke-[2.8]" />
              Done
            </span>
            {item.qualityLabel && (
              <span className="px-1.5 py-0 rounded bg-[var(--surface)] text-[var(--mh-text-muted)] text-[11px] font-medium leading-[18px]">
                {item.qualityLabel}
              </span>
            )}
            {item.totalBytes > 0 && (
              <span className="text-[var(--mh-text-muted)] tabular-nums">
                {formatBytes(item.totalBytes)}
              </span>
            )}
            {item.artist && !item.audioOnly && (
              <span className="text-[var(--mh-text-subtle)] truncate hidden sm:inline">
                · {item.artist}
              </span>
            )}
          </div>
        ) : item.state === "EXISTS" ? (
          <div className="flex items-center gap-2 text-[11.5px]">
            <span className="px-1.5 py-0 rounded bg-[var(--mh-warning)]/18 text-[var(--mh-warning)] font-semibold leading-[18px]">
              Already downloaded
            </span>
            <span className="text-[var(--mh-text-muted)] truncate">
              Found existing file · click arrow to force download
            </span>
          </div>
        ) : item.state === "FAILED" ? (
          <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--mh-danger)]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{item.error || "Download failed"}</span>
          </div>
        ) : (
          /* READY or PAUSED: Inline MediaHuman Quality Pills! */
          <div className="flex items-center gap-1.5 flex-wrap">
            {item.state === "PAUSED" && (
              <span className="px-1.5 py-0 rounded bg-[var(--mh-warning)]/15 text-[var(--mh-warning)] text-[10.5px] font-semibold leading-[18px]">
                Paused {item.totalBytes > 0 ? `${Math.round(pct)}%` : ""}
              </span>
            )}
            {modeOptions.length > 0 ? (
              <div className="flex items-center gap-1 flex-wrap">
                {modeOptions.map((opt) => {
                  const active = opt.id === item.selectedOptionId;
                  const supTag =
                    opt.kind === "VIDEO"
                      ? opt.height >= 4320
                        ? "8K"
                        : opt.height >= 1440
                        ? "4K"
                        : opt.height >= 720
                        ? "HD"
                        : null
                      : null;
                  const baseLabel =
                    opt.kind === "VIDEO" && opt.height > 0
                      ? `${opt.height}p`
                      : formatQualityShort(opt);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectItemOption(item.uid, opt.id);
                      }}
                      className={`h-[21px] px-2 rounded-full text-[11px] font-semibold inline-flex items-baseline gap-0.5 transition-colors cursor-pointer border ${
                        active
                          ? "bg-[var(--mh-text-muted)] text-white border-transparent shadow-2xs"
                          : "bg-[var(--mh-pill-bg)] text-[var(--mh-text)] border-[var(--mh-pill-border)] hover:border-[var(--mh-accent)]"
                      }`}
                    >
                      <span>{baseLabel}</span>
                      {supTag && (
                        <sup
                          className={`text-[8.5px] font-extrabold leading-none ml-0.5 ${
                            active ? "text-white/95" : "text-[#e5243b]"
                          }`}
                        >
                          {supTag}
                        </sup>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-[11.5px] text-[var(--mh-text-muted)]">
                {item.qualityLabel || (item.audioOnly ? "Audio" : "Best quality")}
              </span>
            )}

            {item.clipEndMs > item.clipStartMs && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setModal({ type: "clip", uid: item.uid });
                }}
                title="Edit clip range"
                className="h-[20px] px-2 rounded-full bg-[var(--mh-accent-soft)] text-[var(--mh-accent)] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Scissors className="w-2.5 h-2.5" />
                {formatDurationMs(item.clipStartMs)}–{formatDurationMs(item.clipEndMs)}
              </button>
            )}

            {item.totalBytes > 0 && (
              <span className="text-[11px] text-[var(--mh-text-subtle)] tabular-nums ml-0.5">
                {formatBytes(item.totalBytes)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* RIGHT: Whole Playlist, Split Chapters, Per-Item Video/Audio Switch, Primary Round Action */}
      <div
        className="flex items-center gap-1.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Whole playlist button (appears when pasted video is part of a playlist) */}
        {hasWholePlaylist && (
          <button
            type="button"
            onClick={() => expandPlaylistForItem(item.uid)}
            title="This video is part of a playlist. Click to add the whole playlist."
            className="mh-icon-btn w-[28px] h-[28px] rounded-full border border-[var(--mh-pill-border)] bg-[var(--mh-pill-bg)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text-muted)] flex items-center justify-center"
          >
            <ListVideo className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Split by chapters button (MediaHuman 3.9.19+) */}
        {hasChapters && (
          <button
            type="button"
            onClick={() => splitItemByChapters(item.uid)}
            title={`Split video into ${item.details?.chapters.length} separate chapter files`}
            className="mh-icon-btn w-[28px] h-[28px] rounded-full border border-[var(--mh-pill-border)] bg-[var(--mh-pill-bg)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text-muted)] flex items-center justify-center"
          >
            <ListTree className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Cut / trim clip button */}
        {canEdit && item.durationSec > 0 && (
          <button
            type="button"
            onClick={() => setModal({ type: "clip", uid: item.uid })}
            title="Cut / trim a clip from this video"
            className={`mh-icon-btn w-[28px] h-[28px] rounded-full border flex items-center justify-center transition-opacity ${
              item.clipEndMs > item.clipStartMs
                ? "border-[var(--mh-accent)] bg-[var(--mh-accent-soft)] text-[var(--mh-accent)]"
                : "border-[var(--mh-pill-border)] bg-[var(--mh-pill-bg)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text-muted)] opacity-0 group-hover:opacity-100"
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Per-item Audio / Video switch (only before download finishes) */}
        {canEdit && (
          <button
            type="button"
            onClick={() => toggleItemAudioOnly(item.uid)}
            title={
              item.audioOnly
                ? "Audio only (click to switch to Video)"
                : "Video + Audio (click to switch to Audio only)"
            }
            className="h-[26px] px-1 rounded-full bg-[var(--surface-high)] border border-[var(--mh-pill-border)]/80 flex items-center gap-0.5 cursor-pointer"
          >
            <span
              className={`w-[20px] h-[20px] rounded-full flex items-center justify-center transition-colors ${
                !item.audioOnly
                  ? "bg-[var(--mh-accent)] text-white"
                  : "text-[var(--mh-text-subtle)]"
              }`}
            >
              <Film className="w-3 h-3" />
            </span>
            <span
              className={`w-[20px] h-[20px] rounded-full flex items-center justify-center transition-colors ${
                item.audioOnly
                  ? "bg-[var(--mh-accent)] text-white"
                  : "text-[var(--mh-text-subtle)]"
              }`}
            >
              <Music className="w-3 h-3" />
            </span>
          </button>
        )}

        {/* Completed Play button on hover */}
        {item.state === "COMPLETED" && item.filePath && (
          <button
            type="button"
            onClick={() =>
              openFileInPlayer({
                title: item.title,
                filePath: item.filePath!,
                isVideo: !item.audioOnly,
                artwork: item.thumbnail,
              })
            }
            title="Play in built-in player"
            className="mh-icon-btn w-[30px] h-[30px] rounded-full bg-[var(--mh-pill-bg)] border border-[var(--mh-pill-border)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text-muted)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </button>
        )}

        {/* Exists secondary Locate button */}
        {item.state === "EXISTS" && item.existingFilePath && (
          <button
            type="button"
            onClick={() => locateFile(item.existingFilePath!)}
            title="Locate existing file in folder"
            className="mh-icon-btn w-[30px] h-[30px] rounded-full bg-[var(--mh-pill-bg)] border border-[var(--mh-pill-border)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text-muted)] flex items-center justify-center"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        )}

        {/* PRIMARY ROUND ACTION BUTTON (Iconic MediaHuman Right Circle) */}
        {item.state === "COMPLETED" ? (
          <button
            type="button"
            onClick={() => item.filePath && locateFile(item.filePath)}
            title="Locate file in folder"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-pill-bg)] border border-[var(--mh-pill-border)] hover:border-[var(--mh-accent)] hover:text-[var(--mh-accent)] text-[var(--mh-text)] flex items-center justify-center shadow-xs"
          >
            <Search className="w-4 h-4" />
          </button>
        ) : item.state === "DOWNLOADING" || item.state === "QUEUED" || item.state === "MERGING" ? (
          <button
            type="button"
            onClick={() => pauseItem(item.uid)}
            disabled={item.state === "MERGING"}
            title="Pause download"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-accent-soft)] border border-[var(--mh-accent-border)] text-[var(--mh-accent)] hover:bg-[var(--mh-accent)] hover:text-white flex items-center justify-center disabled:opacity-50"
          >
            <Pause className="w-4 h-4" />
          </button>
        ) : item.state === "EXISTS" ? (
          <button
            type="button"
            onClick={() => startItem(item.uid, true)}
            title="Force download again"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-warning)]/15 border border-[var(--mh-warning)]/40 text-[var(--mh-warning)] hover:bg-[var(--mh-warning)] hover:text-white flex items-center justify-center"
          >
            <ArrowDown className="w-4 h-4 stroke-[2.4]" />
          </button>
        ) : item.state === "FAILED" ? (
          <button
            type="button"
            onClick={() =>
              item.details || item.taskId != null
                ? startItem(item.uid, true)
                : retryItemResolve(item.uid)
            }
            title="Retry download"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-danger)]/15 border border-[var(--mh-danger)]/40 text-[var(--mh-danger)] hover:bg-[var(--mh-danger)] hover:text-white flex items-center justify-center"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        ) : item.state === "PAUSED" ? (
          <button
            type="button"
            onClick={() => resumeItem(item.uid)}
            title="Resume download"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white flex items-center justify-center shadow-xs"
          >
            <ArrowDown className="w-4 h-4 stroke-[2.5]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => startItem(item.uid, false)}
            disabled={item.state === "LOADING"}
            title="Start downloading this video"
            className="mh-icon-btn w-[34px] h-[34px] rounded-full bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white flex items-center justify-center shadow-xs disabled:opacity-40"
          >
            <ArrowDown className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>
    </div>
  );
};

const PlatformMiniBadge: React.FC<{ host: string }> = ({ host }) => {
  const h = (host || "").toLowerCase();
  if (h.includes("youtube") || h.includes("youtu.be")) {
    return (
      <span className="absolute bottom-1 left-1 w-[18px] h-[14px] rounded-[3px] bg-[#FF0000] text-white flex items-center justify-center shadow-xs">
        <Play className="w-2.5 h-2.5 fill-white ml-0.5" />
      </span>
    );
  }
  if (h.includes("vimeo")) {
    return (
      <span className="absolute bottom-1 left-1 px-1 h-[15px] rounded-[3px] bg-[#1AB7EA] text-white text-[9px] font-extrabold leading-[15px] shadow-xs">
        v
      </span>
    );
  }
  if (h.includes("soundcloud")) {
    return (
      <span className="absolute bottom-1 left-1 px-1 h-[15px] rounded-[3px] bg-[#FF5500] text-white text-[9px] font-extrabold leading-[15px] shadow-xs">
        SC
      </span>
    );
  }
  if (h.includes("tiktok")) {
    return (
      <span className="absolute bottom-1 left-1 px-1 h-[15px] rounded-[3px] bg-[#111111] text-white text-[9px] font-extrabold leading-[15px] shadow-xs">
        TT
      </span>
    );
  }
  if (h.includes("instagram")) {
    return (
      <span className="absolute bottom-1 left-1 px-1 h-[15px] rounded-[3px] bg-[#E1306C] text-white text-[9px] font-extrabold leading-[15px] shadow-xs">
        IG
      </span>
    );
  }
  if (h.includes("facebook") || h.includes("fb.")) {
    return (
      <span className="absolute bottom-1 left-1 px-1 h-[15px] rounded-[3px] bg-[#1877F2] text-white text-[9px] font-extrabold leading-[15px] shadow-xs">
        f
      </span>
    );
  }
  return null;
};
