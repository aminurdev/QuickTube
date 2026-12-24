import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Film,
  Folder,
  ListVideo,
  Loader2,
  Music,
  Plus,
  Search,
  X,
} from "lucide-react";
import { api, formatDuration } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { MediaItem } from "../../types";

interface PlaylistPickerModalProps {
  url: string;
  isChannel?: boolean;
}

export const PlaylistPickerModal: React.FC<PlaylistPickerModalProps> = ({
  url,
  isChannel = false,
}) => {
  const { settings, addUrls, showToast, setModal } = useDownloader();
  const [title, setTitle] = useState(isChannel ? "Channel" : "Playlist");
  const [thumb, setThumb] = useState<string | null>(null);
  const [videos, setVideos] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filterText, setFilterText] = useState("");
  const [folderName, setFolderName] = useState("");
  const [audioOnly, setAudioOnly] = useState(settings.audioOnlyMode);
  const lastClickedIdx = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isChannel) {
        const ch = await api.getChannelDetails(url);
        setTitle(ch.item.title || "Channel");
        setThumb(ch.item.thumbnail);
        setVideos(ch.videos.items);
        setFolderName(ch.item.title || "Channel");
        setSelected(new Set(ch.videos.items.map((v) => v.url)));
      } else {
        const pl = await api.getFullPlaylist(url);
        setTitle(pl.item.title || "YouTube Playlist");
        setThumb(pl.item.thumbnail);
        setVideos(pl.videos.items);
        setFolderName(pl.item.title || "YouTube Playlist");
        setSelected(new Set(pl.videos.items.map((v) => v.url)));
      }
    } catch (e: unknown) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [isChannel, url]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter(
      (v) => v.title.toLowerCase().includes(q) || v.uploader.toLowerCase().includes(q),
    );
  }, [videos, filterText]);

  const allVisibleSelected =
    visible.length > 0 && visible.every((v) => selected.has(v.url));

  const toggleItem = (idx: number, itemUrl: string, shiftKey: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdx.current !== null) {
        const lo = Math.min(lastClickedIdx.current, idx);
        const hi = Math.max(lastClickedIdx.current, idx);
        const want = !prev.has(itemUrl);
        for (let i = lo; i <= hi; i++) {
          const u = visible[i]?.url;
          if (!u) continue;
          if (want) next.add(u);
          else next.delete(u);
        }
      } else {
        if (next.has(itemUrl)) next.delete(itemUrl);
        else next.add(itemUrl);
      }
      return next;
    });
    lastClickedIdx.current = idx;
  };

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const v of visible) {
        if (allVisibleSelected) next.delete(v.url);
        else next.add(v.url);
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    const chosen = videos.filter((v) => selected.has(v.url));
    if (!chosen.length) return;
    setModal(null);
    const sub = folderName.trim() || title;
    showToast(`Adding ${chosen.length} videos from "${title}"…`, "success");
    for (let i = 0; i < chosen.length; i++) {
      const v = chosen[i];
      await addUrls([v.url], {
        expandPlaylist: false,
        audioOnly,
        subfolder: settings.playlistSubfolder ? sub : null,
        playlistTitle: sub,
        fromPlaylist: true,
        trackNumber: i + 1,
        preview: v,
      });
    }
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[680px] h-[590px] max-h-[88vh] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center gap-3 shrink-0">
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className="w-12 h-8 rounded object-cover border border-[var(--mh-row-border)] shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[var(--mh-accent-soft)] text-[var(--mh-accent)] flex items-center justify-center shrink-0">
              <ListVideo className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)] truncate">{title}</h3>
            <p className="text-[11.5px] text-[var(--mh-text-muted)]">
              {loading
                ? "Loading playlist videos…"
                : `${selected.size} of ${videos.length} videos selected`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-7 h-7 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls strip */}
        {!loading && !error && videos.length > 0 && (
          <div className="px-4 py-2.5 border-b border-[var(--mh-row-border)] bg-[var(--mh-filter-bg)] space-y-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[180px] flex items-center gap-1.5 h-[28px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus-within:border-[var(--mh-accent)]">
                <Folder className="w-3.5 h-3.5 text-[var(--mh-text-muted)] shrink-0" />
                <input
                  type="text"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Subfolder name"
                  className="flex-1 bg-transparent text-[12px] outline-none text-[var(--mh-text)]"
                />
              </div>

              <div className="flex-1 min-w-[160px] flex items-center gap-1.5 h-[28px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus-within:border-[var(--mh-accent)]">
                <Search className="w-3.5 h-3.5 text-[var(--mh-text-muted)] shrink-0" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter videos…"
                  className="flex-1 bg-transparent text-[12px] outline-none text-[var(--mh-text)]"
                />
                {filterText && (
                  <button
                    type="button"
                    onClick={() => setFilterText("")}
                    className="text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Video / Audio Toggle */}
              <div className="h-[28px] p-0.5 rounded-full bg-[var(--surface-high)] border border-[var(--mh-pill-border)] flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setAudioOnly(false)}
                  title="Add as Video"
                  className={`h-[22px] px-2 rounded-full flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                    !audioOnly ? "bg-[var(--mh-accent)] text-white" : "text-[var(--mh-text-muted)]"
                  }`}
                >
                  <Film className="w-3 h-3" /> Video
                </button>
                <button
                  type="button"
                  onClick={() => setAudioOnly(true)}
                  title="Add as Audio only"
                  className={`h-[22px] px-2 rounded-full flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                    audioOnly ? "bg-[var(--mh-accent)] text-white" : "text-[var(--mh-text-muted)]"
                  }`}
                >
                  <Music className="w-3 h-3" /> Audio
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11.5px]">
              <button
                type="button"
                onClick={toggleAll}
                className="flex items-center gap-2 font-semibold text-[var(--mh-accent)] hover:underline cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border ${
                    allVisibleSelected
                      ? "bg-[var(--mh-accent)] border-transparent text-white"
                      : "border-[var(--mh-pill-border)] bg-[var(--mh-input-bg)]"
                  }`}
                >
                  {allVisibleSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                {allVisibleSelected ? "Deselect all" : "Select all"}
              </button>
              <span className="text-[var(--mh-text-subtle)]">
                Tip: Shift+Click to select a range
              </span>
            </div>
          </div>
        )}

        {/* Video List */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--mh-row-border)]">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-[var(--mh-text-muted)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--mh-accent)]" />
              <span className="text-[12.5px]">Fetching playlist items…</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="text-[12.5px] text-[var(--mh-danger)]">{error}</p>
              <button
                type="button"
                onClick={load}
                className="mh-pill-btn h-[28px] px-3 rounded-md text-[12px] font-medium"
              >
                Try again
              </button>
            </div>
          ) : (
            visible.map((v, idx) => {
              const checked = selected.has(v.url);
              return (
                <div
                  key={v.url}
                  onClick={(e) => toggleItem(idx, v.url, e.shiftKey)}
                  className={`flex items-center gap-3 px-4 py-2 cursor-pointer transition-colors ${
                    checked
                      ? "bg-[var(--mh-row-selected)]/70 hover:bg-[var(--mh-row-selected)]"
                      : "hover:bg-[var(--mh-row-hover)] opacity-70"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      checked
                        ? "bg-[var(--mh-accent)] border-transparent text-white"
                        : "border-[var(--mh-pill-border)] bg-[var(--mh-input-bg)]"
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--mh-text-subtle)] w-5 text-right tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  <div className="relative w-[84px] h-[47px] rounded overflow-hidden bg-[var(--surface-high)] shrink-0 border border-[var(--mh-row-border)]">
                    {v.thumbnail && (
                      <img src={v.thumbnail} alt="" loading="lazy" className="w-full h-full object-cover" />
                    )}
                    {v.durationSec > 0 && (
                      <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/75 text-white text-[9.5px] font-semibold tabular-nums">
                        {formatDuration(v.durationSec)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-[var(--mh-text)] line-clamp-1">
                      {v.title}
                    </p>
                    {v.uploader && (
                      <p className="text-[11px] text-[var(--mh-text-muted)] truncate mt-0.5">
                        {v.uploader}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between shrink-0">
          <span className="text-[12px] text-[var(--mh-text-muted)] tabular-nums">
            {selected.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal(null)}
              className="mh-pill-btn h-[30px] px-3.5 rounded-lg text-[12.5px] font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selected.size === 0 || loading}
              onClick={handleConfirm}
              className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add {selected.size} to queue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
