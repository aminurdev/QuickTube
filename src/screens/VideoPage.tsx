import React, { useCallback, useEffect, useMemo, useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  Bell,
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  ListPlus,
  Loader2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { api, formatCount, formatDurationMs, formatViews } from "../api";
import { PlayerView } from "../components/PlayerView";
import { Avatar, ErrorBox, MediaRow, PillButton, QtTopBar } from "../components/Ui";
import { useApp } from "../state/AppContext";
import type { DownloadOption, LocalPlaylist, VideoDetails } from "../types";

function playableOptions(d: VideoDetails): DownloadOption[] {
  const map = new Map<number, DownloadOption>();
  for (const o of d.options) {
    if (o.kind !== "VIDEO" || o.extractAudio || o.height <= 0 || o.protocol !== "HTTP") continue;
    const prev = map.get(o.height);
    if (!prev || (o.ext === "mp4" && prev.ext !== "mp4")) {
      map.set(o.height, o);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.height - a.height);
}

export const VideoPage: React.FC<{
  url: string;
  previewTitle?: string;
  previewThumbnail?: string | null;
}> = ({ url, previewTitle, previewThumbnail }) => {
  const {
    back,
    navigate,
    openItem,
    openSheet,
    openExternal,
    showToast,
    nowPlaying,
    ended,
    positionMs,
    fullscreen,
    setFullscreen,
    playMedia,
    seekTo,
    videoQueue,
  } = useApp();

  const [details, setDetails] = useState<VideoDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<number | null>(null);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [playlistModal, setPlaylistModal] = useState(false);
  const [localPlaylists, setLocalPlaylists] = useState<LocalPlaylist[]>([]);

  const startPlayback = useCallback(
    async (d: VideoDetails, targetHeight: number | null, keepPosition: boolean) => {
      const opts = playableOptions(d);
      const chosen =
        opts.find((o) => o.height === targetHeight) ??
        opts.find((o) => o.height <= 1080) ??
        opts[opts.length - 1];
      const rawVideoUrl = chosen?.url ?? d.playbackUrl ?? d.hlsUrl;
      if (!rawVideoUrl) return;

      const videoProxy = await api.registerStreamUrl(
        rawVideoUrl,
        d.headers,
        chosen?.mimeType ?? d.playbackMime ?? "video/mp4",
      );
      let audioProxy: string | null = null;
      if (chosen?.audioUrl) {
        audioProxy = await api.registerStreamUrl(chosen.audioUrl, d.headers, "audio/mp4");
      }

      setQuality(chosen?.height ?? null);
      playMedia({
        key: url,
        historyKey: `web:${url}`,
        title: d.item.title || previewTitle || "Video",
        subtitle: d.item.uploader,
        artwork: d.item.thumbnail || previewThumbnail || null,
        isVideo: true,
        src: videoProxy,
        audioSrc: audioProxy,
        startMs: keepPosition ? positionMs : 0,
      });
    },
    [playMedia, positionMs, previewThumbnail, previewTitle, url],
  );

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      try {
        const d = await api.getVideoDetails(url, force);
        setDetails(d);
        if (nowPlaying?.key !== url) {
          await startPlayback(d, null, false);
        }
        // Check subscription & saved state
        if (d.item.uploaderUrl) {
          const subs = await api.listSubscriptions();
          setSubscribed(subs.some((s) => s.url === d.item.uploaderUrl));
        }
        const savedList = await api.listSavedVideos();
        setSaved(savedList.some((s) => s.url === url));
      } catch (e: unknown) {
        setError(String(e));
      } finally {
        setLoading(false);
      }
    },
    [nowPlaying?.key, startPlayback, url],
  );

  useEffect(() => {
    load(false);
  }, [url]);

  // Auto-advance video queue when video finishes
  useEffect(() => {
    if (ended && nowPlaying?.key === url && videoQueue) {
      const idx = videoQueue.items.findIndex((i) => i.url === url);
      if (idx >= 0 && idx + 1 < videoQueue.items.length) {
        openItem(videoQueue.items[idx + 1]);
      }
    }
  }, [ended, nowPlaying?.key, openItem, url, videoQueue]);

  useEffect(() => {
    return () => {
      if (fullscreen) setFullscreen(false);
    };
  }, [fullscreen, setFullscreen]);

  const qualities = useMemo(() => (details ? playableOptions(details) : []), [details]);

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-40 bg-black">
        <PlayerView className="w-full h-full" onRetry={() => details && startPlayback(details, quality, true)} />
      </div>
    );
  }

  const toggleSub = async () => {
    if (!details?.item.uploaderUrl) return;
    if (subscribed) {
      await api.unsubscribeChannel(details.item.uploaderUrl);
      setSubscribed(false);
      showToast("Unsubscribed");
    } else {
      await api.subscribeChannel(
        details.item.uploaderUrl,
        details.item.uploader,
        details.item.uploaderAvatar,
      );
      setSubscribed(true);
      showToast(`Subscribed to ${details.item.uploader}`);
    }
  };

  const toggleSave = async () => {
    if (!details) return;
    const isNowSaved = await api.toggleSavedVideo({
      url,
      title: details.item.title,
      thumbnail: details.item.thumbnail,
      uploader: details.item.uploader,
      durationSec: details.item.durationSec,
      savedAt: Date.now(),
    });
    setSaved(isNowSaved);
    showToast(isNowSaved ? "Saved to Watch later" : "Removed from Watch later");
  };

  const openPlaylistPicker = async () => {
    const lists = await api.listLocalPlaylists(false);
    setLocalPlaylists(lists);
    setPlaylistModal(true);
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar title={details?.item.title || previewTitle || "Video"} onBack={back} />

      {error && !details ? (
        <div className="flex-1 overflow-y-auto">
          <ErrorBox message={error} onRetry={() => load(true)} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden px-4 lg:px-5 gap-5 py-3">
          {/* Left pane: Player + Details */}
          <div className="lg:flex-1 lg:overflow-y-auto lg:pr-1 space-y-4">
            <div className="w-full aspect-video max-h-[68vh] rounded-2xl overflow-hidden bg-black shadow-lg">
              <PlayerView
                className="w-full h-full"
                onRetry={() => (details ? startPlayback(details, quality, true) : load(true))}
              />
            </div>

            <div>
              <h1 className="text-xl font-bold leading-snug text-[var(--on-bg)]">
                {details?.item.title || previewTitle || "Loading…"}
              </h1>
              {details && (
                <p className="text-xs text-[var(--on-surface-variant)] mt-1">
                  {[formatViews(details.item.viewCount, details.item.isLive), details.uploadDate]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}

              {/* Channel row */}
              {details && (
                <div className="flex items-center justify-between gap-3 mt-4 flex-wrap">
                  <button
                    onClick={() =>
                      details.item.uploaderUrl &&
                      navigate({ name: "channel", url: details.item.uploaderUrl })
                    }
                    className="pressable flex items-center gap-3 text-left rounded-xl p-1 -ml-1 hover:bg-[var(--surface-low)]"
                  >
                    <Avatar
                      src={details.item.uploaderAvatar}
                      name={details.item.uploader}
                      size={42}
                    />
                    <div>
                      <p className="text-sm font-bold text-[var(--on-bg)]">
                        {details.item.uploader || "Channel"}
                      </p>
                      {details.subscriberCount >= 0 && (
                        <p className="text-xs text-[var(--on-surface-variant)]">
                          {formatCount(details.subscriberCount)} subscribers
                        </p>
                      )}
                    </div>
                  </button>
                  {details.item.uploaderUrl && (
                    <PillButton
                      label={subscribed ? "Subscribed" : "Subscribe"}
                      onClick={toggleSub}
                      icon={subscribed ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                      secondary={subscribed}
                    />
                  )}
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <PillButton
                  label="Download"
                  onClick={() => openSheet(url, details?.item)}
                  icon={<Download className="w-4 h-4" />}
                />
                {qualities.length > 0 && (
                  <div className="relative">
                    <PillButton
                      label={quality ? `${quality}p` : "Quality"}
                      onClick={() => setQualityOpen((v) => !v)}
                      icon={<SlidersHorizontal className="w-4 h-4" />}
                      secondary
                    />
                    {qualityOpen && (
                      <div className="absolute left-0 top-12 z-30 min-w-[120px] rounded-2xl bg-[var(--surface-high)] border border-[var(--outline-variant)] py-1.5 shadow-xl">
                        {qualities.map((o) => (
                          <button
                            key={o.height}
                            onClick={() => {
                              setQualityOpen(false);
                              if (details) startPlayback(details, o.height, true);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-highest)] flex items-center justify-between ${
                              quality === o.height ? "text-[var(--primary)]" : ""
                            }`}
                          >
                            <span>{o.height}p</span>
                            {quality === o.height && <Check className="w-3.5 h-3.5" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <PillButton
                  label={saved ? "Saved" : "Watch later"}
                  onClick={toggleSave}
                  icon={<Bookmark className={`w-4 h-4 ${saved ? "fill-current" : ""}`} />}
                  secondary
                />
                <PillButton
                  label="Playlist"
                  onClick={openPlaylistPicker}
                  icon={<ListPlus className="w-4 h-4" />}
                  secondary
                />
                <PillButton
                  label="Copy link"
                  onClick={() => {
                    writeText(url).catch(() => {});
                    showToast("Link copied");
                  }}
                  icon={<Copy className="w-4 h-4" />}
                  secondary
                />
                <PillButton
                  label="Browser"
                  onClick={() => openExternal(url)}
                  icon={<ExternalLink className="w-4 h-4" />}
                  secondary
                />
              </div>

              {/* Chapters */}
              {details && details.chapters.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-bold text-[var(--on-surface-variant)] mb-2">Chapters</p>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {details.chapters.map((c) => (
                      <button
                        key={c.startMs}
                        onClick={() => seekTo(c.startMs)}
                        className="pressable shrink-0 px-3 py-2 rounded-xl bg-[var(--surface-high)] hover:bg-[var(--surface-highest)] text-left max-w-[200px]"
                      >
                        <p className="text-[11px] font-bold text-[var(--primary)]">
                          {formatDurationMs(c.startMs)}
                        </p>
                        <p className="text-xs font-medium truncate mt-0.5">{c.title}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Expandable Description */}
              {details && details.description && (
                <div
                  onClick={() => setDescExpanded((v) => !v)}
                  className="pressable mt-4 rounded-2xl bg-[var(--surface-high)] p-4 cursor-pointer"
                >
                  <p
                    className={`text-sm text-[var(--on-bg)]/90 whitespace-pre-wrap leading-relaxed ${
                      descExpanded ? "" : "line-clamp-4"
                    }`}
                  >
                    {details.description}
                  </p>
                  <p className="text-xs font-bold text-[var(--primary)] mt-2">
                    {descExpanded ? "Show less" : "Show more"}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right pane: Up next */}
          <aside className="lg:w-[370px] xl:w-[410px] shrink-0 lg:overflow-y-auto pb-6">
            <h2 className="text-sm font-bold text-[var(--on-bg)] px-2 mb-2">Up next</h2>
            {loading && !details ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
              </div>
            ) : (
              <div className="space-y-1">
                {(details?.related ?? []).map((item) => (
                  <MediaRow
                    key={item.url}
                    item={item}
                    onClick={() => openItem(item)}
                    onDownload={() => openSheet(item.url, item)}
                  />
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Save to Playlist Modal */}
      {playlistModal && details && (
        <div
          onClick={() => setPlaylistModal(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold">Save to playlist</h3>
              <button onClick={() => setPlaylistModal(false)}>
                <X className="w-4 h-4 text-[var(--on-surface-variant)]" />
              </button>
            </div>
            {localPlaylists.length === 0 ? (
              <p className="text-xs text-[var(--on-surface-variant)] py-4">
                No video playlists yet. Create one in More → Video playlists.
              </p>
            ) : (
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {localPlaylists.map((p) => (
                  <button
                    key={p.id}
                    onClick={async () => {
                      await api.addToLocalPlaylist(p.id, details.item);
                      setPlaylistModal(false);
                      showToast(`Added to ${p.name}`);
                    }}
                    className="pressable w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--surface-highest)] flex items-center justify-between"
                  >
                    <span className="text-sm font-semibold truncate">{p.name}</span>
                    <span className="text-xs text-[var(--on-surface-variant)]">{p.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
