import React, { useState } from "react";
import {
  Binoculars,
  Download,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { api, classifyLink, normalizeUrl } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import { formatRelativeTime, isTauriRuntime } from "../../utils/mediahuman";

interface PreviewSource {
  url: string;
  title: string;
  kind: "CHANNEL" | "PLAYLIST";
  avatar: string | null;
  knownUrls: string[];
  videoCount: number;
}

export const TrackingModal: React.FC = () => {
  const {
    settings,
    trackedSources,
    trackingChecking,
    addTrackedSource,
    deleteTrackedSource,
    checkTrackedSource,
    checkAllTrackedSources,
    addTrackedNewToQueue,
    showToast,
    setModal,
  } = useDownloader();

  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewSource | null>(null);
  const [autoAdd, setAutoAdd] = useState(settings.trackingAutoAdd);
  const [saveAsAudio, setSaveAsAudio] = useState(settings.audioOnlyMode);
  const [subfolder, setSubfolder] = useState("");
  const [intervalMin, setIntervalMin] = useState(settings.trackingIntervalMin || 60);

  const handleLoad = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    if (!isTauriRuntime()) {
      showToast("Channel & playlist loading requires the desktop app");
      return;
    }
    const norm = normalizeUrl(raw);
    const kind = classifyLink(norm);
    setLoading(true);
    try {
      if (kind === "CHANNEL") {
        const ch = await api.getChannelDetails(norm);
        const urls = ch.videos.items.map((v) => v.url);
        setPreview({
          url: norm,
          title: ch.item.title || "YouTube Channel",
          kind: "CHANNEL",
          avatar: ch.item.thumbnail,
          knownUrls: urls,
          videoCount: urls.length,
        });
        setSubfolder(ch.item.title || "");
      } else {
        const pl = await api.getPlaylistDetails(norm);
        const urls = pl.videos.items.map((v) => v.url);
        setPreview({
          url: norm,
          title: pl.item.title || "Playlist",
          kind: "PLAYLIST",
          avatar: pl.item.thumbnail,
          knownUrls: urls,
          videoCount: urls.length,
        });
        setSubfolder(pl.item.title || "");
      }
    } catch (err: unknown) {
      showToast(`Couldn't load link: ${String(err)}`, "error", 3800);
    } finally {
      setLoading(false);
    }
  };

  const handleTrack = async () => {
    if (!preview) return;
    try {
      await addTrackedSource({
        url: preview.url,
        title: preview.title,
        kind: preview.kind,
        avatar: preview.avatar,
        autoAdd,
        saveAsAudio,
        subfolder,
        intervalMin,
        knownUrls: preview.knownUrls,
      });
      setPreview(null);
      setUrlInput("");
      setSubfolder("");
      showToast(`Now tracking "${preview.title}"`, "success");
    } catch (err: unknown) {
      showToast(`Failed to track: ${String(err)}`, "error");
    }
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[620px] max-h-[84vh] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Binoculars className="w-4 h-4 text-[var(--mh-accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">
              Tracking — Channels &amp; Playlists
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

        {/* Add new tracked channel/playlist */}
        <div className="p-4 border-b border-[var(--mh-row-border)] space-y-3">
          <form onSubmit={handleLoad} className="flex items-center gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste YouTube channel or playlist URL to track…"
              className="flex-1 h-[32px] px-3 rounded-lg bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] text-[var(--mh-text)] outline-none"
            />
            <button
              type="submit"
              disabled={!urlInput.trim() || loading}
              className="h-[32px] px-3.5 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Load
            </button>
          </form>

          {preview && (
            <div className="p-3 rounded-lg bg-[var(--mh-filter-bg)] border border-[var(--mh-accent-border)] space-y-3">
              <div className="flex items-center gap-3">
                {preview.avatar ? (
                  <img
                    src={preview.avatar}
                    alt=""
                    className="w-11 h-11 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-lg bg-[var(--surface-high)] flex items-center justify-center shrink-0">
                    <Binoculars className="w-5 h-5 text-[var(--mh-accent)]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[var(--mh-text)] truncate">
                    {preview.title}
                  </p>
                  <p className="text-[11.5px] text-[var(--mh-text-muted)]">
                    {preview.kind === "CHANNEL" ? "YouTube Channel" : "Playlist"} ·{" "}
                    {preview.videoCount} current videos indexed
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoAdd}
                    onChange={(e) => setAutoAdd(e.target.checked)}
                    className="accent-[var(--mh-accent)]"
                  />
                  <span>Auto-add new videos to queue</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsAudio}
                    onChange={(e) => setSaveAsAudio(e.target.checked)}
                    className="accent-[var(--mh-accent)]"
                  />
                  <span>Save as audio only</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--mh-text-muted)] shrink-0">Subfolder:</span>
                  <input
                    type="text"
                    value={subfolder}
                    onChange={(e) => setSubfolder(e.target.value)}
                    className="flex-1 h-[26px] px-2 rounded bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12px] outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--mh-text-muted)] shrink-0">Check every:</span>
                  <select
                    value={intervalMin}
                    onChange={(e) => setIntervalMin(parseInt(e.target.value, 10))}
                    className="flex-1 h-[26px] px-2 rounded bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12px] outline-none"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>1 hour</option>
                    <option value={360}>6 hours</option>
                    <option value={1440}>24 hours</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="mh-pill-btn h-[28px] px-3 rounded-md text-[12px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleTrack}
                  className="h-[28px] px-3.5 rounded-md bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Track
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tracked list */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--mh-row-border)]">
          {trackedSources.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <Binoculars className="w-8 h-8 text-[var(--mh-text-subtle)] mx-auto mb-2 opacity-60" />
              <p className="text-[13px] font-medium text-[var(--mh-text)]">
                No tracked channels or playlists yet
              </p>
              <p className="text-[12px] text-[var(--mh-text-muted)] mt-1">
                Paste a channel or playlist link above to watch it for new uploads automatically.
              </p>
            </div>
          ) : (
            trackedSources.map((src) => (
              <div
                key={src.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--mh-row-hover)]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {src.avatar ? (
                    <img
                      src={src.avatar}
                      alt=""
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--mh-row-border)]"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[var(--surface-high)] flex items-center justify-center shrink-0">
                      <Binoculars className="w-4 h-4 text-[var(--mh-accent)]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[12.5px] font-semibold text-[var(--mh-text)] truncate">
                        {src.title}
                      </p>
                      {src.saveAsAudio && (
                        <span className="px-1.5 py-0 rounded bg-[var(--mh-accent-soft)] text-[var(--mh-accent)] text-[10px] font-semibold inline-flex items-center gap-0.5">
                          <Music className="w-2.5 h-2.5" />
                          Audio
                        </span>
                      )}
                      {src.newItems.length > 0 && (
                        <span className="px-1.5 py-0 rounded-full bg-[var(--mh-danger)] text-white text-[10px] font-bold">
                          +{src.newItems.length} new
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--mh-text-muted)] truncate">
                      {src.kind === "CHANNEL" ? "Channel" : "Playlist"} · {src.knownCount} videos ·
                      Checked {formatRelativeTime(src.lastCheckedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {src.newItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => addTrackedNewToQueue(src.id)}
                      title="Add newly found videos to queue"
                      className="h-[26px] px-2.5 rounded-md bg-[var(--mh-accent)] text-white text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Add ({src.newItems.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => checkTrackedSource(src.id)}
                    disabled={trackingChecking}
                    title="Update now"
                    className="mh-pill-btn w-[28px] h-[26px] rounded-md flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-accent)]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${trackingChecking ? "animate-spin" : ""}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteTrackedSource(src.id)}
                    title="Stop tracking"
                    className="mh-pill-btn w-[28px] h-[26px] rounded-md flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <button
            type="button"
            disabled={trackedSources.length === 0 || trackingChecking}
            onClick={checkAllTrackedSources}
            className="mh-pill-btn h-[30px] px-3 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${trackingChecking ? "animate-spin" : ""}`} />
            Update all now
          </button>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
