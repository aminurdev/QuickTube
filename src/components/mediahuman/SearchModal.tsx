import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Check,
  ListVideo,
  Loader2,
  Plus,
  Search,
  Tv,
  X,
} from "lucide-react";
import { api, formatCount, formatDuration, formatViews } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { MediaItem } from "../../types";

const FILTERS = [
  { id: "ALL", label: "All" },
  { id: "VIDEOS", label: "Videos" },
  { id: "SHORTS", label: "Shorts" },
  { id: "PLAYLISTS", label: "Playlists" },
  { id: "CHANNELS", label: "Channels" },
  { id: "MUSIC", label: "Music" },
] as const;

export const SearchModal: React.FC<{ initialQuery?: string }> = ({ initialQuery = "" }) => {
  const { addUrls, setModal, showToast } = useDownloader();
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState("ALL");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addedUrls, setAddedUrls] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const runSearch = async (q: string, f = filter) => {
    const clean = q.trim();
    if (!clean) return;
    setQuery(clean);
    setFilter(f);
    setShowSuggestions(false);
    setLoading(true);
    setError(null);
    try {
      const res = await api.searchMedia(clean, f);
      setItems(res.items);
      setNextPage(res.nextPage);
    } catch (e: unknown) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    inputRef.current?.focus();
    if (initialQuery.trim()) {
      runSearch(initialQuery, "ALL");
    }
  }, []);

  useEffect(() => {
    if (!showSuggestions) return;
    const clean = query.trim();
    if (!clean) {
      setSuggestions([]);
      return;
    }
    const t = window.setTimeout(() => {
      api.getSuggestions(clean).then(setSuggestions).catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [query, showSuggestions]);

  const loadMore = async () => {
    if (!nextPage || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.searchMedia(query, filter, nextPage);
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.url));
        return [...prev, ...res.items.filter((x) => !seen.has(x.url))];
      });
      setNextPage(res.nextPage);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleAddVideo = async (item: MediaItem) => {
    setAddedUrls((prev) => new Set(prev).add(item.url));
    await addUrls([item.url], { preview: item });
    showToast(`Added "${item.title}" to queue`, "success");
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[740px] h-[600px] max-h-[88vh] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header + Search Input */}
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <div className="flex items-center gap-2 h-[34px] px-3 rounded-lg bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus-within:border-[var(--mh-accent)]">
                <Search className="w-4 h-4 text-[var(--mh-text-muted)] shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") runSearch(query);
                    if (e.key === "Escape") setShowSuggestions(false);
                  }}
                  placeholder="Search YouTube videos, music, channels, or playlists…"
                  className="flex-1 bg-transparent text-[13px] outline-none text-[var(--mh-text)] placeholder:text-[var(--mh-text-subtle)]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      inputRef.current?.focus();
                    }}
                    className="text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {showSuggestions && suggestions.length > 0 && (
                <div className="mh-menu absolute left-0 right-0 top-[38px] rounded-lg py-1 z-50">
                  {suggestions.slice(0, 6).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => runSearch(s)}
                      className="w-full px-3 py-1.5 flex items-center gap-2 text-[12.5px] text-left hover:bg-[var(--mh-accent)] hover:text-white cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      <span className="truncate">{s}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => runSearch(query)}
              disabled={!query.trim() || loading}
              className="h-[34px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer shrink-0"
            >
              Search
            </button>

            <button
              type="button"
              onClick={() => setModal(null)}
              className="w-8 h-8 rounded-lg hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    if (query.trim()) runSearch(query, f.id);
                  }}
                  className={`h-[24px] px-2.5 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[var(--mh-accent)] text-white"
                      : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--surface-high)]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results */}
        <div
          onClick={() => setShowSuggestions(false)}
          className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--mh-row-border)]"
        >
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-[var(--mh-text-muted)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--mh-accent)]" />
              <span className="text-[12.5px]">Searching YouTube…</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="text-[12.5px] text-[var(--mh-danger)]">{error}</p>
              <button
                type="button"
                onClick={() => runSearch(query)}
                className="mh-pill-btn h-[28px] px-3 rounded-md text-[12px] font-medium"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center text-[var(--mh-text-muted)]">
              <Search className="w-8 h-8 opacity-30 mb-2" />
              <p className="text-[13px] font-medium">Search YouTube and add videos to your queue</p>
              <p className="text-[11.5px] text-[var(--mh-text-subtle)] mt-0.5">
                Supports videos, music, shorts, channels, and playlists
              </p>
            </div>
          ) : (
            <>
              {items.map((item) => {
                const isAdded = addedUrls.has(item.url);
                const isPlaylistOrChannel = item.kind === "PLAYLIST" || item.kind === "CHANNEL";
                return (
                  <div
                    key={item.url}
                    className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[var(--mh-row-hover)] transition-colors"
                  >
                    {/* Thumbnail */}
                    <div
                      className={`relative shrink-0 overflow-hidden bg-[var(--surface-high)] border border-[var(--mh-row-border)] ${
                        item.kind === "CHANNEL"
                          ? "w-[56px] h-[56px] rounded-full mx-[24px]"
                          : "w-[104px] h-[58px] rounded-md"
                      }`}
                    >
                      {item.thumbnail ? (
                        <img src={item.thumbnail} alt="" loading="lazy" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--mh-text-subtle)]">
                          <Tv className="w-5 h-5" />
                        </div>
                      )}
                      {item.kind === "VIDEO" && item.durationSec > 0 && (
                        <span className="absolute bottom-1 right-1 px-1 rounded bg-black/75 text-white text-[10px] font-semibold tabular-nums">
                          {formatDuration(item.durationSec)}
                        </span>
                      )}
                      {item.kind === "PLAYLIST" && (
                        <span className="absolute bottom-1 right-1 px-1.5 rounded bg-black/75 text-white text-[10px] font-semibold flex items-center gap-0.5">
                          <ListVideo className="w-2.5 h-2.5" />
                          {item.streamCount > 0 ? item.streamCount : "List"}
                        </span>
                      )}
                    </div>

                    {/* Details */}
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[var(--mh-text)] line-clamp-1">
                        {item.title}
                      </p>
                      <p className="text-[11.5px] text-[var(--mh-text-muted)] truncate mt-0.5">
                        {item.kind === "CHANNEL"
                          ? item.subscriberCount >= 0
                            ? `${formatCount(item.subscriberCount)} subscribers`
                            : "YouTube Channel"
                          : [
                              item.uploader,
                              item.kind === "VIDEO"
                                ? formatViews(item.viewCount, item.isLive)
                                : item.streamCount > 0
                                ? `${item.streamCount} videos`
                                : "Playlist",
                              item.uploadDate || "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isPlaylistOrChannel ? (
                        <button
                          type="button"
                          onClick={() =>
                            setModal({ type: "playlistPicker", url: item.url, isChannel: item.kind === "CHANNEL" })
                          }
                          className="mh-pill-btn h-[28px] px-2.5 rounded-md text-[12px] font-semibold text-[var(--mh-accent)] flex items-center gap-1"
                        >
                          <ListVideo className="w-3.5 h-3.5" />
                          Select videos
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddVideo(item)}
                          disabled={isAdded}
                          className={`h-[28px] px-2.5 rounded-md text-[12px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                            isAdded
                              ? "bg-[var(--mh-success)]/15 text-[var(--mh-success)]"
                              : "bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white"
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Added
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" /> Add to queue
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {nextPage && (
                <div className="p-3 flex justify-center">
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="mh-pill-btn h-[30px] px-4 rounded-lg text-[12px] font-semibold flex items-center gap-1.5"
                  >
                    {loadingMore ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ArrowDown className="w-3.5 h-3.5" />
                    )}
                    {loadingMore ? "Loading…" : "Load more results"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
