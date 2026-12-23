import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpLeft,
  Download,
  Globe,
  History,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { api, looksLikeUrl, normalizeUrl } from "../api";
import {
  BrandTile,
  EmptyBox,
  ErrorBox,
  FeedSkeleton,
  MediaRow,
  QtChip,
  QtTopBar,
  VideoFeedCard,
} from "../components/Ui";
import { useApp } from "../state/AppContext";
import type { MediaItem } from "../types";

const HOT_SEARCHES = [
  "Top hits",
  "Trending songs",
  "Lofi",
  "Workout music",
  "Cartoon",
  "Natok",
  "Cricket highlights",
  "Taylor Swift",
];

const QUICK_SITES = [
  { name: "YouTube", url: "quicktube://youtube" },
  { name: "Instagram", url: "https://www.instagram.com/" },
  { name: "Facebook", url: "https://www.facebook.com/" },
  { name: "TikTok", url: "https://www.tiktok.com/" },
  { name: "Twitter/X", url: "https://x.com/" },
];

export const SearchScreen: React.FC<{ initial?: string }> = ({ initial = "" }) => {
  const { back, replace, navigate, openUrl, downloadUrl } = useApp();
  const [text, setText] = useState(initial);
  const [recent, setRecent] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    api.listSearchHistory().then(setRecent).catch(() => {});
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (text.trim()) {
        api.getSuggestions(text).then(setSuggestions).catch(() => {});
      } else {
        setSuggestions([]);
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [text]);

  const submit = (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    if (looksLikeUrl(q)) {
      downloadUrl(normalizeUrl(q));
    } else {
      api.addSearchHistory(q).catch(() => {});
      replace({ name: "searchResults", query: q });
    }
  };

  const trimmed = text.trim();

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <header className="shrink-0 flex items-center gap-2 px-3 py-2.5 border-b border-[var(--outline-variant)]/40 bg-[var(--bg)]">
        <button
          onClick={back}
          className="pressable w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 flex items-center gap-2 h-11 rounded-full bg-[var(--surface-high)] px-4 border border-[var(--outline-variant)]/70 focus-within:border-[var(--primary)]">
          <Search className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit(text);
            }}
            placeholder="Search or paste link"
            className="flex-1 bg-transparent text-sm outline-none"
          />
          {text && (
            <button
              onClick={() => setText("")}
              className="pressable p-1 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          onClick={() => submit(text)}
          className="pressable w-11 h-11 rounded-full brand-bg text-[var(--on-primary)] flex items-center justify-center shrink-0"
          title="Go"
        >
          <Download className="w-5 h-5" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[740px] mx-auto px-4 py-3">
          {trimmed ? (
            <div className="space-y-0.5">
              {looksLikeUrl(trimmed) && (
                <button
                  onClick={() => submit(trimmed)}
                  className="pressable w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-[var(--surface-low)] text-left"
                >
                  <div className="w-9 h-9 rounded-full bg-[var(--primary-container)] text-[var(--primary)] flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold truncate">
                    Download {normalizeUrl(trimmed)}
                  </span>
                </button>
              )}
              {suggestions.map((s) => (
                <div
                  key={s}
                  onClick={() => submit(s)}
                  className="pressable flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--surface-low)] cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-full bg-[var(--surface-high)] text-[var(--on-surface-variant)] flex items-center justify-center shrink-0">
                    <Search className="w-4 h-4" />
                  </div>
                  <span className="flex-1 text-sm truncate">{s}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setText(s);
                    }}
                    className="p-2 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                  >
                    <ArrowUpLeft className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              {recent.length > 0 && (
                <section>
                  <div className="flex items-center justify-between px-2 mb-2">
                    <h3 className="text-sm font-bold text-[var(--on-surface-variant)]">Recent</h3>
                    <button
                      onClick={() => api.clearSearchHistory().then(() => setRecent([]))}
                      className="pressable text-xs font-semibold text-[var(--primary)] px-2 py-1"
                    >
                      Clear
                    </button>
                  </div>
                  {recent.slice(0, 8).map((q) => (
                    <div
                      key={q}
                      onClick={() => submit(q)}
                      className="pressable flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-[var(--surface-low)] cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-full bg-[var(--surface-high)] text-[var(--on-surface-variant)] flex items-center justify-center shrink-0">
                        <History className="w-4 h-4" />
                      </div>
                      <span className="flex-1 text-sm truncate">{q}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          api.removeSearchHistory(q).then(() => api.listSearchHistory().then(setRecent));
                        }}
                        className="p-2 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <section>
                <h3 className="text-sm font-bold text-[var(--on-surface-variant)] px-2 mb-2.5">
                  Hot searches
                </h3>
                <div className="flex flex-wrap gap-2 px-2">
                  {HOT_SEARCHES.map((h, i) => (
                    <QtChip
                      key={h}
                      label={h}
                      selected={false}
                      onClick={() => submit(h)}
                      icon={i < 3 ? <TrendingUp className="w-3.5 h-3.5 text-[var(--primary)]" /> : undefined}
                    />
                  ))}
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between px-2 mb-2.5">
                  <h3 className="text-sm font-bold text-[var(--on-surface-variant)]">View sites</h3>
                  <button
                    onClick={() => navigate({ name: "sites" })}
                    className="pressable text-xs font-semibold text-[var(--primary)] px-2 py-1"
                  >
                    View all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 px-2">
                  {QUICK_SITES.map((s) => (
                    <button
                      key={s.name}
                      onClick={() => openUrl(s.url)}
                      className="pressable inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full bg-[var(--surface-high)] hover:bg-[var(--surface-highest)]"
                    >
                      <BrandTile name={s.name} size={26} />
                      <span className="text-xs font-semibold">{s.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const RESULT_FILTERS = [
  { id: "ALL", label: "All" },
  { id: "VIDEOS", label: "Videos" },
  { id: "SHORTS", label: "Shorts" },
  { id: "CHANNELS", label: "Channels" },
  { id: "PLAYLISTS", label: "Playlists" },
  { id: "MUSIC", label: "Music" },
] as const;

export const SearchResultsScreen: React.FC<{ query: string }> = ({ query }) => {
  const { back, navigate, openItem, openSheet } = useApp();
  const [filter, setFilter] = useState("ALL");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (f: string) => {
    setFilter(f);
    setLoading(true);
    setError(null);
    try {
      const p = await api.searchMedia(query, f);
      setItems(p.items);
      setNextPage(p.nextPage);
    } catch (e: unknown) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load("ALL");
  }, [query]);

  const loadMore = async () => {
    if (!nextPage || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await api.searchMedia(query, filter, nextPage);
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.url));
        return [...prev, ...p.items.filter((x) => !seen.has(x.url))];
      });
      setNextPage(p.nextPage);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title={query}
        onBack={back}
        actions={
          <button
            onClick={() => navigate({ name: "search", initial: query })}
            className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
            title="Edit search"
          >
            <Search className="w-4 h-4" />
          </button>
        }
      />
      <div className="shrink-0 flex items-center gap-2 overflow-x-auto no-scrollbar px-4 py-2 border-b border-[var(--outline-variant)]/30">
        {RESULT_FILTERS.map((f) => (
          <QtChip key={f.id} label={f.label} selected={filter === f.id} onClick={() => load(f.id)} />
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <FeedSkeleton />
        ) : error ? (
          <ErrorBox message={error} onRetry={() => load(filter)} />
        ) : items.length === 0 ? (
          <EmptyBox title="No results" subtitle="Try different keywords" />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {items.map((item) =>
                item.kind === "VIDEO" ? (
                  <VideoFeedCard
                    key={item.url}
                    item={item}
                    onClick={() => openItem(item)}
                    onDownload={() => openSheet(item.url, item)}
                    onChannel={
                      item.uploaderUrl
                        ? () => navigate({ name: "channel", url: item.uploaderUrl! })
                        : undefined
                    }
                  />
                ) : (
                  <div key={item.url} className="col-span-full">
                    <MediaRow item={item} onClick={() => openItem(item)} />
                  </div>
                ),
              )}
            </div>
            {nextPage && (
              <div className="flex justify-center mt-6 mb-4">
                <button
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="pressable px-5 py-2 rounded-full bg-[var(--surface-high)] text-sm font-semibold"
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
