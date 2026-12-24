import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Binoculars,
  ChevronDown,
  ClipboardPaste,
  Film,
  Link2,
  Music,
  Pause,
  Play,
  Plus,
  Search,
} from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";
import { getToolbarFormatSummary } from "../../utils/mediahuman";
import { extractUrls, looksLikeUrl } from "../../api";

export const TopToolbar: React.FC = () => {
  const {
    settings,
    pasteFromClipboard,
    addUrls,
    setGlobalAudioOnly,
    startAll,
    pauseAll,
    activeCount,
    counts,
    trackedSources,
    totalTrackedNew,
    setModal,
  } = useDownloader();

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const quickRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!quickAddOpen) return;
    window.setTimeout(() => inputRef.current?.focus(), 30);
    const onDown = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [quickAddOpen]);

  const fmt = getToolbarFormatSummary(settings);
  const hasStartable = counts.WAITING > 0 || counts.FAILED > 0;
  const isDownloading = activeCount > 0;

  const submitQuickUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = quickUrl.trim();
    if (!raw) return;
    const found = extractUrls(raw);
    const list = found.length ? found : looksLikeUrl(raw) ? [raw] : [];
    setQuickUrl("");
    setQuickAddOpen(false);
    if (list.length) {
      await addUrls(list);
    } else {
      setModal({ type: "search", initialQuery: raw });
    }
  };

  return (
    <header className="mh-toolbar shrink-0 h-[56px] px-3 flex items-center justify-between gap-2 select-none relative z-30">
      {/* LEFT: Paste Link + Quick Input + Tracking */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="relative flex items-center" ref={quickRef}>
          <button
            type="button"
            onClick={(e) => pasteFromClipboard(e.altKey)}
            title="Paste link from clipboard (Ctrl+V). Hold Alt to expand playlist immediately."
            className="mh-pill-btn h-[36px] pl-3 pr-2.5 rounded-l-lg flex items-center gap-2 text-[13px] font-semibold text-[var(--mh-text)]"
          >
            <span className="w-5 h-5 rounded-md bg-[var(--mh-accent)] text-white flex items-center justify-center shrink-0">
              <ClipboardPaste className="w-3.5 h-3.5 stroke-[2.3]" />
            </span>
            <span>Paste link</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickAddOpen((v) => !v)}
            title="Enter URL manually or add multiple links"
            className="mh-pill-btn h-[36px] px-1.5 rounded-r-lg border-l-0 flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {quickAddOpen && (
            <div className="mh-menu mh-pop-in absolute left-0 top-[42px] w-[360px] rounded-xl p-2.5 z-50">
              <form onSubmit={submitQuickUrl} className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus-within:border-[var(--mh-accent)]">
                  <Link2 className="w-3.5 h-3.5 text-[var(--mh-text-muted)] shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text/plain");
                      const urls = extractUrls(text);
                      if (urls.length > 0) {
                        e.preventDefault();
                        setQuickUrl("");
                        setQuickAddOpen(false);
                        addUrls(urls);
                      }
                    }}
                    placeholder="Paste URL or search YouTube…"
                    className="flex-1 bg-transparent text-[12.5px] outline-none text-[var(--mh-text)] placeholder:text-[var(--mh-text-subtle)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!quickUrl.trim()}
                  className="h-8 px-3 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Add
                </button>
              </form>
              <div className="mt-2 pt-2 border-t border-[var(--mh-row-border)] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setModal({ type: "multipleLinks" });
                  }}
                  className="text-[12px] font-medium text-[var(--mh-accent)] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add multiple links… (Ctrl+M)
                </button>
                <span className="text-[11px] text-[var(--mh-text-subtle)]">Alt+Click expands playlists</span>
              </div>
            </div>
          )}
        </div>

        {/* YouTube Search button */}
        <button
          type="button"
          onClick={() => setModal({ type: "search" })}
          title="Search YouTube (Ctrl+L)"
          className="mh-pill-btn h-[36px] w-[38px] rounded-lg flex items-center justify-center text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
        >
          <Search className="w-[17px] h-[17px]" />
        </button>

        {/* Tracking button (Binoculars) */}
        <button
          type="button"
          onClick={() => setModal({ type: "tracking" })}
          title={
            totalTrackedNew > 0
              ? `Tracking (${totalTrackedNew} new videos found)`
              : `Tracking (${trackedSources.length} channels/playlists)`
          }
          className={`mh-pill-btn relative h-[36px] w-[38px] rounded-lg flex items-center justify-center ${
            totalTrackedNew > 0
              ? "text-[var(--mh-danger)] border-[var(--mh-danger)]/40"
              : trackedSources.length > 0
              ? "text-[var(--mh-accent)]"
              : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
          }`}
        >
          <Binoculars className="w-[18px] h-[18px]" />
          {totalTrackedNew > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--mh-danger)] text-white text-[10px] font-bold flex items-center justify-center shadow">
              {totalTrackedNew}
            </span>
          )}
        </button>
      </div>

      {/* CENTER: Output Format Selector + Audio/Video Mode Switch (Iconic MediaHuman Center Bar) */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => setModal({ type: "format" })}
          title="Choose output format and default quality"
          className="mh-pill-btn h-[36px] pl-2 pr-3 rounded-lg flex items-center gap-2 min-w-[185px] max-w-[270px]"
        >
          <span
            className={`w-6 h-5 rounded-md flex items-center justify-center shrink-0 text-white shadow-2xs ${
              settings.audioOnlyMode ? "bg-[#FF6B00]" : "bg-[#E62117]"
            }`}
          >
            {settings.audioOnlyMode ? (
              <Music className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3 fill-white ml-0.5" />
            )}
          </span>
          <div className="flex items-baseline gap-1.5 truncate flex-1 text-left">
            <span className="text-[12.5px] font-semibold text-[var(--mh-text)] truncate">
              {fmt.primary}
            </span>
            <span className="text-[11.5px] text-[var(--mh-text-muted)] shrink-0">
              {fmt.secondary}
            </span>
          </div>
          <ChevronDown className="w-3.5 h-3.5 text-[var(--mh-text-muted)] shrink-0" />
        </button>

        {/* Iconic MediaHuman Video / Audio-Only Toggle Switch */}
        <div
          role="group"
          aria-label="Download mode: Video or Audio only"
          title={
            settings.audioOnlyMode
              ? "Audio only mode (click Film icon for Video)"
              : "Video mode (click Note icon for Audio only)"
          }
          className="h-[36px] p-1 rounded-full bg-[var(--surface-high)] border border-[var(--mh-pill-border)] flex items-center gap-0.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => setGlobalAudioOnly(false)}
            title="Download Video"
            className={`h-[26px] w-[32px] rounded-full flex items-center justify-center transition-all cursor-pointer ${
              !settings.audioOnlyMode
                ? "bg-[var(--mh-accent)] text-white shadow-sm"
                : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
            }`}
          >
            <Film className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setGlobalAudioOnly(true)}
            title="Download Audio only"
            className={`h-[26px] w-[32px] rounded-full flex items-center justify-center transition-all cursor-pointer ${
              settings.audioOnlyMode
                ? "bg-[var(--mh-accent)] text-white shadow-sm"
                : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
            }`}
          >
            <Music className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* RIGHT: Start All / Stop All */}
      <div className="flex items-center gap-1.5 shrink-0">
        {isDownloading && (
          <button
            type="button"
            onClick={pauseAll}
            title="Pause all active downloads"
            className="mh-pill-btn h-[36px] px-3 rounded-lg flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--mh-text)]"
          >
            <Pause className="w-3.5 h-3.5 text-[var(--mh-warning)]" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        )}

        <button
          type="button"
          onClick={startAll}
          disabled={!hasStartable}
          title="Start downloading all waiting items in the list"
          className={`h-[36px] pl-2.5 pr-3.5 rounded-lg flex items-center gap-2 text-[13px] font-semibold transition-all shadow-sm ${
            hasStartable
              ? "bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white cursor-pointer active:scale-[0.98]"
              : "bg-[var(--mh-pill-bg)] border border-[var(--mh-pill-border)] text-[var(--mh-text-subtle)] opacity-65 cursor-not-allowed"
          }`}
        >
          <span
            className={`w-5 h-5 rounded-full flex items-center justify-center ${
              hasStartable ? "bg-white/20" : "bg-[var(--surface-high)]"
            }`}
          >
            <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
          <span>Start all</span>
        </button>
      </div>
    </header>
  );
};
