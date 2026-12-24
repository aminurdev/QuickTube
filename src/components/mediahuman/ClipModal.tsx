import React, { useState } from "react";
import { Scissors, X } from "lucide-react";
import { formatDurationMs, parseClipTime } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";

export const ClipModal: React.FC<{ uid: string }> = ({ uid }) => {
  const { items, setItemClip, setModal, showToast } = useDownloader();
  const item = items.find((i) => i.uid === uid);

  const durationMs = Math.max(1000, (item?.durationSec ?? 0) * 1000);
  const initialStart = item && item.clipEndMs > item.clipStartMs ? item.clipStartMs : 0;
  const initialEnd =
    item && item.clipEndMs > item.clipStartMs ? Math.min(item.clipEndMs, durationMs) : durationMs;

  const [startMs, setStartMs] = useState(initialStart);
  const [endMs, setEndMs] = useState(initialEnd);
  const [startText, setStartText] = useState(formatDurationMs(initialStart));
  const [endText, setEndText] = useState(formatDurationMs(initialEnd));

  if (!item) return null;

  const save = () => {
    if (startMs <= 0 && endMs >= durationMs - 500) {
      setItemClip(uid, 0, 0);
      showToast("Clip reset to full video");
    } else {
      setItemClip(uid, startMs, endMs);
      showToast(`Clip set: ${formatDurationMs(startMs)} – ${formatDurationMs(endMs)}`, "success");
    }
    setModal(null);
  };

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
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-[var(--mh-accent)] shrink-0" />
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)] truncate">
              Cut / trim clip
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

        <div className="p-4 space-y-4">
          <p className="text-[12.5px] font-semibold text-[var(--mh-text)] line-clamp-1">
            {item.title}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)]">Start</label>
              <input
                type="text"
                value={startText}
                onChange={(e) => {
                  setStartText(e.target.value);
                  const ms = parseClipTime(e.target.value);
                  if (ms !== null && ms >= 0 && ms < endMs - 1000) setStartMs(ms);
                }}
                className="w-full mt-1 h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] font-mono outline-none"
              />
              <input
                type="range"
                min={0}
                max={Math.max(0, endMs - 1000)}
                value={startMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setStartMs(v);
                  setStartText(formatDurationMs(v));
                }}
                className="w-full mt-1.5"
              />
            </div>

            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)]">End</label>
              <input
                type="text"
                value={endText}
                onChange={(e) => {
                  setEndText(e.target.value);
                  const ms = parseClipTime(e.target.value);
                  if (ms !== null && ms > startMs + 1000 && ms <= durationMs) setEndMs(ms);
                }}
                className="w-full mt-1 h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] font-mono outline-none"
              />
              <input
                type="range"
                min={Math.min(durationMs, startMs + 1000)}
                max={durationMs}
                value={endMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setEndMs(v);
                  setEndText(formatDurationMs(v));
                }}
                className="w-full mt-1.5"
              />
            </div>
          </div>

          <p className="text-[12px] text-[var(--mh-text-muted)] text-center tabular-nums">
            Selected clip length:{" "}
            <strong className="text-[var(--mh-text)]">
              {formatDurationMs(Math.max(0, endMs - startMs))}
            </strong>{" "}
            of {formatDurationMs(durationMs)}
          </p>
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setItemClip(uid, 0, 0);
              setModal(null);
            }}
            className="text-[12px] font-medium text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] cursor-pointer"
          >
            Reset to full
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal(null)}
              className="mh-pill-btn h-[28px] px-3 rounded-md text-[12px] font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              className="h-[28px] px-4 rounded-md bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12px] font-semibold cursor-pointer"
            >
              Apply clip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
