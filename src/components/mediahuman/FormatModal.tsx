import React from "react";
import { Check, Film, Music, SlidersHorizontal, X } from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";
import {
  AUDIO_BITRATE_OPTIONS,
  AUDIO_FORMAT_OPTIONS,
  VIDEO_FORMAT_OPTIONS,
  VIDEO_QUALITY_OPTIONS,
} from "../../utils/mediahuman";

export const FormatModal: React.FC = () => {
  const { settings, updateSettings, setGlobalAudioOnly, setModal } = useDownloader();
  const isAudio = settings.audioOnlyMode;

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[460px] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-[var(--mh-text)]">Output Format</h3>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video / Audio Mode Tabs */}
        <div className="px-4 pt-3 pb-2">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-[var(--surface)] border border-[var(--mh-row-border)]">
            <button
              type="button"
              onClick={() => setGlobalAudioOnly(false)}
              className={`h-[30px] rounded-md text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                !isAudio
                  ? "bg-[var(--mh-accent)] text-white shadow-xs"
                  : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              Video
            </button>
            <button
              type="button"
              onClick={() => setGlobalAudioOnly(true)}
              className={`h-[30px] rounded-md text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                isAudio
                  ? "bg-[var(--mh-accent)] text-white shadow-xs"
                  : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)]"
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              Audio only
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-4 py-2 space-y-4 max-h-[65vh] overflow-y-auto">
          {!isAudio ? (
            <>
              <div>
                <p className="text-[11.5px] font-semibold text-[var(--mh-text-muted)] uppercase tracking-wide mb-1.5">
                  Video format
                </p>
                <div className="space-y-1">
                  {VIDEO_FORMAT_OPTIONS.map((f) => {
                    const active = settings.videoOutputFormat === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateSettings({ videoOutputFormat: f.id })}
                        className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--mh-accent-soft)] border-[var(--mh-accent)] text-[var(--mh-text)]"
                            : "bg-[var(--mh-input-bg)] border-[var(--mh-row-border)] hover:border-[var(--mh-pill-border)] text-[var(--mh-text)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold">{f.label}</p>
                          <p className="text-[11px] text-[var(--mh-text-muted)] truncate">{f.hint}</p>
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--mh-accent)] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11.5px] font-semibold text-[var(--mh-text-muted)] uppercase tracking-wide mb-1.5">
                  Preferred video quality
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {VIDEO_QUALITY_OPTIONS.map((q) => {
                    const active = settings.videoQuality === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        title={q.label}
                        onClick={() => updateSettings({ videoQuality: q.id })}
                        className={`h-[28px] px-2.5 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--mh-accent)] text-white"
                            : "bg-[var(--surface)] text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--surface-high)]"
                        }`}
                      >
                        {q.id === "BEST"
                          ? "Best (Max)"
                          : q.height >= 1440
                          ? `${q.short} (${q.id}p)`
                          : `${q.id}p`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-[11.5px] font-semibold text-[var(--mh-text-muted)] uppercase tracking-wide mb-1.5">
                  Audio format
                </p>
                <div className="space-y-1">
                  {AUDIO_FORMAT_OPTIONS.map((f) => {
                    const active = settings.audioOutputFormat === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateSettings({ audioOutputFormat: f.id })}
                        className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--mh-accent-soft)] border-[var(--mh-accent)] text-[var(--mh-text)]"
                            : "bg-[var(--mh-input-bg)] border-[var(--mh-row-border)] hover:border-[var(--mh-pill-border)] text-[var(--mh-text)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold">{f.label}</p>
                          <p className="text-[11px] text-[var(--mh-text-muted)] truncate">{f.hint}</p>
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--mh-accent)] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(settings.audioOutputFormat === "MP3" || settings.audioOutputFormat === "OPUS") && (
                <div>
                  <p className="text-[11.5px] font-semibold text-[var(--mh-text-muted)] uppercase tracking-wide mb-1.5">
                    Bitrate
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {AUDIO_BITRATE_OPTIONS.map((kbps) => {
                      const active = settings.audioBitrate === kbps;
                      return (
                        <button
                          key={kbps}
                          type="button"
                          onClick={() => updateSettings({ audioBitrate: kbps })}
                          className={`h-[28px] px-3 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? "bg-[var(--mh-accent)] text-white"
                              : "bg-[var(--surface)] text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--surface-high)]"
                          }`}
                        >
                          {kbps} kbps
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <button
            type="button"
            onClick={() =>
              setModal({ type: "preferences", tab: isAudio ? "audio" : "video" })
            }
            className="text-[12px] font-medium text-[var(--mh-accent)] hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            More output settings…
          </button>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
