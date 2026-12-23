import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Check,
  CheckSquare,
  Download,
  Film,
  ListChecks,
  ListPlus,
  Music,
  Play,
  Shuffle,
  Square,
  X,
} from "lucide-react";
import { api, formatCount } from "../api";
import {
  Avatar,
  EmptyBox,
  ErrorBox,
  FeedSkeleton,
  MediaRow,
  PillButton,
  QtChip,
  QtTopBar,
  Thumbnail,
} from "../components/Ui";
import { useApp } from "../state/AppContext";
import { BATCH_QUALITIES, type MediaItem } from "../types";

export const ListPageScreen: React.FC<{ url: string; isChannel: boolean }> = ({
  url,
  isChannel,
}) => {
  const { back, openItem, openSheet, openBulkSheet, showToast, setVideoQueue } = useApp();
  const [header, setHeader] = useState<MediaItem | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [description, setDescription] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [tab, setTab] = useState("VIDEOS");
  const [loading, setLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [qualityPicker, setQualityPicker] = useState<MediaItem[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isChannel) {
        const ch = await api.getChannelDetails(url);
        setHeader(ch.item);
        setBanner(ch.banner);
        setDescription(ch.description);
        setItems(ch.videos.items);
        setNextPage(ch.videos.nextPage);
        const subs = await api.listSubscriptions();
        setSubscribed(subs.some((s) => s.url === ch.item.url || s.url === url));
      } else {
        const pl = await api.getPlaylistDetails(url);
        setHeader(pl.item);
        setItems(pl.videos.items);
        setNextPage(pl.videos.nextPage);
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

  const switchChannelTab = async (nextTab: string) => {
    setTab(nextTab);
    if (nextTab === "ABOUT") return;
    setTabLoading(true);
    try {
      const p = await api.getChannelTab(header?.url || url, nextTab);
      setItems(p.items);
      setNextPage(p.nextPage);
    } catch (e: unknown) {
      showToast(String(e));
    } finally {
      setTabLoading(false);
    }
  };

  const loadMore = async () => {
    if (!nextPage) return;
    try {
      if (isChannel) {
        const p = await api.getChannelTab(header?.url || url, tab, nextPage);
        setItems((prev) => [...prev, ...p.items]);
        setNextPage(p.nextPage);
      } else {
        const pl = await api.getPlaylistDetails(url, nextPage);
        setItems((prev) => [...prev, ...pl.videos.items]);
        setNextPage(pl.videos.nextPage);
      }
    } catch {
      // ignore
    }
  };

  const videos = items.filter((i) => i.kind === "VIDEO");

  const playFrom = (list: MediaItem[], idx: number) => {
    if (!list[idx]) return;
    setVideoQueue({ name: header?.title || "Playlist", items: list });
    openItem(list[idx]);
  };

  const toggleSub = async () => {
    if (!header) return;
    if (subscribed) {
      await api.unsubscribeChannel(header.url);
      setSubscribed(false);
      showToast("Unsubscribed");
    } else {
      await api.subscribeChannel(header.url, header.title, header.thumbnail);
      setSubscribed(true);
      showToast(`Subscribed to ${header.title}`);
    }
  };

  const savePlaylistLocally = async () => {
    try {
      await api.importLocalPlaylist(url, false);
      showToast("Saved to your video playlists");
    } catch (e: unknown) {
      showToast(`Couldn't save playlist: ${String(e)}`);
    }
  };

  const toggleItemSelect = (itemUrl: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(itemUrl)) next.delete(itemUrl);
      else next.add(itemUrl);
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title={
          selecting
            ? `${selected.size} selected`
            : header?.title || (isChannel ? "Channel" : "Playlist")
        }
        onBack={() => {
          if (selecting) {
            setSelecting(false);
            setSelected(new Set());
          } else {
            back();
          }
        }}
        actions={
          selecting ? (
            <button
              onClick={() => {
                if (selected.size === videos.length) setSelected(new Set());
                else setSelected(new Set(videos.map((v) => v.url)));
              }}
              className="pressable px-3 py-1.5 rounded-full text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-high)]"
            >
              {selected.size === videos.length ? "Clear" : "Select all"}
            </button>
          ) : (
            videos.length > 0 && (
              <button
                onClick={() => setSelecting(true)}
                title="Select videos"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
              >
                <ListChecks className="w-5 h-5" />
              </button>
            )
          )
        }
      />

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <FeedSkeleton />
        ) : error ? (
          <ErrorBox message={error} onRetry={load} />
        ) : (
          <div className="max-w-[980px] mx-auto pb-12">
            {banner && (
              <div className="w-full h-36 sm:h-48 overflow-hidden bg-[var(--surface-high)]">
                <img src={banner} alt="" className="w-full h-full object-cover" />
              </div>
            )}

            {header && (
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-4">
                  {isChannel ? (
                    <Avatar src={header.thumbnail} name={header.title} size={72} />
                  ) : (
                    <Thumbnail src={header.thumbnail} className="w-40 aspect-video rounded-2xl" />
                  )}
                  <div className="min-w-0 flex-1">
                    <h1 className="text-xl font-extrabold truncate">{header.title}</h1>
                    <p className="text-xs text-[var(--on-surface-variant)] mt-1">
                      {isChannel
                        ? header.subscriberCount >= 0
                          ? `${formatCount(header.subscriberCount)} subscribers`
                          : "YouTube Channel"
                        : [
                            header.uploader,
                            `${header.streamCount > 0 ? header.streamCount : videos.length} videos`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </p>
                    {isChannel && (
                      <div className="mt-2.5">
                        <PillButton
                          label={subscribed ? "Subscribed" : "Subscribe"}
                          onClick={toggleSub}
                          icon={
                            subscribed ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />
                          }
                          secondary={subscribed}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Playlist play + save controls */}
                {!isChannel && videos.length > 0 && !selecting && (
                  <div className="flex flex-wrap gap-2">
                    <PillButton
                      label="Play all"
                      onClick={() => playFrom(videos, 0)}
                      icon={<Play className="w-4 h-4 fill-current" />}
                    />
                    <PillButton
                      label="Shuffle"
                      onClick={() =>
                        playFrom(
                          [...videos].sort(() => Math.random() - 0.5),
                          0,
                        )
                      }
                      icon={<Shuffle className="w-4 h-4" />}
                      secondary
                    />
                    <PillButton
                      label="Save playlist"
                      onClick={savePlaylistLocally}
                      icon={<ListPlus className="w-4 h-4" />}
                      secondary
                    />
                  </div>
                )}

                {/* Batch download actions */}
                {videos.length > 0 && !selecting && tab !== "ABOUT" && (
                  <div className="flex flex-wrap gap-2">
                    <PillButton
                      label={isChannel ? `Download all (${videos.length})` : `Bulk select & download`}
                      onClick={() =>
                        isChannel
                          ? setQualityPicker(videos)
                          : openBulkSheet({ playlistUrl: url })
                      }
                      icon={<Download className="w-4 h-4" />}
                    />
                    <PillButton
                      label="Select here"
                      onClick={() => setSelecting(true)}
                      icon={<ListChecks className="w-4 h-4" />}
                      secondary
                    />
                  </div>
                )}

                {/* Channel Tabs */}
                {isChannel && (
                  <div className="flex items-center gap-2 pt-1 overflow-x-auto no-scrollbar">
                    {["VIDEOS", "SHORTS", "LIVE", "PLAYLISTS", "ABOUT"].map((t) => (
                      <QtChip
                        key={t}
                        label={t[0] + t.slice(1).toLowerCase()}
                        selected={tab === t}
                        onClick={() => switchChannelTab(t)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Channel About */}
            {isChannel && tab === "ABOUT" ? (
              <div className="px-5">
                <div className="rounded-2xl bg-[var(--surface-low)] border border-[var(--outline-variant)]/50 p-5">
                  <h3 className="text-sm font-bold mb-2">About</h3>
                  <p className="text-sm text-[var(--on-surface-variant)] whitespace-pre-wrap leading-relaxed">
                    {description || "No channel description."}
                  </p>
                </div>
              </div>
            ) : tabLoading ? (
              <FeedSkeleton />
            ) : items.length === 0 ? (
              <EmptyBox title="No videos" />
            ) : (
              <div className="px-3 space-y-1">
                {items.map((item) => {
                  const isSel = selected.has(item.url);
                  return (
                    <MediaRow
                      key={item.url}
                      item={item}
                      onClick={() => {
                        if (selecting && item.kind === "VIDEO") toggleItemSelect(item.url);
                        else if (!isChannel && item.kind === "VIDEO") {
                          const i = videos.findIndex((v) => v.url === item.url);
                          playFrom(videos, i >= 0 ? i : 0);
                        } else {
                          openItem(item);
                        }
                      }}
                      onDownload={selecting ? undefined : () => openSheet(item.url, item)}
                      trailing={
                        selecting && item.kind === "VIDEO" ? (
                          <div className="pr-2 text-[var(--primary)]">
                            {isSel ? (
                              <CheckSquare className="w-5 h-5" />
                            ) : (
                              <Square className="w-5 h-5 text-[var(--on-surface-variant)]" />
                            )}
                          </div>
                        ) : undefined
                      }
                    />
                  );
                })}
                {nextPage && (
                  <div className="flex justify-center py-5">
                    <button
                      onClick={loadMore}
                      className="pressable px-5 py-2 rounded-full bg-[var(--surface-high)] text-sm font-semibold"
                    >
                      Load more
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Multi-select bottom bar */}
      {selecting && (
        <div className="shrink-0 p-3.5 bg-[var(--surface)] border-t border-[var(--outline-variant)]/60 flex justify-center">
          <PillButton
            label={
              selected.size === 0
                ? "Select videos to download"
                : `Download (${selected.size})`
            }
            onClick={() => setQualityPicker(videos.filter((v) => selected.has(v.url)))}
            icon={<Download className="w-4 h-4" />}
            disabled={selected.size === 0}
            className="w-full max-w-md"
          />
        </div>
      )}

      {/* Batch Quality Picker Bottom Sheet */}
      {qualityPicker && (
        <div
          onClick={() => setQualityPicker(null)}
          className="qt-backdrop-in fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center px-0 sm:px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="qt-sheet-in w-full max-w-[540px] rounded-t-[28px] bg-[var(--surface-low)] border-t border-x border-[var(--outline-variant)]/80 shadow-[0_-12px_40px_rgba(0,0,0,0.45)] pb-5"
          >
            <div
              onClick={() => setQualityPicker(null)}
              className="flex justify-center pt-3 pb-2 cursor-pointer"
            >
              <div className="w-9 h-1 rounded-full bg-[var(--on-surface-variant)]/40" />
            </div>
            <div className="px-5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-base font-bold">
                  Download {qualityPicker.length} {qualityPicker.length === 1 ? "video" : "videos"} as
                </h3>
                <button onClick={() => setQualityPicker(null)}>
                  <X className="w-4 h-4 text-[var(--on-surface-variant)]" />
                </button>
              </div>
              <p className="text-xs text-[var(--on-surface-variant)] mb-3">
                Each video gets this quality, or the closest one it has.
              </p>
              <div className="space-y-1">
                {BATCH_QUALITIES.map((q) => (
                  <button
                    key={q.id}
                    onClick={() => {
                      api.enqueueBatchDownload(qualityPicker, q.id);
                      setQualityPicker(null);
                      setSelecting(false);
                      setSelected(new Set());
                      showToast(`Adding ${qualityPicker.length} videos to downloads…`);
                    }}
                    className="pressable w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-[var(--surface-high)] text-left"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[var(--primary-container)] text-[var(--primary)] flex items-center justify-center">
                      {q.id === "AUDIO" || q.id === "MP3" ? (
                        <Music className="w-4 h-4" />
                      ) : (
                        <Film className="w-4 h-4" />
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{q.label}</p>
                      <p className="text-xs text-[var(--on-surface-variant)]">{q.hint}</p>
                    </div>
                    <Download className="w-4 h-4 text-[var(--on-surface-variant)]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
