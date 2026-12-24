import React from "react";
import { AboutModal } from "./components/mediahuman/AboutModal";
import { ClipModal } from "./components/mediahuman/ClipModal";
import { FilterBar } from "./components/mediahuman/FilterBar";
import { FormatModal } from "./components/mediahuman/FormatModal";
import { HistoryModal } from "./components/mediahuman/HistoryModal";
import { MultipleLinksModal } from "./components/mediahuman/MultipleLinksModal";
import { PlayerModal } from "./components/mediahuman/PlayerModal";
import { PlaylistPickerModal } from "./components/mediahuman/PlaylistPickerModal";
import { PreferencesModal } from "./components/mediahuman/PreferencesModal";
import { QueueList } from "./components/mediahuman/QueueList";
import { SearchModal } from "./components/mediahuman/SearchModal";
import { StatusBar } from "./components/mediahuman/StatusBar";
import { TagEditorModal } from "./components/mediahuman/TagEditorModal";
import { TopToolbar } from "./components/mediahuman/TopToolbar";
import { TrackingModal } from "./components/mediahuman/TrackingModal";
import { DownloaderProvider, useDownloader } from "./state/DownloaderContext";

const MainWindow: React.FC = () => {
  const { modal, playerMedia, toast, pendingAfterAction, cancelAfterAction } = useDownloader();

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--mh-window-bg)] text-[var(--mh-text)] relative">
      {/* 1. Iconic MediaHuman Top Toolbar */}
      <TopToolbar />

      {/* 2. Optional Filter Panel (All / Waiting / Downloading / Completed / Exists / Failed) */}
      <FilterBar />

      {/* 3. Main Download Queue List (with Drag & Drop + Context Menu) */}
      <QueueList />

      {/* Cancellable After-Download Countdown Banner (Quit / Sleep / Shut down) */}
      {pendingAfterAction && (
        <div className="shrink-0 px-3 py-2 bg-[var(--mh-warning)]/15 border-t border-[var(--mh-warning)]/40 flex items-center justify-between gap-3 text-[12.5px]">
          <span className="font-medium text-[var(--mh-text)]">
            All downloads finished.{" "}
            {pendingAfterAction.action === "QUIT"
              ? "Quitting application"
              : pendingAfterAction.action === "SLEEP"
              ? "Putting computer to sleep"
              : "Shutting down computer"}{" "}
            in <strong>{pendingAfterAction.secondsLeft}s</strong>…
          </span>
          <button
            type="button"
            onClick={cancelAfterAction}
            className="mh-pill-btn h-[26px] px-3 rounded-md text-[12px] font-semibold text-[var(--mh-danger)]"
          >
            Cancel
          </button>
        </div>
      )}

      {/* 4. Authentic MediaHuman Bottom Status Bar */}
      <StatusBar />

      {/* Subtle Desktop Toast */}
      {toast && (
        <div
          className={`mh-pop-in fixed bottom-11 left-1/2 -translate-x-1/2 z-[100] px-3.5 py-1.5 rounded-lg text-[12px] font-medium shadow-lg border pointer-events-none max-w-[90vw] truncate ${
            toast.kind === "error"
              ? "bg-[var(--mh-danger)] text-white border-transparent"
              : toast.kind === "success"
              ? "bg-[var(--mh-success)] text-white border-transparent"
              : "mh-menu text-[var(--mh-text)]"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      {modal?.type === "format" && <FormatModal />}
      {modal?.type === "preferences" && <PreferencesModal initialTab={modal.tab} />}
      {modal?.type === "tracking" && <TrackingModal />}
      {modal?.type === "multipleLinks" && <MultipleLinksModal />}
      {modal?.type === "history" && <HistoryModal />}
      {modal?.type === "tags" && <TagEditorModal uid={modal.uid} />}
      {modal?.type === "clip" && <ClipModal uid={modal.uid} />}
      {modal?.type === "search" && <SearchModal initialQuery={modal.initialQuery} />}
      {modal?.type === "playlistPicker" && (
        <PlaylistPickerModal url={modal.url} isChannel={modal.isChannel} />
      )}
      {modal?.type === "about" && <AboutModal />}

      {/* Non-blocking Floating Movable & Resizable Video/Audio Player */}
      {playerMedia && (
        <PlayerModal
          title={playerMedia.title}
          filePath={playerMedia.filePath}
          isVideo={playerMedia.isVideo}
          artwork={playerMedia.artwork}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <DownloaderProvider>
    <MainWindow />
  </DownloaderProvider>
);

export default App;
