import React, { useCallback, useEffect, useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import {
  Bell,
  ChevronRight,
  Download,
  Edit3,
  History,
  Info,
  Link as LinkIcon,
  ListMusic,
  ListVideo,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { api, formatDuration, looksLikeUrl, normalizeUrl } from "../api";
import {
  Avatar,
  BrandTile,
  ConfirmDialog,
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
import type {
  LocalPlaylist,
  LocalPlaylistEntry,
  MediaItem,
  PlayHistoryEntry,
  Site,
  Subscription,
} from "../types";

// ==================== SUBSCRIPTIONS ====================

export const SubscriptionsScreen: React.FC = () => {
  const { back, navigate, openItem, openSheet, showToast } = useApp();
  const [channels, setChannels] = useState<Subscription[]>([]);
  const [videos, setVideos] = useState<MediaItem[]>([]);
  const [tab, setTab] = useState<"VIDEOS" | "CHANNELS">("VIDEOS");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Subscription | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const subs = await api.listSubscriptions();
      setChannels(subs);
      if (subs.length > 0) {
        const feed = await api.getSubscriptionsFeed();
        setVideos(feed);
      } else {
        setVideos([]);
      }
    } catch (e: unknown) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title="Subscriptions"
        subtitle={`${channels.length} channels · saved locally on Windows`}
        onBack={back}
        actions={
          <button
            onClick={load}
            title="Refresh"
            className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />

      {channels.length > 0 && (
        <div className="shrink-0 flex items-center gap-2 px-5 py-2 border-b border-[var(--outline-variant)]/30">
          <QtChip label="Videos" selected={tab === "VIDEOS"} onClick={() => setTab("VIDEOS")} />
          <QtChip label="Channels" selected={tab === "CHANNELS"} onClick={() => setTab("CHANNELS")} />
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[960px] mx-auto py-3 px-4">
          {loading && channels.length === 0 ? (
            <FeedSkeleton />
          ) : channels.length === 0 ? (
            <EmptyBox
              title="No subscriptions yet"
              subtitle="Open any YouTube channel and click Subscribe. Its new videos will appear here."
              icon={<Bell className="w-7 h-7" />}
            />
          ) : tab === "CHANNELS" ? (
            <div className="space-y-1">
              {channels.map((c) => (
                <div
                  key={c.url}
                  onClick={() => navigate({ name: "channel", url: c.url })}
                  className="pressable flex items-center gap-3.5 px-3 py-2.5 rounded-2xl hover:bg-[var(--surface-low)] cursor-pointer"
                >
                  <Avatar src={c.avatar} name={c.name} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold truncate">{c.name}</p>
                    <p className="text-xs text-[var(--on-surface-variant)]">
                      Since {new Date(c.subscribedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setLeaving(c);
                    }}
                    className="pressable px-3.5 py-1.5 rounded-full bg-[var(--surface-high)] text-xs font-semibold text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                  >
                    Unsubscribe
                  </button>
                </div>
              ))}
            </div>
          ) : error ? (
            <ErrorBox message={error} onRetry={load} />
          ) : (
            <div className="space-y-4">
              <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                {channels.map((c) => (
                  <button
                    key={c.url}
                    onClick={() => navigate({ name: "channel", url: c.url })}
                    className="pressable w-[68px] shrink-0 flex flex-col items-center"
                  >
                    <Avatar src={c.avatar} name={c.name} size={54} />
                    <span className="text-[11px] font-medium truncate w-full text-center mt-1">
                      {c.name}
                    </span>
                  </button>
                ))}
              </div>
              {videos.length === 0 ? (
                <EmptyBox title="No videos yet" subtitle="Click refresh to check again" />
              ) : (
                <div className="space-y-1">
                  {videos.map((v) => (
                    <MediaRow
                      key={v.url}
                      item={v}
                      onClick={() => openItem(v)}
                      onDownload={() => openSheet(v.url, v)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {leaving && (
        <ConfirmDialog
          title={`Unsubscribe from ${leaving.name}?`}
          message="Its new videos won't show up here any more."
          confirmLabel="Unsubscribe"
          destructive
          onConfirm={async () => {
            await api.unsubscribeChannel(leaving.url);
            setLeaving(null);
            showToast("Unsubscribed");
            load();
          }}
          onCancel={() => setLeaving(null)}
        />
      )}
    </div>
  );
};

// ==================== WATCH HISTORY ====================

export const WatchHistoryScreen: React.FC = () => {
  const { back, openItem, settings, updateSettings } = useApp();
  const [entries, setEntries] = useState<PlayHistoryEntry[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(() => {
    api
      .listPlayHistory()
      .then((list) =>
        setEntries(list.filter((e) => e.key.startsWith("web:") || e.key.startsWith("music:"))),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const grouped = (() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const yesterdayMs = todayMs - 86_400_000;
    const map: Record<string, PlayHistoryEntry[]> = { Today: [], Yesterday: [], Earlier: [] };
    for (const e of entries) {
      if (e.openedAt >= todayMs) map.Today.push(e);
      else if (e.openedAt >= yesterdayMs) map.Yesterday.push(e);
      else map.Earlier.push(e);
    }
    return Object.entries(map).filter(([, list]) => list.length > 0);
  })();

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title="Watch history"
        onBack={back}
        actions={
          entries.length > 0 && (
            <button
              onClick={() => setConfirmClear(true)}
              className="pressable px-3 py-1.5 rounded-full text-xs font-bold text-[var(--primary)] hover:bg-[var(--surface-high)]"
            >
              Clear all
            </button>
          )
        }
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[860px] mx-auto px-5 py-3">
          <div className="flex items-center justify-between gap-4 py-3 px-4 rounded-2xl bg-[var(--surface-low)] border border-[var(--outline-variant)]/50 mb-4">
            <div>
              <p className="text-sm font-semibold">Keep watch history</p>
              <p className="text-xs text-[var(--on-surface-variant)]">
                Saved only on this PC. Videos continue where you left off.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.playHistory}
              onChange={(e) => updateSettings({ playHistory: e.target.checked })}
              className="w-5 h-5 accent-[var(--primary)] cursor-pointer"
            />
          </div>

          {entries.length === 0 ? (
            <EmptyBox
              title="No videos watched yet"
              subtitle="YouTube videos you watch here show up in this list."
              icon={<History className="w-7 h-7" />}
            />
          ) : (
            grouped.map(([day, list]) => (
              <div key={day} className="mb-5">
                <h3 className="text-xs font-bold text-[var(--on-surface-variant)] px-2 mb-2">
                  {day}
                </h3>
                <div className="space-y-1">
                  {list.map((e) => {
                    const url = e.key.replace(/^(web:|music:)/, "");
                    const progress =
                      e.durationMs > 0 ? Math.min(1, e.positionMs / e.durationMs) : 0;
                    const leftSec = Math.max(0, Math.floor((e.durationMs - e.positionMs) / 1000));
                    return (
                      <div
                        key={e.key}
                        onClick={() =>
                          openItem({
                            url,
                            title: e.title,
                            thumbnail: e.thumbnail,
                            uploader: e.uploader || "",
                            uploaderUrl: null,
                            uploaderAvatar: null,
                            durationSec: Math.floor(e.durationMs / 1000),
                            viewCount: -1,
                            uploadDate: null,
                            isLive: false,
                            isShort: false,
                            kind: "VIDEO",
                            subscriberCount: -1,
                            streamCount: -1,
                            description: null,
                            publishedAt: 0,
                          })
                        }
                        className="pressable flex items-center gap-3 p-2 rounded-2xl hover:bg-[var(--surface-low)] cursor-pointer"
                      >
                        <Thumbnail src={e.thumbnail} className="w-36 aspect-video rounded-xl">
                          {e.durationMs > 0 && (
                            <span className="absolute bottom-2 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white">
                              {progress > 0.95 ? "Watched" : `${formatDuration(leftSec)} left`}
                            </span>
                          )}
                          <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/30">
                            <div
                              className="h-full bg-[#FF0033]"
                              style={{ width: `${progress * 100}%` }}
                            />
                          </div>
                        </Thumbnail>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold line-clamp-2">{e.title}</p>
                          {e.uploader && (
                            <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">
                              {e.uploader}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={async (ev) => {
                            ev.stopPropagation();
                            await api.removePlayHistory([e.key]);
                            load();
                          }}
                          className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Clear watch history?"
          message="Your YouTube history and saved positions will be removed from this PC."
          confirmLabel="Clear"
          destructive
          onConfirm={async () => {
            await api.clearPlayHistory();
            setConfirmClear(false);
            load();
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
};

// ==================== LOCAL PLAYLISTS ====================

export const LocalPlaylistsScreen: React.FC<{ music: boolean }> = ({ music }) => {
  const { back, navigate, showToast } = useApp();
  const [lists, setLists] = useState<LocalPlaylist[]>([]);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [inputVal, setInputVal] = useState("");

  const load = useCallback(() => {
    api.listLocalPlaylists(music).then(setLists).catch(() => {});
  }, [music]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title={music ? "Music playlists" : "Video playlists"}
        subtitle="Saved locally on this PC"
        onBack={back}
      />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-[820px] mx-auto space-y-4">
          <div className="flex gap-2.5">
            <PillButton
              label="New playlist"
              onClick={() => {
                setInputVal("");
                setCreating(true);
              }}
              icon={<Plus className="w-4 h-4" />}
              className="flex-1"
            />
            <PillButton
              label={busyImport ? "Importing…" : "Import link"}
              onClick={() => {
                setInputVal("");
                setImporting(true);
              }}
              icon={<LinkIcon className="w-4 h-4" />}
              secondary
              disabled={busyImport}
              className="flex-1"
            />
          </div>

          {lists.length === 0 ? (
            <EmptyBox
              title="No playlists yet"
              subtitle={
                music
                  ? "Create a playlist or import a YouTube Music / SoundCloud playlist link."
                  : "Create a playlist or import a YouTube playlist link."
              }
              icon={music ? <ListMusic className="w-7 h-7" /> : <ListVideo className="w-7 h-7" />}
            />
          ) : (
            <div className="space-y-2">
              {lists.map((p) => (
                <button
                  key={p.id}
                  onClick={() => navigate({ name: "localPlaylist", id: p.id })}
                  className="pressable w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[var(--surface-low)] text-left"
                >
                  <div
                    className={`rounded-2xl overflow-hidden bg-[var(--surface-high)] flex items-center justify-center shrink-0 ${
                      p.isMusic ? "w-16 h-16" : "w-28 aspect-video"
                    }`}
                  >
                    {p.covers.length === 0 ? (
                      <ListVideo className="w-7 h-7 text-[var(--primary)]" />
                    ) : (
                      <img src={p.covers[0]} alt="" className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold truncate">{p.name}</p>
                    <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">
                      {p.count} {p.isMusic ? (p.count === 1 ? "song" : "songs") : p.count === 1 ? "video" : "videos"}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--on-surface-variant)]" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {(creating || importing) && (
        <div
          onClick={() => {
            setCreating(false);
            setImporting(false);
          }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold">
              {creating ? "New playlist" : "Import a playlist"}
            </h3>
            <input
              type="text"
              autoFocus
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={
                creating
                  ? "Playlist name"
                  : music
                  ? "YouTube Music or SoundCloud playlist URL"
                  : "YouTube playlist URL"
              }
              className="w-full mt-3 px-3.5 py-2.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-sm outline-none focus:border-[var(--primary)]"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => {
                  setCreating(false);
                  setImporting(false);
                }}
                className="pressable px-4 py-2 rounded-full text-xs font-semibold text-[var(--on-surface-variant)]"
              >
                Cancel
              </button>
              <button
                disabled={!inputVal.trim()}
                onClick={async () => {
                  const val = inputVal.trim();
                  if (creating) {
                    setCreating(false);
                    const id = await api.createLocalPlaylist(val, music);
                    navigate({ name: "localPlaylist", id });
                  } else {
                    setImporting(false);
                    setBusyImport(true);
                    try {
                      const id = await api.importLocalPlaylist(val, music);
                      navigate({ name: "localPlaylist", id });
                    } catch (e: unknown) {
                      showToast(`Import failed: ${String(e)}`, 4000);
                    } finally {
                      setBusyImport(false);
                    }
                  }
                }}
                className="pressable px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold disabled:opacity-40"
              >
                {creating ? "Create" : "Import"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LocalPlaylistDetailScreen: React.FC<{ id: number }> = ({ id }) => {
  const { back, navigate, openItem, playMusicQueue, setVideoQueue, showToast } = useApp();
  const [playlist, setPlaylist] = useState<LocalPlaylist | null>(null);
  const [entries, setEntries] = useState<LocalPlaylistEntry[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const [all, ent] = await Promise.all([
      api.listLocalPlaylists(),
      api.getLocalPlaylistEntries(id),
    ]);
    setPlaylist(all.find((p) => p.id === id) ?? null);
    setEntries(ent);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const items = entries.map((e) => e.item);

  const playFrom = (list: MediaItem[], idx: number) => {
    if (!playlist || !list[idx]) return;
    if (playlist.isMusic) {
      playMusicQueue(list, idx);
    } else {
      setVideoQueue({ name: playlist.name, items: list });
      openItem(list[idx]);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title={playlist?.name || "Playlist"}
        subtitle={
          playlist
            ? `${entries.length} ${playlist.isMusic ? "songs" : "videos"}`
            : undefined
        }
        onBack={back}
        actions={
          playlist && (
            <>
              <button
                onClick={() => {
                  const text = `${playlist.name}\n${items.map((i) => i.url).join("\n")}`;
                  writeText(text).catch(() => {});
                  showToast("Playlist links copied");
                }}
                title="Copy links"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setNewName(playlist.name);
                  setRenaming(true);
                }}
                title="Rename"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setDeleting(true)}
                title="Delete"
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--error)]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )
        }
      />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-[860px] mx-auto space-y-5">
          {playlist && (
            <div className="flex flex-wrap gap-2.5">
              <PillButton
                label="Play all"
                onClick={() => playFrom(items, 0)}
                icon={<Play className="w-4 h-4 fill-current" />}
                disabled={items.length === 0}
              />
              <PillButton
                label="Shuffle"
                onClick={() =>
                  playFrom(
                    [...items].sort(() => Math.random() - 0.5),
                    0,
                  )
                }
                icon={<Shuffle className="w-4 h-4" />}
                secondary
                disabled={items.length === 0}
              />
              <PillButton
                label="Download all"
                onClick={() =>
                  navigate({
                    name: "bulk",
                    initialText: items.map((i) => i.url).join("\n"),
                    initialName: playlist.name,
                  })
                }
                icon={<Download className="w-4 h-4" />}
                secondary
                disabled={items.length === 0}
              />
            </div>
          )}

          {entries.length === 0 ? (
            <EmptyBox title="Nothing here yet" subtitle="Save videos or songs to this playlist." />
          ) : (
            <div className="space-y-1">
              {entries.map((e, idx) => (
                <div
                  key={e.id}
                  onClick={() => playFrom(items, idx)}
                  className="pressable flex items-center gap-3 p-2 rounded-2xl hover:bg-[var(--surface-low)] cursor-pointer"
                >
                  <Thumbnail
                    src={e.item.thumbnail}
                    className={
                      playlist?.isMusic
                        ? "w-14 h-14 rounded-xl"
                        : "w-32 aspect-video rounded-xl"
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold line-clamp-2">{e.item.title}</p>
                    <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">
                      {[e.item.uploader, formatDuration(e.item.durationSec)]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <button
                    onClick={async (ev) => {
                      ev.stopPropagation();
                      await api.removeLocalPlaylistEntry(e.id);
                      load();
                    }}
                    className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {renaming && (
        <div
          onClick={() => setRenaming(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold">Rename playlist</h3>
            <input
              type="text"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full mt-3 px-3.5 py-2.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-sm outline-none focus:border-[var(--primary)]"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setRenaming(false)}
                className="px-4 py-2 text-xs font-semibold text-[var(--on-surface-variant)]"
              >
                Cancel
              </button>
              <button
                disabled={!newName.trim()}
                onClick={async () => {
                  await api.renameLocalPlaylist(id, newName);
                  setRenaming(false);
                  load();
                }}
                className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this playlist?"
          message="Only the list is removed; downloaded files stay on disk."
          confirmLabel="Delete"
          destructive
          onConfirm={async () => {
            await api.deleteLocalPlaylist(id);
            setDeleting(false);
            back();
          }}
          onCancel={() => setDeleting(false)}
        />
      )}
    </div>
  );
};

// ==================== SITES PAGE ====================

export const SitesScreen: React.FC = () => {
  const { back, openExternal, setHomeTab, selectRootTab } = useApp();
  const [sites, setSites] = useState<Site[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");

  const load = useCallback(() => {
    api.listSites().then(setSites).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpen = (s: Site) => {
    if (s.url === "quicktube://youtube") {
      setHomeTab(1);
      selectRootTab("home");
    } else {
      openExternal(s.url, true);
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <QtTopBar
        title="Sites"
        onBack={back}
        actions={
          <button
            onClick={() => {
              setName("");
              setUrl("");
              setAdding(true);
            }}
            title="Add a site"
            className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
          >
            <Plus className="w-5 h-5" />
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="max-w-[920px] mx-auto space-y-5">
          <div className="rounded-2xl bg-[var(--primary-container)] px-4 py-3.5 flex items-center gap-3">
            <Info className="w-5 h-5 text-[var(--primary)] shrink-0" />
            <p className="text-xs sm:text-sm text-[var(--on-bg)]">
              Sites open in your web browser. Copy a video's link there, then switch back to
              QuickTube: the Download tab detects copied links automatically.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {sites.map((s) => (
              <div
                key={s.id}
                onClick={() => handleOpen(s)}
                className="pressable rounded-[18px] bg-[var(--surface-low)] border border-[var(--outline-variant)]/50 hover:border-[var(--primary)]/40 py-4 px-2 flex flex-col items-center cursor-pointer"
              >
                <BrandTile name={s.name || s.url} size={50} />
                <p className="text-xs font-bold truncate max-w-full mt-2.5">{s.name}</p>
                {!s.builtIn && (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteSite(s.id);
                      load();
                    }}
                    className="mt-1.5 text-[11px] text-[var(--on-surface-variant)] hover:text-[var(--error)]"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {adding && (
        <div
          onClick={() => setAdding(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-base font-bold">Add a site</h3>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 40))}
              placeholder="Name (e.g. Rumble)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-sm outline-none focus:border-[var(--primary)]"
            />
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value.trim())}
              placeholder="Address (e.g. rumble.com)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-sm outline-none focus:border-[var(--primary)]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setAdding(false)}
                className="px-4 py-2 text-xs font-semibold text-[var(--on-surface-variant)]"
              >
                Cancel
              </button>
              <button
                disabled={!name.trim() || !looksLikeUrl(url)}
                onClick={async () => {
                  await api.addSite(name, normalizeUrl(url));
                  setAdding(false);
                  load();
                }}
                className="px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
