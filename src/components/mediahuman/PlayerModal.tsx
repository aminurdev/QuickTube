import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  FolderOpen,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Square,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api, formatDuration } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import { isTauriRuntime } from "../../utils/mediahuman";

interface PlayerModalProps {
  title: string;
  filePath: string;
  isVideo: boolean;
  artwork: string | null;
}

interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const VOLUME_KEY = "qt_player_volume_v1";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getInitialRect(isVideo: boolean): WindowRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = isVideo ? Math.min(600, vw - 40) : Math.min(440, vw - 40);
  const h = isVideo ? Math.min(390, vh - 96) : Math.min(230, vh - 96);
  // Float neatly near bottom-right so the toolbar and queue stay immediately usable
  const x = Math.max(16, vw - w - 20);
  const y = Math.max(64, vh - h - 46);
  return { x, y, w, h };
}

export const PlayerModal: React.FC<PlayerModalProps> = ({
  title,
  filePath,
  isVideo,
  artwork,
}) => {
  const { locateFile, openSystemFile, closePlayer } = useDownloader();

  const [src, setSrc] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Floating window geometry & modes
  const [rect, setRect] = useState<WindowRect>(() => getInitialRect(isVideo));
  const [minimized, setMinimized] = useState<boolean>(false);
  const [maximized, setMaximized] = useState<boolean>(false);
  const prevRectRef = useRef<WindowRect | null>(null);
  const prevIsVideoRef = useRef<boolean>(isVideo);

  // Playback state
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const seekTrackRef = useRef<HTMLDivElement>(null);

  const [playing, setPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [bufferedEnd, setBufferedEnd] = useState<number>(0);
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = parseFloat(localStorage.getItem(VOLUME_KEY) || "1");
      return Number.isFinite(saved) ? clamp(saved, 0, 1) : 1;
    } catch {
      return 1;
    }
  });
  const [muted, setMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [loop, setLoop] = useState<boolean>(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Scrubber hover & drag state
  const [seeking, setSeeking] = useState<boolean>(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  // Auto-hide controls over video + center feedback flash
  const [chromeVisible, setChromeVisible] = useState<boolean>(true);
  const hideTimerRef = useRef<number | null>(null);
  const [hudFlash, setHudFlash] = useState<{ id: number; text: string } | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const flashHud = useCallback((text: string) => {
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    setHudFlash({ id: Date.now(), text });
    hudTimerRef.current = window.setTimeout(() => setHudFlash(null), 650);
  }, []);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (isVideo && playing && !speedMenuOpen && !seeking) {
      hideTimerRef.current = window.setTimeout(() => setChromeVisible(false), 2400);
    }
  }, [isVideo, playing, speedMenuOpen, seeking]);

  useEffect(() => {
    if (!playing || !isVideo || speedMenuOpen || seeking) {
      setChromeVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    } else {
      revealChrome();
    }
  }, [playing, isVideo, speedMenuOpen, seeking, revealChrome]);

  // Adjust default size cleanly when switching from audio <-> video
  useEffect(() => {
    if (prevIsVideoRef.current !== isVideo) {
      prevIsVideoRef.current = isVideo;
      if (!maximized && !minimized) {
        setRect(getInitialRect(isVideo));
      }
    }
  }, [isVideo, maximized, minimized]);

  // Keep floating window inside viewport when main app window resizes
  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setRect((r) => {
        const maxW = Math.max(320, vw - 16);
        const maxH = Math.max(150, vh - 16);
        const w = Math.min(r.w, maxW);
        const h = Math.min(r.h, maxH);
        const x = clamp(r.x, 8, Math.max(8, vw - w - 8));
        const y = clamp(r.y, 8, Math.max(8, vh - h - 8));
        return { x, y, w, h };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Load local stream URL from Tauri media proxy
  useEffect(() => {
    let active = true;
    setLoading(true);
    setMediaError(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setPlaying(false);

    if (isTauriRuntime()) {
      api
        .localFileStreamUrl(filePath)
        .then((u) => {
          if (active) setSrc(u);
        })
        .catch((e) => {
          if (active) {
            setMediaError(String(e));
            setLoading(false);
          }
        });
    } else {
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [filePath]);

  // Sync volume, mute, playbackRate, loop onto media element
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
    el.playbackRate = playbackRate;
    el.loop = loop;
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      // ignore
    }
  }, [volume, muted, playbackRate, loop, src]);

  // Playback actions
  const togglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      flashHud("Play");
    } else {
      el.pause();
      flashHud("Paused");
    }
  }, [flashHud]);

  const seekTo = useCallback((sec: number) => {
    const el = mediaRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const clamped = clamp(sec, 0, el.duration);
    el.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const skipBy = useCallback(
    (delta: number) => {
      const el = mediaRef.current;
      if (!el) return;
      seekTo(el.currentTime + delta);
      flashHud(delta > 0 ? `+${delta}s` : `${delta}s`);
    },
    [seekTo, flashHud],
  );

  const toggleMute = useCallback(() => {
    setMuted((m) => !m);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const togglePiP = useCallback(async () => {
    const el = mediaRef.current;
    if (!el || !(el instanceof HTMLVideoElement)) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await el.requestPictureInPicture();
      }
    } catch {
      // ignore if unsupported
    }
  }, []);

  const toggleMaximize = useCallback(() => {
    if (minimized) setMinimized(false);
    if (maximized) {
      setMaximized(false);
      if (prevRectRef.current) setRect(prevRectRef.current);
    } else {
      prevRectRef.current = rect;
      setMaximized(true);
    }
  }, [maximized, minimized, rect]);

  const toggleMinimize = useCallback(() => {
    if (maximized) setMaximized(false);
    setMinimized((prev) => {
      const next = !prev;
      if (next) {
        // Anchor mini bar cleanly near bottom-right if it's far up
        setRect((r) => ({
          ...r,
          w: clamp(r.w, 340, 460),
          x: clamp(r.x, 8, Math.max(8, window.innerWidth - clamp(r.w, 340, 460) - 8)),
          y: clamp(r.y, 8, Math.max(8, window.innerHeight - 102)),
        }));
      } else {
        setRect((r) => {
          const h = Math.max(r.h, isVideo ? 360 : 215);
          return {
            ...r,
            h,
            y: clamp(r.y, 8, Math.max(8, window.innerHeight - h - 8)),
          };
        });
      }
      return next;
    });
  }, [maximized, isVideo]);

  // Smooth Dragging (title bar)
  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input")) return;
    if (maximized || isFullscreen) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = rect.x;
    const originY = rect.y;
    const currentW = rect.w;
    const currentH = minimized ? 94 : rect.h;

    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setRect((r) => ({
        ...r,
        x: clamp(originX + dx, 8, Math.max(8, vw - currentW - 8)),
        y: clamp(originY + dy, 8, Math.max(8, vh - currentH - 8)),
      }));
    };

    const onUp = () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Smooth 8-Direction Resizing
  const startResize = (dir: ResizeDir) => (e: React.PointerEvent) => {
    if (e.button !== 0 || maximized || isFullscreen) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = { ...rect };
    const minW = 340;
    const minH = minimized ? 94 : isVideo ? 230 : 175;
    const maxW = window.innerWidth - 16;
    const maxH = window.innerHeight - 16;

    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, w, h } = startRect;

      if (dir.includes("e")) {
        w = clamp(startRect.w + dx, minW, Math.min(maxW, window.innerWidth - startRect.x - 8));
      }
      if (dir.includes("s") && !minimized) {
        h = clamp(startRect.h + dy, minH, Math.min(maxH, window.innerHeight - startRect.y - 8));
      }
      if (dir.includes("w")) {
        const right = startRect.x + startRect.w;
        const nextX = clamp(startRect.x + dx, 8, right - minW);
        x = nextX;
        w = right - nextX;
      }
      if (dir.includes("n") && !minimized) {
        const bottom = startRect.y + startRect.h;
        const nextY = clamp(startRect.y + dy, 8, bottom - minH);
        y = nextY;
        h = bottom - nextY;
      }

      setRect({ x, y, w, h });
    };

    const onUp = () => {
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Interactive Scrubber pointer drag
  const updateSeekFromClientX = useCallback(
    (clientX: number) => {
      const track = seekTrackRef.current;
      if (!track || duration <= 0) return;
      const box = track.getBoundingClientRect();
      const ratio = clamp((clientX - box.left) / box.width, 0, 1);
      seekTo(ratio * duration);
    },
    [duration, seekTo],
  );

  const onSeekPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSeeking(true);
    updateSeekFromClientX(e.clientX);

    const onMove = (ev: PointerEvent) => updateSeekFromClientX(ev.clientX);
    const onUp = () => {
      setSeeking(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Player-scoped keyboard shortcuts (only when player itself is focused)
  const onPlayerKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === " " || e.key.toLowerCase() === "k") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      skipBy(-5);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      skipBy(5);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMuted(false);
      setVolume((v) => clamp(Number((v + 0.05).toFixed(2)), 0, 1));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setVolume((v) => clamp(Number((v - 0.05).toFixed(2)), 0, 1));
    } else if (e.key.toLowerCase() === "m") {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === "f" && isVideo) {
      e.preventDefault();
      toggleFullscreen();
    }
  };

  const playedPct = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;
  const bufferedPct = duration > 0 ? clamp((bufferedEnd / duration) * 100, 0, 100) : 0;

  const boxStyle: React.CSSProperties = isFullscreen
    ? { left: 0, top: 0, width: "100vw", height: "100vh", borderRadius: 0 }
    : maximized
    ? {
        left: 14,
        top: 60,
        width: "calc(100vw - 28px)",
        height: "calc(100vh - 98px)",
      }
    : {
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: minimized ? 94 : rect.h,
      };

  const mediaHandlers = {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      setDuration(e.currentTarget.duration || 0);
      setLoading(false);
      setMediaError(null);
      e.currentTarget.volume = volume;
      e.currentTarget.muted = muted;
      e.currentTarget.playbackRate = playbackRate;
    },
    onCanPlay: () => setLoading(false),
    onWaiting: () => setLoading(true),
    onPlaying: () => {
      setLoading(false);
      setPlaying(true);
    },
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      if (!seeking) setCurrentTime(e.currentTarget.currentTime);
    },
    onProgress: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const b = e.currentTarget.buffered;
      if (b.length > 0) {
        setBufferedEnd(b.end(b.length - 1));
      }
    },
    onError: () => {
      setLoading(false);
      setPlaying(false);
      setMediaError("This file format couldn't be decoded in the built-in player.");
    },
  };

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onPlayerKeyDown}
      onMouseMove={revealChrome}
      onMouseEnter={revealChrome}
      onMouseLeave={() => {
        if (isVideo && playing && !speedMenuOpen && !seeking) {
          if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
          hideTimerRef.current = window.setTimeout(() => setChromeVisible(false), 300);
        }
      }}
      style={boxStyle}
      className="fixed z-[92] rounded-xl bg-[#0c0e14] text-white border border-white/15 shadow-[0_22px_60px_rgba(0,0,0,0.62)] flex flex-col overflow-hidden outline-none select-none"
    >
      {/* 8-Direction Resize Handles (disabled in fullscreen / maximized) */}
      {!maximized && !isFullscreen && (
        <>
          <div onPointerDown={startResize("w")} className="absolute left-0 top-2 bottom-2 w-[6px] cursor-ew-resize z-30" />
          <div onPointerDown={startResize("e")} className="absolute right-0 top-2 bottom-2 w-[6px] cursor-ew-resize z-30" />
          {!minimized && (
            <>
              <div onPointerDown={startResize("n")} className="absolute top-0 left-2 right-2 h-[6px] cursor-ns-resize z-30" />
              <div onPointerDown={startResize("s")} className="absolute bottom-0 left-2 right-2 h-[6px] cursor-ns-resize z-30" />
              <div onPointerDown={startResize("nw")} className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-40" />
              <div onPointerDown={startResize("ne")} className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize z-40" />
              <div onPointerDown={startResize("sw")} className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize z-40" />
              <div
                onPointerDown={startResize("se")}
                title="Drag to resize"
                className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-40 flex items-end justify-end p-0.5 text-white/35 hover:text-white/80"
              >
                <svg viewBox="0 0 10 10" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="1.4">
                  <path d="M9 3L3 9M9 6.5L6.5 9" strokeLinecap="round" />
                </svg>
              </div>
            </>
          )}
        </>
      )}

      {/* DRAGGABLE TOP TITLE BAR (transparent auto-hiding overlay over video; docked in audio/mini mode) */}
      <div
        onPointerDown={startDrag}
        onDoubleClick={toggleMaximize}
        className={`px-2.5 flex items-center justify-between gap-2 transition-opacity duration-200 z-20 ${
          maximized || isFullscreen ? "cursor-default" : "cursor-grab active:cursor-grabbing"
        } ${
          isVideo && !minimized
            ? `absolute inset-x-0 top-0 h-[44px] pb-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent ${
                chromeVisible ? "opacity-100" : "opacity-0 pointer-events-none"
              }`
            : "shrink-0 h-[36px] bg-[#141822]/95 border-b border-white/10 opacity-100"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          <GripHorizontal className="w-3.5 h-3.5 text-white/35 shrink-0" />
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
              isVideo ? "bg-[var(--mh-accent)]/25 text-[#5eb0ff]" : "bg-[#ff6b00]/25 text-[#ff9b42]"
            }`}
          >
            {isVideo ? <Film className="w-3 h-3" /> : <Music className="w-3 h-3" />}
          </span>
          <span className="text-[12px] font-semibold text-white/92 truncate" title={title}>
            {title}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <TitleIconBtn title="Locate in folder" onClick={() => locateFile(filePath)}>
            <FolderOpen className="w-3.5 h-3.5" />
          </TitleIconBtn>
          <TitleIconBtn title="Open with system player" onClick={() => openSystemFile(filePath)}>
            <ExternalLink className="w-3.5 h-3.5" />
          </TitleIconBtn>
          <div className="w-px h-3.5 bg-white/12 mx-0.5" />
          <TitleIconBtn
            title={minimized ? "Expand player" : "Mini player mode"}
            onClick={toggleMinimize}
          >
            {minimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </TitleIconBtn>
          {!isFullscreen && (
            <TitleIconBtn
              title={maximized ? "Restore size" : "Maximize"}
              onClick={toggleMaximize}
            >
              <Square className="w-3 h-3" />
            </TitleIconBtn>
          )}
          <TitleIconBtn title="Close player" danger onClick={closePlayer}>
            <X className="w-3.5 h-3.5" />
          </TitleIconBtn>
        </div>
      </div>

      {/* MEDIA VIEWPORT (kept mounted in mini mode so playback never interrupts!) */}
      <div
        className={`relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden ${
          minimized ? "hidden" : ""
        }`}
      >
        {isVideo ? (
          <>
            {src && (
              <video
                ref={mediaRef as React.RefObject<HTMLVideoElement>}
                src={src}
                autoPlay
                playsInline
                onClick={togglePlay}
                onDoubleClick={toggleFullscreen}
                {...mediaHandlers}
                className="w-full h-full object-contain bg-black cursor-pointer"
              />
            )}
          </>
        ) : (
          /* Studio Audio Deck */
          <div className="relative w-full h-full flex items-center gap-4 px-5 py-3 overflow-hidden bg-gradient-to-br from-[#161d2e] via-[#101420] to-[#0a0c12]">
            {artwork && (
              <img
                src={artwork}
                alt=""
                aria-hidden
                className="absolute inset-0 w-full h-full object-cover opacity-20 blur-2xl scale-110 pointer-events-none"
              />
            )}
            <div className="relative z-10 w-[88px] h-[88px] rounded-xl overflow-hidden shadow-2xl border border-white/15 bg-white/5 shrink-0 flex items-center justify-center">
              {artwork ? (
                <img src={artwork} alt="" className="w-full h-full object-cover" />
              ) : (
                <Music className="w-9 h-9 text-white/45" />
              )}
            </div>
            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center gap-2">
              <p className="text-[13.5px] font-semibold text-white truncate">{title}</p>
              {/* Animated Studio Equalizer Bars */}
              <div className="h-[28px] flex items-end gap-[3px]">
                {Array.from({ length: 18 }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      height: playing ? `${28 + ((i * 37) % 68)}%` : "18%",
                      animationDelay: `${(i * 95) % 700}ms`,
                      animationDuration: `${480 + ((i * 113) % 420)}ms`,
                    }}
                    className={`w-[4px] rounded-full transition-all duration-300 ${
                      playing
                        ? "bg-gradient-to-t from-[var(--mh-accent)] to-[#60c2ff] animate-pulse"
                        : "bg-white/20"
                    }`}
                  />
                ))}
              </div>
            </div>
            {src && (
              <audio
                ref={mediaRef as React.RefObject<HTMLAudioElement>}
                src={src}
                autoPlay
                {...mediaHandlers}
                className="hidden"
              />
            )}
          </div>
        )}

        {/* Loading Spinner */}
        {loading && !mediaError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 pointer-events-none">
            <Loader2 className="w-8 h-8 text-white/85 animate-spin" />
          </div>
        )}

        {/* Center Feedback HUD Flash */}
        {hudFlash && isVideo && (
          <div
            key={hudFlash.id}
            className="mh-pop-in absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <div className="px-4 py-2 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[13px] font-semibold text-white shadow-xl">
              {hudFlash.text}
            </div>
          </div>
        )}

        {/* Codec / Load Error Fallback */}
        {mediaError && (
          <div className="absolute inset-0 bg-[#0d1018]/95 flex flex-col items-center justify-center p-5 text-center gap-3 z-20">
            <p className="text-[12.5px] text-white/80 max-w-[300px]">{mediaError}</p>
            <button
              type="button"
              onClick={() => openSystemFile(filePath)}
              className="h-[32px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in Windows Player
            </button>
          </div>
        )}
      </div>

      {/* PRO CONTROL DECK (cinema overlay on video; docked bar on audio/mini mode) */}
      <div
        className={`px-3 pt-2 pb-2 flex flex-col gap-1.5 transition-opacity duration-200 z-20 ${
          isVideo && !minimized
            ? `absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/92 via-black/75 to-transparent pt-6 ${
                chromeVisible ? "opacity-100" : "opacity-0 pointer-events-none"
              }`
            : "shrink-0 bg-[#121620]/96 border-t border-white/10 opacity-100"
        }`}
      >
        {/* Interactive Scrubber Timeline */}
        <div
          ref={seekTrackRef}
          onPointerDown={onSeekPointerDown}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setHoverRatio(clamp((e.clientX - box.left) / box.width, 0, 1));
          }}
          onMouseLeave={() => setHoverRatio(null)}
          className="group relative h-[14px] flex items-center cursor-pointer"
        >
          {/* Hover Time Tooltip */}
          {hoverRatio !== null && duration > 0 && (
            <div
              style={{ left: `${hoverRatio * 100}%` }}
              className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/90 border border-white/15 text-[10px] font-mono tabular-nums text-white pointer-events-none whitespace-nowrap shadow"
            >
              {formatDuration(hoverRatio * duration)}
            </div>
          )}

          <div className="relative w-full h-[4px] group-hover:h-[6px] transition-all rounded-full bg-white/18 overflow-hidden">
            <div
              style={{ width: `${bufferedPct}%` }}
              className="absolute inset-y-0 left-0 bg-white/25 rounded-full"
            />
            <div
              style={{ width: `${playedPct}%` }}
              className="absolute inset-y-0 left-0 bg-[var(--mh-accent)] rounded-full"
            />
          </div>

          <div
            style={{ left: `${playedPct}%` }}
            className="absolute -translate-x-1/2 w-[11px] h-[11px] rounded-full bg-white shadow-[0_0_8px_rgba(24,132,247,0.8)] scale-0 group-hover:scale-100 transition-transform pointer-events-none"
          />
        </div>

        {/* Transport + Volume + Speed + Loop + PiP + Fullscreen */}
        <div className="flex items-center justify-between gap-2">
          {/* Left: Play/Pause, -10s, +10s, Timecode */}
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={togglePlay}
              title={playing ? "Pause (Space)" : "Play (Space)"}
              className="w-[30px] h-[30px] rounded-full bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white flex items-center justify-center shadow cursor-pointer shrink-0 transition-transform active:scale-95"
            >
              {playing ? (
                <Pause className="w-3.5 h-3.5 fill-white" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
              )}
            </button>

            {!minimized && (
              <>
                <CtrlBtn title="Back 10s" onClick={() => skipBy(-10)}>
                  <RotateCcw className="w-3.5 h-3.5" />
                </CtrlBtn>
                <CtrlBtn title="Forward 10s" onClick={() => skipBy(10)}>
                  <RotateCw className="w-3.5 h-3.5" />
                </CtrlBtn>
              </>
            )}

            <span className="ml-1 text-[11px] font-mono text-white/80 tabular-nums whitespace-nowrap">
              {formatDuration(currentTime) || "0:00"}
              <span className="text-white/35 mx-1">/</span>
              {formatDuration(duration) || "0:00"}
            </span>
          </div>

          {/* Right: Volume, Speed, Loop, PiP, Fullscreen */}
          <div className="flex items-center gap-1 shrink-0">
            <CtrlBtn title={muted ? "Unmute (M)" : "Mute (M)"} onClick={toggleMute}>
              <VolumeIcon className="w-3.5 h-3.5" />
            </CtrlBtn>

            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
              }}
              title={`Volume: ${Math.round((muted ? 0 : volume) * 100)}%`}
              className="w-[58px] h-1 accent-[var(--mh-accent)] cursor-pointer hidden sm:block"
            />

            {!minimized && (
              <>
                {/* Speed selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSpeedMenuOpen((v) => !v)}
                    title="Playback speed"
                    className={`h-[24px] px-1.5 rounded text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                      playbackRate !== 1
                        ? "bg-[var(--mh-accent)]/25 text-[#66b6ff]"
                        : "text-white/75 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    {playbackRate}×
                  </button>
                  {speedMenuOpen && (
                    <div className="absolute right-0 bottom-[30px] w-[72px] rounded-lg bg-[#181c28] border border-white/15 shadow-2xl py-1 z-50">
                      {SPEEDS.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => {
                            setPlaybackRate(sp);
                            setSpeedMenuOpen(false);
                          }}
                          className={`w-full px-2.5 py-1 text-left text-[11.5px] tabular-nums cursor-pointer flex items-center justify-between ${
                            playbackRate === sp
                              ? "text-[#66b6ff] font-bold bg-white/8"
                              : "text-white/80 hover:bg-white/10"
                          }`}
                        >
                          <span>{sp}×</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Loop toggle */}
                <CtrlBtn
                  title={loop ? "Loop: ON" : "Loop: OFF"}
                  active={loop}
                  onClick={() => setLoop((l) => !l)}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </CtrlBtn>

                {/* Video PiP & Fullscreen */}
                {isVideo && (
                  <>
                    <CtrlBtn title="Picture-in-Picture" onClick={togglePiP}>
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                    </CtrlBtn>
                    <CtrlBtn
                      title={isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"}
                      onClick={toggleFullscreen}
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </CtrlBtn>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const TitleIconBtn: React.FC<{
  children: React.ReactNode;
  title: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ children, title, danger, onClick }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`w-[24px] h-[24px] rounded-md flex items-center justify-center transition-colors cursor-pointer ${
      danger
        ? "text-white/65 hover:text-white hover:bg-[#e53935]"
        : "text-white/65 hover:text-white hover:bg-white/12"
    }`}
  >
    {children}
  </button>
);

const CtrlBtn: React.FC<{
  children: React.ReactNode;
  title: string;
  active?: boolean;
  onClick: () => void;
}> = ({ children, title, active, onClick }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`w-[26px] h-[26px] rounded-md flex items-center justify-center transition-colors cursor-pointer ${
      active
        ? "text-[#66b6ff] bg-[var(--mh-accent)]/20"
        : "text-white/75 hover:text-white hover:bg-white/10"
    }`}
  >
    {children}
  </button>
);
