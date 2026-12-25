import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  ListVideo,
  Music,
  PlayCircle,
  Scissors,
  X,
} from "lucide-react";
import {
  api,
  extractPlaylistId,
  formatBytes,
  formatDuration,
  formatDurationMs,
  optionToRequest,
  optionTotalSize,
  parseClipTime,
  urlHost,
} from "../api";
import { useApp } from "../state/AppContext";
import type { DownloadOption, DownloadTask, VideoDetails } from "../types";
import { Badge, ErrorBox, PillButton, Thumbnail } from "./Ui";

function orderedOptions(all: DownloadOption[]): DownloadOption[] {
  const audio = all.filter((o) => o.kind === "AUDIO");
  const video = all.filter((o) => o.kind === "VIDEO").sort((a, b) => a.height - b.height);
  return [...audio, ...video];
}

function quickPicks(all: DownloadOption[]): DownloadOption[] {
  const audio = all.filter((o) => o.kind === "AUDIO").slice(0, 2);
  const video = orderedOptions(all).filter((o) => o.kind === "VIDEO");
  if (video.length <= 3) return [...audio, ...video];
  const low = [...video].reverse().find((v) => v.height > 0 && v.height <= 360) ?? video[0];
  const mid =
    [...video].reverse().find((v) => v.height > 360 && v.height <= 720) ??
    video[Math.floor(video.length / 2)];
  const best = video[video.length - 1];
  const unique = Array.from(new Map([low, mid, best].map((x) => [x.id, x])).values());
  return [...audio, ...unique];
}

function defaultChoice(all: DownloadOption[], pref: string): DownloadOption | null {
  const ordered = orderedOptions(all);
  const videos = ordered.filter((o) => o.kind === "VIDEO");
  const audio = ordered.filter((o) => o.kind === "AUDIO");
  const near = (h: number) =>
    [...videos].reverse().find((v) => v.height > 0 && v.height <= h) ??
    videos.find((v) => v.height > h);
  let pick: DownloadOption | undefined;
  switch (pref) {
    case "P360":
      pick = near(360);
      break;
    case "P1080":
      pick = near(1080);
      break;
    case "P1440":
      pick = near(1440);
      break;
    case "P2160":
      pick = near(2160);
      break;
    case "P2880":
      pick = near(2880);
      break;
    case "P4320":
      pick = near(4320);
      break;
    case "P8640":
      pick = near(8640);
      break;
    case "BEST":
      pick = videos[videos.length - 1];
      break;
    case "AUDIO":
      pick = audio.find((a) => a.ext !== "mp3") ?? audio[0];
      break;
    case "MP3":
      pick = audio.find((a) => a.ext === "mp3") ?? audio[0];
      break;
    default: {
      const m = /^P?(\d+)$/i.exec(pref || "");
      pick = m ? near(parseInt(m[1], 10)) : near(720);
      break;
    }
  }
  return pick ?? near(720) ?? videos[Math.floor(videos.length / 2)] ?? ordered[0] ?? null;
}

function formatHint(o: DownloadOption): string {
  if (o.kind === "AUDIO") {
    if (o.ext === "m4a") return "M4A, compact and clear";
    if (o.ext === "mp3") return "MP3, plays on every device";
    return o.info || `${o.ext.toUpperCase()} audio`;
  }
  if (o.height > 0 && o.height <= 480) return "Normal quality, saves space";
  if (o.height > 480 && o.height <= 720) return "Clear view, quick to download";
  if (o.height > 720 && o.height <= 1100) return "Sharp detail for desktop screens";
  if (o.height > 1100 && o.height < 2160) return "Crisp 2K detail for high-DPI monitors";
  if (o.height >= 2160 && o.height < 4320) return "4K+ Ultra HD for big displays";
  if (o.height >= 4320) return "8K+ Ultra HD, maximum original detail";
  return o.info;
}

function shortLabel(o: DownloadOption): string {
  if (o.kind === "VIDEO" && o.height > 0) return `${o.height}p`;
  const m = o.title.match(/\(([^)]{1,10})\)$/);
  return m ? m[1] : o.title.slice(0, 14);
}

export const DownloadSheetHost: React.FC = () => {
  const { sheet, closeSheet, openBulkSheet, settings, showToast, selectRootTab, openExternal } = useApp();
  const [renderedSheet, setRenderedSheet] = useState(sheet);
  const [closing, setClosing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState<VideoDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cut, setCut] = useState<[number, number] | null>(null);
  const [startText, setStartText] = useState("0:00");
  const [endText, setEndText] = useState("0:00");
  const [laterOpen, setLaterOpen] = useState(false);
  const [customTime, setCustomTime] = useState("01:00");
  const [duplicate, setDuplicate] = useState<{ task: DownloadTask; option: DownloadOption } | null>(
    null,
  );

  const load = async (targetUrl: string, force = false) => {
    setLoading(true);
    setError(null);
    setShowAll(false);
    setSelectedId(null);
    setCut(null);
    setDuplicate(null);
    try {
      const d = await api.resolveDownloadUrl(targetUrl, force);
      setDetails(d);
      if ((d.clipEndMs ?? 0) > (d.clipStartMs ?? 0)) {
        const s = d.clipStartMs ?? 0;
        const e = d.clipEndMs ?? 0;
        setCut([s, e]);
        setStartText(formatDurationMs(s));
        setEndText(formatDurationMs(e));
      }
    } catch (e: unknown) {
      setDetails(null);
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (sheet) {
      setRenderedSheet(sheet);
      setClosing(false);
      load(sheet.url, false);
    } else if (renderedSheet) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setRenderedSheet(null);
        setClosing(false);
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [sheet]);

  const durationMs = (details?.item.durationSec ?? 0) * 1000;

  const choices = useMemo(() => {
    const raw = details?.options ?? [];
    if (!cut) return raw;
    return raw.filter((o) => o.protocol === "HTTP" && !o.extractAudio && o.ext !== "mp3");
  }, [details, cut]);

  const selected = useMemo(() => {
    return choices.find((c) => c.id === selectedId) ?? defaultChoice(choices, settings.defaultQuality);
  }, [choices, selectedId, settings.defaultQuality]);

  if (!renderedSheet) return null;
  const activeSheet = renderedSheet;
  const embeddedPlaylistId = extractPlaylistId(activeSheet.url);

  const displayedList = showAll ? orderedOptions(choices) : quickPicks(choices);
  const audioList = displayedList.filter((o) => o.kind === "AUDIO");
  const videoList = displayedList.filter((o) => o.kind === "VIDEO");

  const enqueueNow = async (opt: DownloadOption, startAfter = 0) => {
    if (!details) return;
    const req = optionToRequest(
      opt,
      details.item.title || activeSheet.preview?.title || "video",
      details.item.url || activeSheet.url,
      details.item.thumbnail || activeSheet.preview?.thumbnail || null,
      details.item.durationSec,
      details.headers,
      cut,
      startAfter,
    );
    try {
      await api.enqueueDownload(req);
      showToast(
        startAfter > 0
          ? `Scheduled for ${new Date(startAfter).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
          : "Added to downloads",
      );
      closeSheet();
    } catch (e: unknown) {
      showToast(`Couldn't start download: ${String(e)}`, 4000);
    }
  };

  const handleDownloadClick = async (opt: DownloadOption) => {
    if (!details) return;
    if (!cut) {
      const quality =
        opt.kind === "VIDEO" && opt.height > 0
          ? `${opt.height}p`
          : opt.kind === "AUDIO"
          ? opt.bitrate > 0
            ? `${opt.ext.toUpperCase()} ${opt.bitrate}K`
            : opt.ext.toUpperCase()
          : null;
      const existing = await api.findExistingDownload(
        details.item.url || activeSheet.url,
        details.item.title,
        quality,
      );
      if (existing) {
        setDuplicate({ task: existing, option: opt });
        return;
      }
    }
    await enqueueNow(opt, 0);
  };

  const toggleCut = () => {
    if (cut) {
      setCut(null);
    } else if (durationMs > 0) {
      setCut([0, durationMs]);
      setStartText("0:00");
      setEndText(formatDurationMs(durationMs));
    }
  };

  const shownSize = (() => {
    if (!selected) return -1;
    let s = optionTotalSize(selected);
    if (selected.extractAudio && s > 0 && !["mp3", "flac", "wav", "aac", "opus"].includes(selected.ext)) {
      s = Math.floor(s / 8);
    }
    if (cut && durationMs > 0 && s > 0) {
      s = Math.floor(s * ((cut[1] - cut[0]) / durationMs));
    }
    return s;
  })();

  const scheduleAt = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map((x) => parseInt(x, 10));
    const d = new Date();
    d.setHours(h || 1, m || 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  };

  return (
    <div
      onClick={closeSheet}
      className={`${
        closing ? "qt-backdrop-out pointer-events-none" : "qt-backdrop-in"
      } fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center px-0 sm:px-4`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`${
          closing ? "qt-sheet-out" : "qt-sheet-in"
        } w-full max-w-[540px] max-h-[86vh] flex flex-col rounded-t-[28px] bg-[var(--surface-low)] border-t border-x border-[var(--outline-variant)]/80 shadow-[0_-12px_40px_rgba(0,0,0,0.45)] overflow-hidden`}
      >
        {/* Android Bottom Sheet Drag Handle */}
        <div
          onClick={closeSheet}
          title="Close"
          className="flex justify-center pt-3 pb-1.5 cursor-pointer shrink-0 group"
        >
          <div className="w-9 h-1 rounded-full bg-[var(--on-surface-variant)]/40 group-hover:bg-[var(--on-surface-variant)]/70 transition-colors" />
        </div>

        {/* Top bar / Header */}
        <div className="px-5 pt-1 pb-2.5 shrink-0">
          {showAll ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAll(false)}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)]"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-base font-bold flex-1">All formats</h2>
              <button
                onClick={closeSheet}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Thumbnail
                src={details?.item.thumbnail ?? activeSheet.preview?.thumbnail}
                className="w-24 aspect-video rounded-xl"
              >
                {(details?.item.durationSec ?? 0) > 0 && (
                  <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white">
                    {formatDuration(details!.item.durationSec)}
                  </span>
                )}
              </Thumbnail>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold line-clamp-2 text-[var(--on-bg)] leading-snug">
                  {details?.item.title || activeSheet.preview?.title || "Resolving link…"}
                </p>
                <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">
                  {urlHost(activeSheet.url)}
                </p>
              </div>
              {details?.cuttable && durationMs > 0 && !loading && (
                <button
                  onClick={toggleCut}
                  title={cut ? "Download whole video" : "Cut: download only a clip"}
                  className={`pressable w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                    cut
                      ? "bg-[var(--primary-container)] text-[var(--primary)]"
                      : "hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
                  }`}
                >
                  <Scissors className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={closeSheet}
                className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* If this video URL is inside a YouTube playlist, offer 1-click switch to bulk-select playlist */}
          {embeddedPlaylistId && !showAll && (
            <button
              onClick={() => {
                const listUrl = `https://www.youtube.com/playlist?list=${embeddedPlaylistId}`;
                closeSheet();
                window.setTimeout(() => openBulkSheet({ playlistUrl: listUrl }), 230);
              }}
              className="pressable mt-2.5 w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-[var(--primary-container)] border border-[var(--primary)]/25 text-left"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--on-bg)]">
                <ListVideo className="w-4 h-4 text-[var(--primary)] shrink-0" />
                This video is in a playlist
              </span>
              <span className="text-xs font-bold text-[var(--primary)] shrink-0">
                Select playlist →
              </span>
            </button>
          )}

          {/* Video Cut Panel */}
          {cut && !showAll && durationMs > 0 && (
            <div className="mt-3 p-3 rounded-2xl bg-[var(--surface-high)] space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5 text-[var(--primary)]">
                  <Scissors className="w-3.5 h-3.5" />
                  Cut · {formatDurationMs(cut[1] - cut[0])}
                </span>
                <button
                  onClick={() => setCut(null)}
                  className="text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-[var(--on-surface-variant)]">Start</label>
                  <input
                    type="text"
                    value={startText}
                    onChange={(e) => {
                      setStartText(e.target.value);
                      const ms = parseClipTime(e.target.value);
                      if (ms !== null && ms >= 0 && ms < cut[1] - 1000) {
                        setCut([ms, cut[1]]);
                      }
                    }}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-xs font-medium outline-none focus:border-[var(--primary)]"
                  />
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1000, cut[1] - 1000)}
                    value={cut[0]}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setCut([v, cut[1]]);
                      setStartText(formatDurationMs(v));
                    }}
                    className="w-full mt-1"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[var(--on-surface-variant)]">End</label>
                  <input
                    type="text"
                    value={endText}
                    onChange={(e) => {
                      setEndText(e.target.value);
                      const ms = parseClipTime(e.target.value);
                      if (ms !== null && ms > cut[0] + 1000 && ms <= durationMs) {
                        setCut([cut[0], ms]);
                      }
                    }}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-xs font-medium outline-none focus:border-[var(--primary)]"
                  />
                  <input
                    type="range"
                    min={Math.min(durationMs, cut[0] + 1000)}
                    max={durationMs}
                    value={cut[1]}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setCut([cut[0], v]);
                      setEndText(formatDurationMs(v));
                    }}
                    className="w-full mt-1"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-2">
          {loading ? (
            <div className="px-5 py-3 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 h-12">
                  <div className="w-8 h-8 rounded-xl shimmer" />
                  <div className="h-3.5 rounded-full shimmer flex-1 max-w-[170px]" />
                  <div className="flex-1" />
                  <div className="h-3 rounded-full shimmer w-12" />
                  <div className="w-5 h-5 rounded-full shimmer" />
                </div>
              ))}
            </div>
          ) : error || !details || choices.length === 0 ? (
            <div className="px-5 pb-4">
              <ErrorBox
                message={error || "No downloadable formats found for this link."}
                onRetry={() => load(activeSheet.url, true)}
              />
              <PillButton
                label="Open in browser"
                onClick={() => openExternal(activeSheet.url, false)}
                icon={<ExternalLink className="w-4 h-4" />}
                secondary
                className="w-full"
              />
            </div>
          ) : (
            <div>
              {audioList.length > 0 && (
                <>
                  <p className="px-5 pt-2 pb-1 text-xs font-semibold text-[var(--on-surface-variant)]">
                    Music
                  </p>
                  {audioList.map((o) => (
                    <OptionRow
                      key={o.id}
                      option={o}
                      detailed={showAll}
                      selected={selected?.id === o.id}
                      onSelect={() => setSelectedId(o.id)}
                    />
                  ))}
                </>
              )}
              {videoList.length > 0 && (
                <>
                  <p className="px-5 pt-3 pb-1 text-xs font-semibold text-[var(--on-surface-variant)]">
                    Video
                  </p>
                  {videoList.map((o) => (
                    <OptionRow
                      key={o.id}
                      option={o}
                      detailed={showAll}
                      selected={selected?.id === o.id}
                      onSelect={() => setSelectedId(o.id)}
                    />
                  ))}
                </>
              )}
              {!showAll && choices.length > displayedList.length && (
                <button
                  onClick={() => setShowAll(true)}
                  className="pressable w-full flex items-center justify-between px-5 py-3 text-sm font-medium text-[var(--on-bg)] hover:bg-[var(--surface-high)]/60"
                >
                  <span>More formats</span>
                  <span className="flex items-center gap-1 text-xs text-[var(--on-surface-variant)]">
                    All {choices.length}
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom action bar */}
        {!loading && selected && (
          <div className="px-5 pt-2.5 pb-4 flex items-center gap-2 shrink-0 bg-[var(--surface-low)]">
            <PillButton
              label={`${cut ? "Download cut · " : "Download · "}${shortLabel(selected)}${
                shownSize > 0 ? ` · ${cut ? "~" : ""}${formatBytes(shownSize)}` : ""
              }`}
              onClick={() => handleDownloadClick(selected)}
              icon={<Download className="w-4 h-4" />}
              className="flex-1"
            />
            <button
              onClick={() => setLaterOpen(true)}
              title="Download later"
              className="pressable w-11 h-11 rounded-full bg-[var(--surface-high)] hover:bg-[var(--surface-highest)] flex items-center justify-center text-[var(--on-bg)] shrink-0"
            >
              <Clock className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Download Later Dialog */}
      {laterOpen && selected && (
        <div
          onClick={() => setLaterOpen(false)}
          className="fixed inset-0 z-60 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl space-y-2"
          >
            <h3 className="text-base font-bold mb-2">Download later</h3>
            <button
              onClick={() => {
                setLaterOpen(false);
                enqueueNow(selected, Date.now() + 3600_000);
              }}
              className="pressable w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--surface-highest)] text-sm font-medium"
            >
              In 1 hour
            </button>
            <button
              onClick={() => {
                setLaterOpen(false);
                enqueueNow(selected, scheduleAt("01:00"));
              }}
              className="pressable w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--surface-highest)]"
            >
              <p className="text-sm font-medium">Tonight at 1:00 AM</p>
              <p className="text-xs text-[var(--on-surface-variant)]">While you sleep</p>
            </button>
            <div className="pt-2 border-t border-[var(--outline-variant)]/60 flex items-center gap-2">
              <input
                type="time"
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--surface-low)] border border-[var(--outline-variant)] text-sm outline-none"
              />
              <button
                onClick={() => {
                  setLaterOpen(false);
                  enqueueNow(selected, scheduleAt(customTime));
                }}
                className="pressable px-3.5 py-2 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
              >
                Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Already Downloaded Dialog */}
      {duplicate && (
        <div
          onClick={() => setDuplicate(null)}
          className="fixed inset-0 z-60 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl text-center"
          >
            <h3 className="text-base font-bold">
              {duplicate.task.status === "COMPLETED" ? "Already downloaded" : "Already downloading"}
            </h3>
            <p className="text-xs text-[var(--on-surface-variant)] mt-1">
              {duplicate.task.status === "COMPLETED"
                ? "Do you want to download it again?"
                : "It's in your downloads now. Download another copy?"}
            </p>
            <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--surface-highest)] mt-4 text-left">
              <Thumbnail src={duplicate.task.thumbnail} className="w-20 aspect-video rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold line-clamp-2">{duplicate.task.title}</p>
                <p className="text-[11px] text-[var(--on-surface-variant)] mt-0.5">
                  {[duplicate.task.quality, formatBytes(duplicate.task.totalBytes)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <PillButton
                label="View"
                onClick={() => {
                  setDuplicate(null);
                  closeSheet();
                  selectRootTab("library");
                }}
                secondary
                className="flex-1"
              />
              <PillButton
                label="Download again"
                onClick={() => {
                  const opt = duplicate.option;
                  setDuplicate(null);
                  enqueueNow(opt, 0);
                }}
                className="flex-[1.6]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const OptionRow: React.FC<{
  option: DownloadOption;
  detailed: boolean;
  selected: boolean;
  onSelect: () => void;
}> = ({ option, detailed, selected, onSelect }) => {
  const isAudio = option.kind === "AUDIO";
  const size = optionTotalSize(option);
  return (
    <button
      onClick={onSelect}
      className={`pressable w-full flex items-center gap-3 px-5 py-2.5 text-left transition-colors ${
        selected ? "bg-[var(--primary)]/10" : "hover:bg-[var(--surface-high)]/60"
      }`}
    >
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
          isAudio
            ? "bg-[var(--secondary)]/15 text-[var(--secondary)]"
            : "bg-[var(--primary)]/15 text-[var(--primary)]"
        }`}
      >
        {isAudio ? <Music className="w-4 h-4" /> : <PlayCircle className="w-4 h-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={`text-sm truncate ${selected ? "font-semibold" : "font-medium"}`}>
            {option.title}
          </span>
          {option.label === "HD" && <Badge text="HD" accent />}
        </div>
        {detailed && (
          <p className="text-[11px] text-[var(--on-surface-variant)] truncate">
            {formatHint(option)}
          </p>
        )}
      </div>
      {size > 0 && (
        <span className="text-xs text-[var(--on-surface-variant)] tabular-nums shrink-0">
          {option.extractAudio ? "~" : ""}
          {formatBytes(size)}
        </span>
      )}
      <div
        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
          selected
            ? "bg-[var(--primary)] border-transparent text-[var(--on-primary)]"
            : "border-[var(--outline)]"
        }`}
      >
        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
      </div>
    </button>
  );
};
