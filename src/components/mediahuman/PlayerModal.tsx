import React, { useEffect, useState } from "react";
import { ExternalLink, FolderOpen, Music, X } from "lucide-react";
import { api } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import { isTauriRuntime } from "../../utils/mediahuman";

interface PlayerModalProps {
  title: string;
  filePath: string;
  isVideo: boolean;
  artwork: string | null;
}

export const PlayerModal: React.FC<PlayerModalProps> = ({
  title,
  filePath,
  isVideo,
  artwork,
}) => {
  const { locateFile, openSystemFile, setModal } = useDownloader();
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    let active = true;
    if (isTauriRuntime()) {
      api
        .localFileStreamUrl(filePath)
        .then((u) => {
          if (active) setSrc(u);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [filePath]);

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[720px] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="px-4 py-2.5 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-semibold text-[var(--mh-text)] truncate">{title}</h3>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => locateFile(filePath)}
              title="Locate in folder"
              className="mh-pill-btn h-[26px] px-2 rounded-md text-[11.5px] flex items-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Locate
            </button>
            <button
              type="button"
              onClick={() => openSystemFile(filePath)}
              title="Open with system player"
              className="mh-pill-btn h-[26px] px-2 rounded-md text-[11.5px] flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              System
            </button>
            <button
              type="button"
              onClick={() => setModal(null)}
              className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-black flex items-center justify-center min-h-[260px] max-h-[65vh]">
          {isVideo ? (
            src ? (
              <video
                src={src}
                controls
                autoPlay
                className="w-full max-h-[65vh] outline-none"
              />
            ) : (
              <div className="py-16 text-white/60 text-[12.5px]">Loading video…</div>
            )
          ) : (
            <div className="w-full p-8 flex flex-col items-center gap-4 bg-gradient-to-b from-[#1a2232] to-[#11151d]">
              <div className="w-36 h-36 rounded-xl overflow-hidden shadow-xl border border-white/10 bg-white/5 flex items-center justify-center">
                {artwork ? (
                  <img src={artwork} alt="" className="w-full h-full object-cover" />
                ) : (
                  <Music className="w-12 h-12 text-white/50" />
                )}
              </div>
              <p className="text-white text-[14px] font-semibold text-center max-w-md truncate">
                {title}
              </p>
              {src && <audio src={src} controls autoPlay className="w-full max-w-md" />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
