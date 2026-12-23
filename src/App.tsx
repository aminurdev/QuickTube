import React from "react";
import { Download } from "lucide-react";
import { BulkSheetHost } from "./components/BulkSheet";
import { DownloadSheetHost } from "./components/DownloadSheet";
import { MiniPlayer, StandalonePlayerScreen } from "./components/PlayerView";
import { BulkJobScreen, BulkScreen } from "./screens/BulkScreens";
import {
  LocalPlaylistDetailScreen,
  LocalPlaylistsScreen,
  SubscriptionsScreen,
  WatchHistoryScreen,
} from "./screens/CollectionScreens";
import { HomeScreen } from "./screens/HomeScreen";
import { LibraryScreen } from "./screens/LibraryScreen";
import { ListPageScreen } from "./screens/ListPageScreen";
import { SearchResultsScreen, SearchScreen } from "./screens/SearchScreens";
import { SettingsScreen } from "./screens/SettingsScreen";
import { VideoPage } from "./screens/VideoPage";
import { AppProvider, useApp } from "./state/AppContext";

const Shell: React.FC = () => {
  const { route, batchProgress, toast, fullscreen } = useApp();

  const renderScreen = () => {
    switch (route.name) {
      case "home":
        return <HomeScreen />;
      case "library":
        return <LibraryScreen />;
      case "settings":
        return <SettingsScreen />;
      case "search":
        return <SearchScreen initial={route.initial} />;
      case "searchResults":
        return <SearchResultsScreen query={route.query} />;
      case "video":
        return (
          <VideoPage
            url={route.url}
            previewTitle={route.title}
            previewThumbnail={route.thumbnail}
          />
        );
      case "channel":
        return <ListPageScreen url={route.url} isChannel={true} />;
      case "playlist":
        return <ListPageScreen url={route.url} isChannel={false} />;
      case "player":
        return <StandalonePlayerScreen />;
      case "bulk":
        return <BulkScreen initialText={route.initialText} initialName={route.initialName} />;
      case "bulkJob":
        return <BulkJobScreen id={route.id} />;
      case "subscriptions":
        return <SubscriptionsScreen />;
      case "watchHistory":
        return <WatchHistoryScreen />;
      case "localPlaylists":
        return <LocalPlaylistsScreen music={route.music} />;
      case "localPlaylist":
        return <LocalPlaylistDetailScreen id={route.id} />;
      default:
        return <HomeScreen />;
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--on-bg)] relative">
      <main className="flex-1 min-h-0 overflow-hidden">{renderScreen()}</main>

      {/* Global Batch Download Progress Bar */}
      {batchProgress.running && !fullscreen && (
        <div className="shrink-0 bg-[var(--surface-high)] border-t border-[var(--outline-variant)]/50 px-4 py-2.5">
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span className="flex items-center gap-2">
              <Download className="w-3.5 h-3.5 text-[var(--primary)] animate-bounce" />
              Adding batch to downloads… {batchProgress.added + batchProgress.failed} of{" "}
              {batchProgress.total}
            </span>
            {batchProgress.failed > 0 && (
              <span className="text-[var(--error)]">{batchProgress.failed} unavailable</span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--surface-highest)] overflow-hidden">
            <div
              className="h-full brand-bg transition-all"
              style={{
                width: `${
                  batchProgress.total > 0
                    ? ((batchProgress.added + batchProgress.failed) / batchProgress.total) * 100
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Persistent Mini Player */}
      {!fullscreen && <MiniPlayer />}

      {/* Toast / Snackbar */}
      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-2xl bg-[var(--surface-highest)] text-[var(--on-bg)] border border-[var(--outline)]/50 shadow-2xl text-sm font-medium max-w-[90vw] sm:max-w-lg text-center pointer-events-none">
          {toast.text}
        </div>
      )}

      {/* App-wide Bottom Sheet Modals */}
      <DownloadSheetHost />
      <BulkSheetHost />
    </div>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <Shell />
  </AppProvider>
);

export default App;
