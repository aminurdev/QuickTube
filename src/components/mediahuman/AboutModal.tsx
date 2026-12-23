import React from "react";
import { ArrowDown, Keyboard, SlidersHorizontal, X } from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";

const SHORTCUTS = [
  ["Ctrl + V", "Paste link from clipboard"],
  ["Alt + Paste link", "Paste & expand playlist right away"],
  ["Ctrl + M", "Add multiple links"],
  ["Ctrl + ,", "Open Preferences"],
  ["Ctrl + H", "Open History Browser"],
  ["Ctrl + A", "Select all items in view"],
  ["Delete", "Remove selected items from list"],
  ["Esc", "Close dialog / clear selection"],
];

export const AboutModal: React.FC = () => {
  const { tools, setModal } = useDownloader();

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[440px] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">About QuickTube</h3>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[var(--mh-accent)] text-white flex items-center justify-center shadow-md shrink-0">
              <ArrowDown className="w-6 h-6 stroke-[2.6]" />
            </div>
            <div>
              <h4 className="text-[16px] font-bold text-[var(--mh-text)] leading-tight">
                QuickTube YouTube Downloader
              </h4>
              <p className="text-[12px] text-[var(--mh-text-muted)] mt-0.5">
                Version 2.0.0 · 4K/8K Video, Playlists, Channels &amp; Audio
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[var(--mh-filter-bg)] border border-[var(--mh-row-border)] p-3 text-[12px] space-y-1">
            <div className="flex justify-between">
              <span className="text-[var(--mh-text-muted)]">yt-dlp engine</span>
              <span className="font-mono font-medium text-[var(--mh-text)]">
                {tools?.ytdlpVersion || "Auto-managed"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--mh-text-muted)]">FFmpeg processor</span>
              <span className="font-mono font-medium text-[var(--mh-text)]">
                {tools?.ffmpegVersion || "Bundled / Auto"}
              </span>
            </div>
          </div>

          <div>
            <p className="text-[11.5px] font-semibold text-[var(--mh-text-muted)] uppercase tracking-wide flex items-center gap-1.5 mb-2">
              <Keyboard className="w-3.5 h-3.5" />
              Keyboard shortcuts
            </p>
            <div className="space-y-1">
              {SHORTCUTS.map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between text-[12px]">
                  <span className="text-[var(--mh-text-muted)]">{desc}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--mh-pill-border)] text-[11px] font-mono text-[var(--mh-text)]">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <button
            type="button"
            onClick={() => setModal({ type: "preferences", tab: "engine" })}
            className="text-[12px] font-medium text-[var(--mh-accent)] hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Manage engine updates…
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
