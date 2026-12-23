import React from "react";
import { Download, FolderDown, Home, Settings } from "lucide-react";
import { DownloadSheetHost } from "./components/DownloadSheet";
import { MiniPlayer, StandalonePlayerScreen } from "./components/PlayerView";
import { BulkJobScreen, BulkScreen } from "./screens/BulkScreens";
import {
  LocalPlaylistDetailScreen,
  LocalPlaylistsScreen,
  SitesScreen,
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

const NAV_ITEMS = [
  { id: "home" as const, label: "Download", icon: Home },
  { id: "library" as const, label: "Library", icon: FolderDown },
  { id: "settings" as const, label: "Settings", icon: Settings },
];

const Shell: React.FC = () => {
  const {
    route,
    selectRootTab,
    downloads,
    batchProgress,
    toast,
    fullscreen,
  } = useApp();

  const activeDownloads = downloads.filter(
    (d) => d.status === "RUNNING" || d.status === "QUEUED" || d.status === "MERGING",
  ).length;

  const isRootTab =
    route.name === "home" || route.name === "library" || route.name === "settings";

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
      case "sites":
        return <SitesScreen />;
      default:
        return <HomeScreen />;
    }
  };

  return (
    <div className="flex flex-col sm:flex-row h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--on-bg)]">
      {/* Desktop Left Navigation Rail (hidden in fullscreen) */}
      {!fullscreen && (
        <nav className="hidden sm:flex flex-col w-[76px] xl:w-[220px] shrink-0 bg-[var(--surface-low)] border-r border-[var(--outline-variant)]/50 px-2.5 py-4 transition-all">
          <div className="flex items-center justify-center xl:justify-start gap-2.5 px-2 pb-6">
            <img
              src="/quicktube.png"
              alt="QuickTube"
              className="w-10 h-10 rounded-xl shadow-sm shrink-0"
            />
            <span className="hidden xl:inline text-xl font-extrabold tracking-tight brand-text">
              QuickTube
            </span>
          </div>

          <div className="flex-1 space-y-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const selected = route.name === id;
              return (
                <button
                  key={id}
                  onClick={() => selectRootTab(id)}
                  className={`pressable relative w-full flex flex-col xl:flex-row items-center gap-1 xl:gap-3.5 px-2 xl:px-3.5 py-2.5 rounded-2xl transition-colors ${
                    selected
                      ? "bg-[var(--primary-container)] text-[var(--primary)] font-bold"
                      : "text-[var(--on-surface-variant)] hover:bg-[var(--surface-high)] hover:text-[var(--on-bg)] font-medium"
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {id === "library" && activeDownloads > 0 && (
                      <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[10px] font-extrabold flex items-center justify-center">
                        {activeDownloads}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] xl:text-sm truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Main Content + Batch Banner + Mini Player */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden relative">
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

        {/* Narrow-window Bottom Navigation Bar */}
        {!fullscreen && isRootTab && (
          <nav className="sm:hidden shrink-0 flex items-center justify-around bg-[var(--surface-low)] border-t border-[var(--outline-variant)]/50 py-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const selected = route.name === id;
              return (
                <button
                  key={id}
                  onClick={() => selectRootTab(id)}
                  className={`pressable flex flex-col items-center px-5 py-1 rounded-2xl ${
                    selected ? "text-[var(--primary)]" : "text-[var(--on-surface-variant)]"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] font-semibold mt-0.5">{label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Toast / Snackbar */}
        {toast && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-2xl bg-[var(--surface-highest)] text-[var(--on-bg)] border border-[var(--outline)]/50 shadow-2xl text-sm font-medium max-w-[90vw] sm:max-w-lg text-center pointer-events-none">
            {toast.text}
          </div>
        )}
      </div>

      {/* App-wide Download Format Sheet */}
      <DownloadSheetHost />
    </div>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <Shell />
  </AppProvider>
);

export default App;
