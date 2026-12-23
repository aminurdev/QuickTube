import React, { useCallback, useEffect, useRef, useState } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import {
  ArrowUpLeft,
  Bell,
  ChevronRight,
  ClipboardPaste,
  Download,
  Globe,
  Grid2x2,
  History,
  ListChecks,
  ListMusic,
  ListVideo,
  Music,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import {
  api,
  extractFirstUrl,
  formatCount,
  formatDuration,
  isSupportedDownloadHost,
  urlHost,
} from "../api";
import {
  BrandTile,
  EmptyBox,
  ErrorBox,
  FeedSkeleton,
  MediaRow,
  QtChip,
  Thumbnail,
  VideoFeedCard,
} from "../components/Ui";
import { useApp } from "../state/AppContext";
import {
  FEED_CATEGORIES,
  MUSIC_MOODS,
  type LocalPlaylist,
  type MediaItem,
  type MusicShelf,
} from "../types";

const HOME_TABS = ["Search", "YouTube", "Music", "More"] as const;

export const HomeScreen: React.FC = () => {
  const { homeTab, setHomeTab } = useApp();

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Top 4-tab bar matching QuickTube */}
      <div className="shrink-0 flex justify-center border-b border-[var(--outline-variant)]/40 bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="w-full max-w-[640px] grid grid-cols-4 px-3 py-1.5 relative">
          {HOME_TABS.map((label, idx) => {
            const active = homeTab === idx;
            return (
              <button
                key={label}
                onClick={() => setHomeTab(idx)}
                className={`pressable relative h-11 rounded-xl flex flex-col items-center justify-center text-sm transition-colors ${
                  active
                    ? "font-extrabold text-[var(--on-bg)]"
                    : "font-medium text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                }`}
              >
                <span>{label}</span>
                {active && (
                  <span className="absolute bottom-1 w-6 h-1 rounded-full brand-bg" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {homeTab === 0 && <DiscoverTab />}
        {homeTab === 1 && <YouTubeTab />}
        {homeTab === 2 && <MusicTab />}
        {homeTab === 3 && <MoreTab />}
      </div>
    </div>
  );
};

// ==================== TAB 0: DISCOVER / SEARCH ====================

const DiscoverTab: React.FC = () => {
  const { settings, navigate, openUrl, downloadUrl, openItem, openSheet, setHomeTab } = useApp();
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [trending, setTrending] = useState<MediaItem[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(false);

  const checkClipboard = useCallback(async () => {
    try {
      const text = await readText();
      if (!text) return;
      const found = extractFirstUrl(text);
      if (found && isSupportedDownloadHost(found)) {
        setClipUrl(found);
      } else {
        setClipUrl(null);
      }
    } catch {
      // Clipboard unavailable
    }
  }, []);

  useEffect(() => {
    checkClipboard();
    const onFocus = () => checkClipboard();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [checkClipboard]);

  useEffect(() => {
    if (!settings.showTrending) return;
    setLoadingTrending(true);
    api
      .getFeed("FOR_YOU")
      .then((p) => setTrending(p.items.slice(0, 12)))
      .catch(() => {})
      .finally(() => setLoadingTrending(false));
  }, [settings.showTrending]);

  const quickSites = [
    { name: "YouTube", url: "quicktube://youtube" },
    { name: "Instagram", url: "https://www.instagram.com/" },
    { name: "Facebook", url: "https://www.facebook.com/" },
    { name: "TikTok", url: "https://www.tiktok.com/" },
  ];

  return (
    <div className="h-full overflow-y-auto relative">
      {/* Radial brand glow */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[480px] h-[340px] opacity-25 blur-3xl"
        style={{ background: "radial-gradient(circle, var(--primary), transparent 70%)" }}
      />

      <div className="relative max-w-[740px] mx-auto px-5 pb-12 pt-10">
        {/* Hero */}
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-[20px] brand-bg shadow-lg flex items-center justify-center">
            <Download className="w-8 h-8 text-[var(--on-primary)] stroke-[2.5]" />
          </div>
          <h1 className="text-[42px] font-extrabold tracking-tight brand-text leading-tight mt-3.5">
            QuickTube
          </h1>
          <p className="text-sm text-[var(--on-surface-variant)] mt-1">
            Search, paste a link, or download from 1,800+ sites on Windows
          </p>
        </div>

        {/* Search Pill */}
        <button
          onClick={() => navigate({ name: "search" })}
          className="pressable w-full mt-7 h-[60px] rounded-full bg-[var(--surface-high)] border border-[var(--outline-variant)] hover:border-[var(--primary)]/50 shadow-md flex items-center pl-5 pr-1.5 gap-3 transition-colors"
        >
          <Search className="w-5 h-5 text-[var(--on-surface-variant)]" />
          <span className="flex-1 text-left text-base text-[var(--on-surface-variant)]">
            Search or paste link <span className="text-xs opacity-60 ml-2">(Ctrl+L)</span>
          </span>
          <span className="w-12 h-12 rounded-full brand-bg flex items-center justify-center text-[var(--on-primary)]">
            <Download className="w-5 h-5" />
          </span>
        </button>

        {/* Auto-detected Clipboard Banner */}
        {clipUrl && (
          <div
            onClick={() => downloadUrl(clipUrl)}
            className="pressable mt-4 rounded-[20px] bg-[var(--primary-container)] border border-[var(--primary)]/25 px-3.5 py-3 flex items-center gap-3 cursor-pointer"
          >
            <BrandTile name={urlHost(clipUrl) || "Link"} size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[var(--on-bg)]">Download copied link</p>
              <p className="text-xs text-[var(--on-surface-variant)] truncate">{clipUrl}</p>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                openSheet(clipUrl);
              }}
              className="pressable w-11 h-11 rounded-full brand-bg text-[var(--on-primary)] flex items-center justify-center shrink-0"
              title="Download"
            >
              <Download className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Quick Sites Row */}
        <div className="grid grid-cols-5 gap-2 mt-6">
          {quickSites.map((s) => (
            <button
              key={s.name}
              onClick={() => (s.name === "YouTube" ? setHomeTab(1) : openUrl(s.url))}
              className="pressable flex flex-col items-center py-2 rounded-2xl hover:bg-[var(--surface-low)]"
            >
              <BrandTile name={s.name} size={50} />
              <span className="text-xs font-medium mt-2 text-[var(--on-bg)] truncate">
                {s.name}
              </span>
            </button>
          ))}
          <button
            onClick={() => navigate({ name: "sites" })}
            className="pressable flex flex-col items-center py-2 rounded-2xl hover:bg-[var(--surface-low)]"
          >
            <div className="w-[50px] h-[50px] rounded-2xl bg-[var(--surface-high)] flex items-center justify-center text-[var(--on-bg)]">
              <Grid2x2 className="w-6 h-6" />
            </div>
            <span className="text-xs font-semibold mt-2 text-[var(--on-bg)]">Sites</span>
          </button>
        </div>

        {/* Optional Recommended Carousel */}
        {settings.showTrending && (trending.length > 0 || loadingTrending) && (
          <div className="mt-8">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[var(--primary)]" />
                <h2 className="text-base font-bold">Recommended for you</h2>
              </div>
              <button
                onClick={() => setHomeTab(1)}
                className="pressable flex items-center gap-1 text-xs font-semibold text-[var(--primary)] px-2.5 py-1 rounded-full hover:bg-[var(--surface-high)]"
              >
                See all <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar">
              {loadingTrending && trending.length === 0
                ? Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="w-[280px] aspect-[16/10] rounded-3xl shimmer shrink-0" />
                  ))
                : trending.map((item) => (
                    <div
                      key={item.url}
                      onClick={() => openItem(item)}
                      className="pressable relative w-[280px] aspect-[16/10] rounded-3xl overflow-hidden bg-[var(--surface-high)] shrink-0 cursor-pointer group"
                    >
                      {item.thumbnail && (
                        <img
                          src={item.thumbnail}
                          alt=""
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                      {item.durationSec > 0 && (
                        <span className="absolute top-3 left-3 px-2 py-0.5 rounded-lg bg-black/60 text-[11px] font-bold text-white">
                          {formatDuration(item.durationSec)}
                        </span>
                      )}
                      <div className="absolute bottom-3 inset-x-3 flex items-end gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-white text-sm font-bold line-clamp-2 leading-snug">
                            {item.title}
                          </p>
                          <p className="text-white/75 text-xs truncate mt-0.5">{item.uploader}</p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openSheet(item.url, item);
                          }}
                          className="pressable w-10 h-10 rounded-full bg-white/20 hover:bg-[var(--primary)] hover:text-[var(--on-primary)] text-white backdrop-blur-xs flex items-center justify-center shrink-0"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
            </div>
          </div>
        )}

        {/* Feature Tiles */}
        <div className="mt-8">
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-5 h-5 text-[var(--primary)]" />
            <h2 className="text-base font-bold">Do more with QuickTube</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FeatureTile
              title="Bulk download"
              subtitle="Hundreds of links or a .txt file"
              color="#FF8A3D"
              icon={<ListChecks className="w-5 h-5" />}
              onClick={() => navigate({ name: "bulk" })}
            />
            <FeatureTile
              title="Paste any link"
              subtitle="1,800+ sites: copy a video's link, paste it here"
              color="#4C8DFF"
              icon={<ClipboardPaste className="w-5 h-5" />}
              onClick={() => navigate({ name: "sites" })}
            />
            <FeatureTile
              title="Music to MP3"
              subtitle="Search the Music tab, pick MP3 or FLAC"
              color="#9B6BFF"
              icon={<ListMusic className="w-5 h-5" />}
              onClick={() => setHomeTab(2)}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

const FeatureTile: React.FC<{
  title: string;
  subtitle: string;
  color: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = ({ title, subtitle, color, icon, onClick }) => (
  <button
    onClick={onClick}
    style={{
      background: `linear-gradient(135deg, ${color}24, var(--surface-low))`,
      borderColor: `${color}30`,
    }}
    className="pressable text-left rounded-[22px] border p-4 flex flex-col justify-between min-h-[126px]"
  >
    <div
      style={{ backgroundColor: `${color}28`, color }}
      className="w-10 h-10 rounded-xl flex items-center justify-center"
    >
      {icon}
    </div>
    <div className="mt-3">
      <p className="text-sm font-bold text-[var(--on-bg)]">{title}</p>
      <p className="text-xs text-[var(--on-surface-variant)] mt-0.5 leading-snug">{subtitle}</p>
    </div>
  </button>
);

// ==================== TAB 1: YOUTUBE ====================

const YT_FILTERS = [
  { id: "ALL", label: "All" },
  { id: "VIDEOS", label: "Videos" },
  { id: "SHORTS", label: "Shorts" },
  { id: "CHANNELS", label: "Channels" },
  { id: "PLAYLISTS", label: "Playlists" },
] as const;

const YouTubeTab: React.FC = () => {
  const { navigate, openItem, openSheet } = useApp();
  const [category, setCategory] = useState("FOR_YOU");
  const [feedItems, setFeedItems] = useState<MediaItem[]>([]);
  const [feedNext, setFeedNext] = useState<string | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Inline YouTube search state
  const [typed, setTyped] = useState("");
  const [focused, setFocused] = useState(false);
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("ALL");
  const [searchItems, setSearchItems] = useState<MediaItem[]>([]);
  const [searchNext, setSearchNext] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadFeed = useCallback(async (cat: string) => {
    setFeedLoading(true);
    setFeedError(null);
    try {
      const page = await api.getFeed(cat);
      setFeedItems(page.items);
      setFeedNext(page.nextPage);
    } catch (e: unknown) {
      setFeedError(String(e));
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeed(category);
  }, [category, loadFeed]);

  useEffect(() => {
    api.listSearchHistory().then(setRecent).catch(() => {});
  }, []);

  useEffect(() => {
    if (!focused) return;
    const t = window.setTimeout(() => {
      if (typed.trim()) {
        api.getSuggestions(typed).then(setSuggestions).catch(() => {});
      } else {
        setSuggestions([]);
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [typed, focused]);

  const runSearch = async (q: string, filter = searchFilter) => {
    const clean = q.trim();
    if (!clean) return;
    setTyped(clean);
    setActiveQuery(clean);
    setSearchFilter(filter);
    setFocused(false);
    inputRef.current?.blur();
    api.addSearchHistory(clean).then(() => api.listSearchHistory().then(setRecent)).catch(() => {});
    setSearchLoading(true);
    setSearchError(null);
    try {
      const p = await api.searchMedia(clean, filter);
      setSearchItems(p.items);
      setSearchNext(p.nextPage);
    } catch (e: unknown) {
      setSearchError(String(e));
    } finally {
      setSearchLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore) return;
    if (activeQuery && searchNext) {
      setLoadingMore(true);
      try {
        const p = await api.searchMedia(activeQuery, searchFilter, searchNext);
        setSearchItems((prev) => {
          const seen = new Set(prev.map((x) => x.url));
          return [...prev, ...p.items.filter((x) => !seen.has(x.url))];
        });
        setSearchNext(p.nextPage);
      } finally {
        setLoadingMore(false);
      }
    } else if (!activeQuery && feedNext) {
      setLoadingMore(true);
      try {
        const p = await api.getFeed(category, feedNext);
        setFeedItems((prev) => {
          const seen = new Set(prev.map((x) => x.url));
          return [...prev, ...p.items.filter((x) => !seen.has(x.url))];
        });
        setFeedNext(p.nextPage);
      } finally {
        setLoadingMore(false);
      }
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Header: Search field + Category/Filter chips */}
      <div className="shrink-0 px-4 pt-2.5 pb-2 space-y-2 border-b border-[var(--outline-variant)]/30 bg-[var(--bg)]">
        <div className="max-w-3xl mx-auto flex items-center gap-2 h-11 rounded-full bg-[var(--surface-high)] px-4 border border-[var(--outline-variant)]/60 focus-within:border-[var(--primary)]">
          <Search className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={typed}
            onFocus={() => setFocused(true)}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runSearch(typed);
              if (e.key === "Escape") setFocused(false);
            }}
            placeholder="Search YouTube"
            className="flex-1 bg-transparent text-sm outline-none text-[var(--on-bg)] placeholder:text-[var(--on-surface-variant)]"
          />
          {typed || activeQuery ? (
            <button
              onClick={() => {
                setTyped("");
                setActiveQuery(null);
                setFocused(false);
              }}
              className="pressable p-1.5 rounded-full hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => navigate({ name: "subscriptions" })}
                title="Subscriptions"
                className="pressable p-2 rounded-full hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
              >
                <Bell className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigate({ name: "localPlaylists", music: false })}
                title="Video playlists"
                className="pressable p-2 rounded-full hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
              >
                <ListVideo className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigate({ name: "watchHistory" })}
                title="Watch history"
                className="pressable p-2 rounded-full hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
              >
                <History className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Chips row */}
        {!focused && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {activeQuery
              ? YT_FILTERS.map((f) => (
                  <QtChip
                    key={f.id}
                    label={f.label}
                    selected={searchFilter === f.id}
                    onClick={() => runSearch(activeQuery, f.id)}
                  />
                ))
              : FEED_CATEGORIES.map((c) => (
                  <QtChip
                    key={c.id}
                    label={c.label}
                    selected={category === c.id}
                    onClick={() => setCategory(c.id)}
                  />
                ))}
            {!activeQuery && (
              <button
                onClick={() => loadFeed(category)}
                title="Refresh feed"
                className="pressable ml-auto p-1.5 rounded-full hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)] shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${feedLoading ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {focused ? (
          <div className="max-w-2xl mx-auto py-2 px-3">
            {(typed.trim() ? suggestions : recent).map((s) => (
              <div
                key={s}
                onClick={() => runSearch(s)}
                className="pressable flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[var(--surface-low)] cursor-pointer"
              >
                {typed.trim() ? (
                  <Search className="w-4 h-4 text-[var(--on-surface-variant)]" />
                ) : (
                  <History className="w-4 h-4 text-[var(--on-surface-variant)]" />
                )}
                <span className="flex-1 text-sm truncate">{s}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (typed.trim()) {
                      setTyped(s);
                    } else {
                      api.removeSearchHistory(s).then(() => api.listSearchHistory().then(setRecent));
                    }
                  }}
                  className="p-1.5 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                >
                  {typed.trim() ? <ArrowUpLeft className="w-4 h-4" /> : <X className="w-4 h-4" />}
                </button>
              </div>
            ))}
          </div>
        ) : activeQuery ? (
          searchLoading ? (
            <FeedSkeleton />
          ) : searchError ? (
            <ErrorBox message={searchError} onRetry={() => runSearch(activeQuery, searchFilter)} />
          ) : searchItems.length === 0 ? (
            <EmptyBox title="No results" subtitle="Try different keywords" />
          ) : searchFilter === "SHORTS" ? (
            <div className="p-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
                {searchItems.map((item) => (
                  <div key={item.url} onClick={() => openItem(item)} className="pressable cursor-pointer">
                    <Thumbnail src={item.thumbnail} className="w-full aspect-[9/16] rounded-2xl">
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openSheet(item.url, item);
                        }}
                        className="pressable absolute top-2 right-2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <p className="absolute bottom-2.5 inset-x-2.5 text-white text-xs font-semibold line-clamp-2">
                        {item.title}
                      </p>
                    </Thumbnail>
                    {item.viewCount >= 0 && (
                      <p className="text-xs text-[var(--on-surface-variant)] mt-1.5 px-0.5">
                        {formatCount(item.viewCount)} views
                      </p>
                    )}
                  </div>
                ))}
              </div>
              {searchNext && (
                <div className="flex justify-center mt-6">
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="pressable px-5 py-2 rounded-full bg-[var(--surface-high)] text-sm font-semibold"
                  >
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {searchItems.map((item) =>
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
              {searchNext && (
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
            </div>
          )
        ) : feedLoading ? (
          <FeedSkeleton />
        ) : feedError ? (
          <ErrorBox message={feedError} onRetry={() => loadFeed(category)} />
        ) : feedItems.length === 0 ? (
          <EmptyBox
            title={category === "SUBSCRIPTIONS" ? "No subscriptions yet" : "Nothing here yet"}
            subtitle={
              category === "SUBSCRIPTIONS"
                ? "Open a channel and click Subscribe to see its new videos here."
                : "Try another category or search above."
            }
          />
        ) : (
          <div className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {feedItems.map((item) => (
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
              ))}
            </div>
            {feedNext && (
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
          </div>
        )}
      </div>
    </div>
  );
};

// ==================== TAB 2: MUSIC ====================

const MusicTab: React.FC = () => {
  const { navigate, openItem, openSheet, playMusicQueue } = useApp();
  const [mood, setMood] = useState(0);
  const [cache, setCache] = useState<Record<number, MusicShelf[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myPlaylists, setMyPlaylists] = useState<LocalPlaylist[]>([]);

  useEffect(() => {
    api.listLocalPlaylists(true).then(setMyPlaylists).catch(() => {});
  }, []);

  const loadMood = useCallback(
    async (idx: number, force = false) => {
      if (!force && cache[idx]) return;
      setLoading(true);
      setError(null);
      try {
        const shelves = await api.getMusicMood(idx);
        setCache((prev) => ({ ...prev, [idx]: shelves }));
      } catch (e: unknown) {
        setError(String(e));
      } finally {
        setLoading(false);
      }
    },
    [cache],
  );

  useEffect(() => {
    loadMood(mood);
  }, [mood, loadMood]);

  const shelves = cache[mood] ?? [];

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Mood chips */}
      <div className="shrink-0 flex items-center gap-2 overflow-x-auto no-scrollbar px-4 py-2.5 border-b border-[var(--outline-variant)]/30">
        {MUSIC_MOODS.map((label, idx) => (
          <QtChip key={label} label={label} selected={mood === idx} onClick={() => setMood(idx)} />
        ))}
        <button
          onClick={() => loadMood(mood, true)}
          title="Refresh"
          className="pressable ml-auto p-1.5 rounded-full hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)] shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pb-10">
        {/* Your music playlists */}
        <section className="pt-4">
          <div className="flex items-center justify-between px-5 mb-2.5">
            <h2 className="text-lg font-extrabold">Your playlists</h2>
            <button
              onClick={() => navigate({ name: "localPlaylists", music: true })}
              className="pressable px-3.5 py-1.5 rounded-full bg-[var(--surface-high)] text-xs font-semibold"
            >
              See all
            </button>
          </div>
          <div className="flex gap-3.5 overflow-x-auto px-5 pb-2 no-scrollbar">
            <button
              onClick={() => navigate({ name: "localPlaylists", music: true })}
              className="pressable w-[120px] shrink-0 text-left"
            >
              <div className="w-[120px] h-[120px] rounded-[20px] bg-[var(--primary-container)] text-[var(--primary)] flex items-center justify-center">
                <Plus className="w-9 h-9" />
              </div>
              <p className="text-xs font-semibold mt-2 truncate">
                {myPlaylists.length === 0 ? "New playlist" : "New / import"}
              </p>
            </button>
            {myPlaylists.map((p) => (
              <button
                key={p.id}
                onClick={() => navigate({ name: "localPlaylist", id: p.id })}
                className="pressable w-[120px] shrink-0 text-left"
              >
                <div className="w-[120px] h-[120px] rounded-[20px] overflow-hidden bg-[var(--surface-high)] flex items-center justify-center">
                  {p.covers.length === 0 ? (
                    <Music className="w-9 h-9 text-[var(--primary)]" />
                  ) : p.covers.length < 4 ? (
                    <img src={p.covers[0]} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
                      {p.covers.slice(0, 4).map((c, idx) => (
                        <img key={idx} src={c} alt="" className="w-full h-full object-cover" />
                      ))}
                    </div>
                  )}
                </div>
                <p className="text-xs font-semibold mt-2 truncate">{p.name}</p>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  {p.count} {p.count === 1 ? "song" : "songs"}
                </p>
              </button>
            ))}
          </div>
        </section>

        {loading && shelves.length === 0 ? (
          <div className="p-5 space-y-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <div className="h-5 w-40 rounded-full shimmer" />
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 5 }).map((__, j) => (
                    <div key={j} className="w-40 h-40 rounded-2xl shimmer shrink-0" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : error && shelves.length === 0 ? (
          <ErrorBox message={error} onRetry={() => loadMood(mood, true)} />
        ) : (
          shelves.map((shelf) => (
            <section key={shelf.title} className="mt-6">
              <div className="flex items-center justify-between px-5 mb-2.5">
                <h2 className="text-lg font-extrabold">{shelf.title}</h2>
                {shelf.style !== "PLAYLISTS" &&
                  shelf.style !== "ARTISTS" &&
                  shelf.style !== "SPEED_DIAL" && (
                    <button
                      onClick={() => playMusicQueue(shelf.items, 0)}
                      className="pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface-high)] text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Play all
                    </button>
                  )}
              </div>

              {shelf.style === "SPEED_DIAL" ? (
                <div className="grid grid-flow-col grid-rows-3 gap-2 overflow-x-auto px-5 pb-2 no-scrollbar auto-cols-[240px]">
                  <button
                    onClick={() =>
                      playMusicQueue(
                        [...shelf.items].sort(() => Math.random() - 0.5),
                        0,
                      )
                    }
                    className="pressable h-16 rounded-2xl bg-[var(--surface-highest)] px-4 flex items-center gap-3.5"
                  >
                    <Shuffle className="w-5 h-5 text-[var(--primary)]" />
                    <span className="text-sm font-bold">Shuffle play</span>
                  </button>
                  {shelf.items.map((song, i) => (
                    <button
                      key={song.url}
                      onClick={() => playMusicQueue(shelf.items, i)}
                      className="pressable h-16 rounded-2xl bg-[var(--surface)] hover:bg-[var(--surface-high)] flex items-center overflow-hidden text-left"
                    >
                      <Thumbnail src={song.thumbnail} className="w-16 h-16" />
                      <div className="min-w-0 flex-1 px-3">
                        <p className="text-xs font-semibold truncate">{song.title}</p>
                        <p className="text-[11px] text-[var(--on-surface-variant)] truncate mt-0.5">
                          {song.uploader}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : shelf.style === "QUICK_PICKS" ? (
                <div className="flex gap-3 overflow-x-auto px-5 pb-2 no-scrollbar">
                  {Array.from({ length: Math.ceil(shelf.items.length / 4) }).map((_, col) => {
                    const group = shelf.items.slice(col * 4, col * 4 + 4);
                    return (
                      <div
                        key={col}
                        className="w-[340px] shrink-0 rounded-[20px] bg-[var(--surface)] p-1.5 space-y-0.5"
                      >
                        {group.map((song, idx) => (
                          <div
                            key={song.url}
                            onClick={() => playMusicQueue(shelf.items, col * 4 + idx)}
                            className="pressable flex items-center gap-3 p-1.5 rounded-xl hover:bg-[var(--surface-high)] cursor-pointer"
                          >
                            <Thumbnail src={song.thumbnail} className="w-12 h-12 rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold truncate">{song.title}</p>
                              <p className="text-xs text-[var(--on-surface-variant)] truncate">
                                {[song.uploader, formatDuration(song.durationSec)]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openSheet(song.url, song);
                              }}
                              title="Download"
                              className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              ) : shelf.style === "ARTISTS" ? (
                <div className="flex gap-4 overflow-x-auto px-5 pb-2 no-scrollbar">
                  {shelf.items.map((artist) => (
                    <button
                      key={artist.url}
                      onClick={() => openItem(artist)}
                      className="pressable w-28 shrink-0 flex flex-col items-center"
                    >
                      <div className="w-28 h-28 rounded-full overflow-hidden bg-[var(--surface-high)] ring-2 ring-[var(--primary)]/25">
                        {artist.thumbnail && (
                          <img
                            src={artist.thumbnail}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <p className="text-xs font-semibold truncate w-full text-center mt-2">
                        {artist.title}
                      </p>
                    </button>
                  ))}
                </div>
              ) : shelf.style === "PLAYLISTS" ? (
                <div className="flex gap-3.5 overflow-x-auto px-5 pb-2 no-scrollbar">
                  {shelf.items.map((pl) => (
                    <button
                      key={pl.url}
                      onClick={() => openItem(pl)}
                      className="pressable w-[190px] shrink-0 text-left"
                    >
                      <Thumbnail src={pl.thumbnail} className="w-[190px] h-[190px] rounded-[18px]">
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 text-white text-xs font-semibold">
                          <ListVideo className="w-4 h-4" />
                          {pl.streamCount > 0 ? `${pl.streamCount} songs` : "Playlist"}
                        </div>
                      </Thumbnail>
                      <p className="text-sm font-semibold line-clamp-2 mt-2">{pl.title}</p>
                      {pl.uploader && (
                        <p className="text-xs text-[var(--on-surface-variant)] truncate">
                          {pl.uploader}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto px-5 pb-2 no-scrollbar">
                  {shelf.items.map((song, i) => (
                    <div
                      key={song.url}
                      onClick={() => playMusicQueue(shelf.items, i)}
                      className="pressable w-[164px] shrink-0 cursor-pointer"
                    >
                      <Thumbnail src={song.thumbnail} className="w-[164px] h-[164px] rounded-[20px]">
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openSheet(song.url, song);
                          }}
                          className="pressable absolute top-2 right-2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <div className="absolute bottom-2 right-2 w-9 h-9 rounded-full brand-bg text-[var(--on-primary)] flex items-center justify-center shadow">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </Thumbnail>
                      <p className="text-sm font-semibold line-clamp-2 mt-2 leading-snug">
                        {song.title}
                      </p>
                      <p className="text-xs text-[var(--on-surface-variant)] truncate">
                        {song.uploader}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
};

// ==================== TAB 3: MORE ====================

const MoreTab: React.FC = () => {
  const { navigate } = useApp();

  const shortcuts = [
    {
      title: "Bulk download",
      hint: "Many links at once, saved in one folder",
      color: "#FF8A3D",
      icon: <ListChecks className="w-5 h-5" />,
      onClick: () => navigate({ name: "bulk" }),
    },
    {
      title: "Subscriptions",
      hint: "Channels you follow and their new videos",
      color: "#FF0033",
      icon: <Bell className="w-5 h-5" />,
      onClick: () => navigate({ name: "subscriptions" }),
    },
    {
      title: "Video playlists",
      hint: "Made or imported in QuickTube",
      color: "#4C8DFF",
      icon: <ListVideo className="w-5 h-5" />,
      onClick: () => navigate({ name: "localPlaylists", music: false }),
    },
    {
      title: "Music playlists",
      hint: "Songs you saved or imported",
      color: "#B65CFF",
      icon: <ListMusic className="w-5 h-5" />,
      onClick: () => navigate({ name: "localPlaylists", music: true }),
    },
    {
      title: "Watch history",
      hint: "Pick up where you left off",
      color: "#9B6BFF",
      icon: <History className="w-5 h-5" />,
      onClick: () => navigate({ name: "watchHistory" }),
    },
    {
      title: "Browse sites",
      hint: "Open a site, copy a video's link, paste it here",
      color: "#2FCB7A",
      icon: <Globe className="w-5 h-5" />,
      onClick: () => navigate({ name: "sites" }),
    },
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-[760px] mx-auto px-5 py-6">
        <h2 className="text-base font-bold mb-3 px-1">Your tools</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {shortcuts.map((s) => (
            <button
              key={s.title}
              onClick={s.onClick}
              className="pressable text-left rounded-[20px] bg-[var(--surface-low)] border border-[var(--outline-variant)]/60 hover:border-[var(--primary)]/40 p-4 transition-colors"
            >
              <div
                style={{ backgroundColor: `${s.color}22`, color: s.color }}
                className="w-10 h-10 rounded-xl flex items-center justify-center"
              >
                {s.icon}
              </div>
              <p className="text-sm font-bold mt-3">{s.title}</p>
              <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">{s.hint}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
