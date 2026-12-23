import React, { useCallback, useEffect, useRef, useState } from "react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import {
  ArrowRight,
  ClipboardPaste,
  Download,
  FolderDown,
  Globe,
  History,
  ListVideo,
  Search,
  Settings,
  X,
} from "lucide-react";
import {
  api,
  extractFirstUrl,
  isSupportedDownloadHost,
  isYouTubePlaylistUrl,
  looksLikeUrl,
  normalizeUrl,
  urlHost,
} from "../api";
import { useApp } from "../state/AppContext";

export const HomeScreen: React.FC = () => {
  const { navigate, downloadUrl, openSheet, openBulkSheet, downloads } = useApp();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeDownloads = downloads.filter(
    (d) => d.status === "RUNNING" || d.status === "QUEUED" || d.status === "MERGING",
  ).length;

  const checkClipboard = useCallback(async () => {
    try {
      const text = await readText();
      if (!text) return;
      const found = extractFirstUrl(text);
      if (found && isSupportedDownloadHost(found)) {
        setClipUrl(found);
      } else {
        setClipUrl(null);
      }
    } catch {
      // Clipboard unavailable
    }
  }, []);

  useEffect(() => {
    checkClipboard();
    api.listSearchHistory().then(setRecent).catch(() => {});
    const onFocus = () => checkClipboard();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [checkClipboard]);

  // Ctrl+L focuses the search input directly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Live YouTube autocomplete suggestions
  useEffect(() => {
    if (!focused) return;
    const trimmed = query.trim();
    if (!trimmed || looksLikeUrl(trimmed)) {
      setSuggestions([]);
      return;
    }
    const t = window.setTimeout(() => {
      api.getSuggestions(trimmed).then(setSuggestions).catch(() => {});
    }, 160);
    return () => window.clearTimeout(t);
  }, [query, focused]);

  const submit = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setFocused(false);
    inputRef.current?.blur();
    if (looksLikeUrl(clean)) {
      downloadUrl(normalizeUrl(clean));
    } else {
      api.addSearchHistory(clean).then(() => api.listSearchHistory().then(setRecent)).catch(() => {});
      navigate({ name: "searchResults", query: clean });
    }
  };

  const handlePasteClick = async () => {
    try {
      const text = (await readText())?.trim();
      if (!text) return;
      setQuery(text);
      if (looksLikeUrl(text)) {
        submit(text);
      } else {
        inputRef.current?.focus();
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  const trimmed = query.trim();
  const isUrl = looksLikeUrl(trimmed);
  const isPlaylist = isUrl && isYouTubePlaylistUrl(trimmed);
  const clipIsPlaylist = clipUrl ? isYouTubePlaylistUrl(clipUrl) : false;
  const dropdownItems = trimmed ? (isUrl ? [] : suggestions.slice(0, 6)) : recent.slice(0, 5);
  const showDropdown = focused && (isUrl || dropdownItems.length > 0);

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[var(--bg)]">
      {/* Subtle radial ambient glow */}
      <div
        className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[360px] opacity-20 blur-3xl"
        style={{ background: "radial-gradient(circle, var(--primary), transparent 70%)" }}
      />

      {/* Minimal Top-Right Icon Buttons: Library & Settings only */}
      <header className="relative z-20 flex items-center justify-end gap-2 px-5 py-4 shrink-0">
        <button
          onClick={() => navigate({ name: "library" })}
          title="Library & Downloads"
          className="pressable relative w-10 h-10 rounded-full bg-[var(--surface-low)] hover:bg-[var(--surface-high)] border border-[var(--outline-variant)]/60 flex items-center justify-center text-[var(--on-bg)] transition-colors"
        >
          <FolderDown className="w-5 h-5" />
          {activeDownloads > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-[10px] font-extrabold flex items-center justify-center shadow">
              {activeDownloads}
            </span>
          )}
        </button>

        <button
          onClick={() => navigate({ name: "settings" })}
          title="Settings"
          className="pressable w-10 h-10 rounded-full bg-[var(--surface-low)] hover:bg-[var(--surface-high)] border border-[var(--outline-variant)]/60 flex items-center justify-center text-[var(--on-bg)] transition-colors"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      {/* Centered Clean Search Area */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 pb-20">
        <div className="w-full max-w-[600px] flex flex-col items-center">
          {/* Compact Brand Mark */}
          <div className="flex items-center gap-3 mb-7">
            <div className="w-12 h-12 rounded-2xl brand-bg shadow-md flex items-center justify-center shrink-0">
              <Download className="w-6 h-6 text-[var(--on-primary)] stroke-[2.5]" />
            </div>
            <h1 className="text-[36px] font-extrabold tracking-tight brand-text leading-none">
              QuickTube
            </h1>
          </div>

          {/* Search / Paste Link Input Box */}
          <div ref={containerRef} className="relative w-full">
            <div
              className={`flex items-center h-14 rounded-full bg-[var(--surface-low)] border transition-all pl-5 pr-1.5 gap-2 shadow-lg ${
                focused
                  ? "border-[var(--primary)] ring-2 ring-[var(--primary)]/20"
                  : "border-[var(--outline-variant)] hover:border-[var(--outline)]"
              }`}
            >
              <Search className="w-5 h-5 text-[var(--on-surface-variant)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                autoFocus
                value={query}
                onFocus={() => setFocused(true)}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submit(query);
                  if (e.key === "Escape") {
                    setFocused(false);
                    inputRef.current?.blur();
                  }
                }}
                placeholder="Search YouTube or paste any video link…"
                className="flex-1 bg-transparent text-[15px] outline-none text-[var(--on-bg)] placeholder:text-[var(--on-surface-variant)]"
              />

              {query ? (
                <button
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  title="Clear"
                  className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)]"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={handlePasteClick}
                  title="Paste from clipboard"
                  className="pressable w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                >
                  <ClipboardPaste className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={() => submit(query)}
                disabled={!trimmed}
                title={isPlaylist ? "Load playlist" : isUrl ? "Download" : "Search"}
                className="pressable w-11 h-11 rounded-full brand-bg text-[var(--on-primary)] flex items-center justify-center shrink-0 disabled:opacity-40"
              >
                {isPlaylist ? (
                  <ListVideo className="w-5 h-5" />
                ) : isUrl ? (
                  <Download className="w-5 h-5" />
                ) : (
                  <ArrowRight className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Clean Autocomplete / Recent Dropdown */}
            {showDropdown && (
              <div className="absolute left-0 right-0 top-[62px] z-30 rounded-2xl bg-[var(--surface-low)] border border-[var(--outline-variant)] shadow-2xl py-1.5 overflow-hidden">
                {isUrl ? (
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => submit(trimmed)}
                    className="pressable w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--surface-high)] text-left"
                  >
                    {isPlaylist ? (
                      <ListVideo className="w-4 h-4 text-[var(--primary)] shrink-0" />
                    ) : (
                      <Globe className="w-4 h-4 text-[var(--primary)] shrink-0" />
                    )}
                    <span className="text-sm font-semibold truncate flex-1">
                      {isPlaylist
                        ? `Select & download playlist (${normalizeUrl(trimmed)})`
                        : `Download ${normalizeUrl(trimmed)}`}
                    </span>
                  </button>
                ) : (
                  dropdownItems.map((item) => (
                    <div
                      key={item}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => submit(item)}
                      className="pressable flex items-center gap-3 px-4 py-2 hover:bg-[var(--surface-high)] cursor-pointer"
                    >
                      {trimmed ? (
                        <Search className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
                      ) : (
                        <History className="w-4 h-4 text-[var(--on-surface-variant)] shrink-0" />
                      )}
                      <span className="flex-1 text-sm truncate">{item}</span>
                      {!trimmed && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            api
                              .removeSearchHistory(item)
                              .then(() => api.listSearchHistory().then(setRecent));
                          }}
                          className="p-1 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Auto-detected Clipboard Link Pill */}
          {clipUrl && (
            <div
              onClick={() =>
                clipIsPlaylist ? openBulkSheet({ playlistUrl: clipUrl }) : openSheet(clipUrl)
              }
              className="pressable mt-5 w-full rounded-2xl bg-[var(--primary-container)] border border-[var(--primary)]/25 px-4 py-2.5 flex items-center gap-3 cursor-pointer"
            >
              {clipIsPlaylist ? (
                <ListVideo className="w-4 h-4 text-[var(--primary)] shrink-0" />
              ) : (
                <Download className="w-4 h-4 text-[var(--primary)] shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--on-bg)]">
                  {clipIsPlaylist
                    ? "Download copied YouTube playlist (select videos)"
                    : `Download copied ${urlHost(clipUrl) || "link"}`}
                </p>
                <p className="text-xs text-[var(--on-surface-variant)] truncate">{clipUrl}</p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setClipUrl(null);
                }}
                className="p-1 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
