import React from "react";
import {
  ArrowDown,
  Binoculars,
  Film,
  Music,
  Pause,
  Play,
  Plus,
  Search,
} from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";
import { getToolbarFormatSummary } from "../../utils/mediahuman";

export const TopToolbar: React.FC = () => {
  const {
    settings,
    pasteFromClipboard,
    setGlobalAudioOnly,
    startAll,
    pauseAll,
    activeCount,
    counts,
    trackedSources,
    totalTrackedNew,
    setModal,
  } = useDownloader();

  const fmt = getToolbarFormatSummary(settings);
  const hasStartable = counts.WAITING > 0 || counts.FAILED > 0;
  const isDownloading = activeCount > 0;

  return (
    <header className="mh-toolbar shrink-0 h-[64px] px-4 flex items-center justify-between gap-3 select-none relative z-30">
      {/* LEFT (MediaHuman v4.0 circular outlined icons + labels below) */}
      <div className="flex items-center gap-4 shrink-0">
        {/* Paste link */}
        <button
          type="button"
          onClick={(e) => pasteFromClipboard(e.altKey)}
          onContextMenu={(e) => {
            e.preventDefault();
            setModal({ type: "multipleLinks" });
          }}
          title="Paste link from clipboard (Ctrl+V). Right-click to add multiple links."
          className="group flex flex-col items-center justify-center gap-1 cursor-pointer focus:outline-none"
        >
          <span className="w-[31px] h-[31px] rounded-full border-[1.75px] border-[var(--mh-text-muted)]/65 group-hover:border-[var(--mh-text)] group-hover:bg-[var(--mh-row-hover)] text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] flex items-center justify-center transition-colors group-active:scale-95">
            <Plus className="w-[17px] h-[17px] stroke-[2.2]" />
          </span>
          <span className="text-[11px] font-medium leading-none text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] transition-colors">
            Paste link
          </span>
        </button>

        {/* Tracking */}
        <button
          type="button"
          onClick={() => setModal({ type: "tracking" })}
          title={
            totalTrackedNew > 0
              ? `Tracking (${totalTrackedNew} new videos found)`
              : `Tracking (${trackedSources.length} channels/playlists)`
          }
          className="group relative flex flex-col items-center justify-center gap-1 cursor-pointer focus:outline-none"
        >
          <span
            className={`relative w-[31px] h-[31px] rounded-full border-[1.75px] flex items-center justify-center transition-colors group-active:scale-95 ${
              totalTrackedNew > 0
                ? "border-[var(--mh-danger)] text-[var(--mh-danger)]"
                : trackedSources.length > 0
                ? "border-[var(--mh-accent)] text-[var(--mh-accent)]"
                : "border-[var(--mh-text-muted)]/65 group-hover:border-[var(--mh-text)] group-hover:bg-[var(--mh-row-hover)] text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)]"
            }`}
          >
            <Binoculars className="w-[16px] h-[16px] stroke-[1.9]" />
            {totalTrackedNew > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--mh-danger)] text-white text-[9.5px] font-bold flex items-center justify-center shadow">
                {totalTrackedNew}
              </span>
            )}
          </span>
          <span className="text-[11px] font-medium leading-none text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] transition-colors">
            Tracking
          </span>
        </button>

        {/* Search */}
        <button
          type="button"
          onClick={() => setModal({ type: "search" })}
          title="Search YouTube (Ctrl+L)"
          className="group flex flex-col items-center justify-center gap-1 cursor-pointer focus:outline-none"
        >
          <span className="w-[31px] h-[31px] rounded-full border-[1.75px] border-[var(--mh-text-muted)]/65 group-hover:border-[var(--mh-text)] group-hover:bg-[var(--mh-row-hover)] text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] flex items-center justify-center transition-colors group-active:scale-95">
            <Search className="w-[15px] h-[15px] stroke-[2.1]" />
          </span>
          <span className="text-[11px] font-medium leading-none text-[var(--mh-text-muted)] group-hover:text-[var(--mh-text)] transition-colors">
            Search
          </span>
        </button>
      </div>

      {/* CENTER: Clean Flat Output Format Trigger */}
      <button
        type="button"
        onClick={() => setModal({ type: "format" })}
        title="Click to change output format & quality"
        className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg hover:bg-[var(--surface-high)]/60 transition-colors cursor-pointer min-w-0 max-w-[380px]"
      >
        <span
          className={`w-[30px] h-[22px] rounded-[6px] flex items-center justify-center shrink-0 text-white shadow-sm ${
            settings.audioOnlyMode ? "bg-[#FF6B00]" : "bg-[#E62117]"
          }`}
        >
          {settings.audioOnlyMode ? (
            <Music className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
          )}
        </span>
        <span className="text-[13px] font-normal text-[var(--mh-text)] truncate">
          <span className="text-[var(--mh-text-muted)]">Output format: </span>
          <span className="font-medium text-[var(--mh-text)]">{fmt.primary}</span>
          {fmt.secondary && settings.audioOnlyMode && (
            <span className="text-[var(--mh-text-muted)] ml-1">{fmt.secondary}</span>
          )}
        </span>
      </button>

      {/* RIGHT (MediaHuman v4.0 Sliding Mode Switch + Circular Down-Arrow) */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Sliding Video / Audio Toggle Switch */}
        <button
          type="button"
          role="switch"
          aria-checked={!settings.audioOnlyMode}
          onClick={() => setGlobalAudioOnly(!settings.audioOnlyMode)}
          title={
            settings.audioOnlyMode
              ? "Audio only mode — click to switch to Video"
              : "Video mode — click to switch to Audio only"
          }
          className="relative w-[50px] h-[25px] rounded-full bg-[var(--surface-lowest)] border border-[var(--mh-pill-border)]/80 p-[2px] flex items-center transition-colors cursor-pointer hover:border-[var(--mh-text-muted)]"
        >
          <span
            className={`w-[21px] h-[19px] rounded-full flex items-center justify-center shadow-sm transition-transform duration-200 ${
              settings.audioOnlyMode
                ? "translate-x-0 bg-[#FF6B00] text-white"
                : "translate-x-[23px] bg-[var(--surface-highest)] text-[var(--mh-text)]"
            }`}
          >
            {settings.audioOnlyMode ? (
              <Music className="w-3 h-3" />
            ) : (
              <Film className="w-3 h-3" />
            )}
          </span>
        </button>

        {/* Pause all (shown only while downloading) */}
        {isDownloading && (
          <button
            type="button"
            onClick={pauseAll}
            title="Pause all active downloads"
            className="w-[32px] h-[32px] rounded-full border-[1.75px] border-[var(--mh-warning)]/80 text-[var(--mh-warning)] hover:bg-[var(--mh-warning)]/15 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
          >
            <Pause className="w-[15px] h-[15px] stroke-[2.2]" />
          </button>
        )}

        {/* Circular Download All Icon Button (↓) */}
        <button
          type="button"
          onClick={startAll}
          disabled={!hasStartable}
          title={hasStartable ? "Start all waiting downloads" : "Start all (no waiting items)"}
          className={`w-[32px] h-[32px] rounded-full border-[1.75px] flex items-center justify-center transition-all ${
            hasStartable
              ? "border-[var(--mh-accent)] text-[var(--mh-accent)] hover:bg-[var(--mh-accent)] hover:text-white cursor-pointer active:scale-95"
              : "border-[var(--mh-text-muted)]/55 text-[var(--mh-text-muted)]/60 cursor-not-allowed"
          }`}
        >
          <ArrowDown className="w-[17px] h-[17px] stroke-[2.2]" />
        </button>
      </div>
    </header>
  );
};
