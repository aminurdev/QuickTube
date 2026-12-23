import React, { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Maximize,
  Minimize,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatDurationMs } from "../api";
import { useApp } from "../state/AppContext";
import { QtTopBar, Thumbnail } from "./Ui";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const PlayerView: React.FC<{
  className?: string;
  onRetry?: () => void;
}> = ({ className = "", onRetry }) => {
  const {
    nowPlaying,
    playing,
    buffering,
    positionMs,
    durationMs,
    volume,
    muted,
    speed,
    ended,
    playerError,
    fullscreen,
    setFullscreen,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    toggleMute,
    setSpeed,
    musicQueue,
    nextTrack,
    prevTrack,
    attachVideoHost,
  } = useApp();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [speedOpen, setSpeedOpen] = useState(false);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    attachVideoHost(hostRef.current);
  }, [attachVideoHost, nowPlaying?.key]);

  const pokeControls = () => {
    setControlsVisible(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (playing) {
      hideTimer.current = window.setTimeout(() => setControlsVisible(false), 2800);
    }
  };

  useEffect(() => {
    if (!playing) {
      setControlsVisible(true);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    } else {
      pokeControls();
    }
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [playing]);

  // YouTube-style keyboard shortcuts while player is mounted
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      switch (e.key.toLowerCase()) {
        case " ":
        case "k":
          e.preventDefault();
          togglePlay();
          pokeControls();
          break;
        case "arrowright":
          e.preventDefault();
          seekBy(5000);
          pokeControls();
          break;
        case "l":
          e.preventDefault();
          seekBy(10000);
          pokeControls();
          break;
        case "arrowleft":
          e.preventDefault();
          seekBy(-5000);
          pokeControls();
          break;
        case "j":
          e.preventDefault();
          seekBy(-10000);
          pokeControls();
          break;
        case "arrowup":
          e.preventDefault();
          setVolume(volume + 0.05);
          pokeControls();
          break;
        case "arrowdown":
          e.preventDefault();
          setVolume(volume - 0.05);
          pokeControls();
          break;
        case "m":
          e.preventDefault();
          toggleMute();
          pokeControls();
          break;
        case "f":
          e.preventDefault();
          setFullscreen(!fullscreen);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen, seekBy, setFullscreen, setVolume, toggleMute, togglePlay, volume]);

  const progressPct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div
      onMouseMove={pokeControls}
      onDoubleClick={() => setFullscreen(!fullscreen)}
      className={`relative bg-black select-none overflow-hidden ${className}`}
    >
      {/* Hardware-accelerated <video> host */}
      <div
        ref={hostRef}
        onClick={togglePlay}
        className={`w-full h-full cursor-pointer ${nowPlaying && !nowPlaying.isVideo ? "opacity-0 absolute inset-0" : ""}`}
      />

      {/* Audio / Music artwork overlay */}
      {nowPlaying && !nowPlaying.isVideo && (
        <div
          onClick={togglePlay}
          className="absolute inset-0 flex flex-col items-center justify-center p-8 cursor-pointer bg-gradient-to-b from-[#161B22] to-black"
        >
          <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-3xl overflow-hidden shadow-2xl border border-white/10 bg-[var(--surface-high)] flex items-center justify-center">
            {nowPlaying.artwork ? (
              <img src={nowPlaying.artwork} alt="" className="w-full h-full object-cover" />
            ) : (
              <Music className="w-16 h-16 text-[var(--primary)]" />
            )}
          </div>
          <h2 className="text-white text-lg font-bold mt-6 max-w-md text-center line-clamp-2">
            {nowPlaying.title}
          </h2>
          {nowPlaying.subtitle && (
            <p className="text-white/70 text-sm mt-1 truncate max-w-md">{nowPlaying.subtitle}</p>
          )}
        </div>
      )}

      {/* Buffering spinner */}
      {buffering && !playerError && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Loader2 className="w-11 h-11 text-white animate-spin drop-shadow" />
        </div>
      )}

      {/* Center play/replay badge when paused */}
      {!playing && !buffering && !playerError && nowPlaying?.src && (
        <button
          onClick={togglePlay}
          className="pressable absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center backdrop-blur-xs"
        >
          {ended ? <RefreshCw className="w-8 h-8" /> : <Play className="w-8 h-8 ml-0.5 fill-white" />}
        </button>
      )}

      {/* Error overlay */}
      {playerError && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-white/90 text-sm max-w-md">{playerError}</p>
          {onRetry && (
            <button
              onClick={onRetry}
              className="pressable mt-3 px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {/* Bottom Controls Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-10 pb-2.5 px-3 transition-opacity duration-200 ${
          controlsVisible || !playing ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Seek bar */}
        <div className="relative flex items-center h-4 group cursor-pointer mb-1">
          <div className="w-full h-1 group-hover:h-1.5 bg-white/25 rounded-full overflow-hidden transition-all">
            <div className="h-full bg-[#FF0033]" style={{ width: `${progressPct}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, durationMs)}
            value={Math.min(positionMs, durationMs || 1)}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="absolute inset-0 w-full opacity-0 cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-1 text-white">
          {musicQueue && musicQueue.items.length > 1 && (
            <button onClick={prevTrack} title="Previous" className="pressable p-2 rounded-full hover:bg-white/15">
              <SkipBack className="w-4 h-4" />
            </button>
          )}
          <button onClick={togglePlay} title="Play/Pause (Space)" className="pressable p-2 rounded-full hover:bg-white/15">
            {playing ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
          </button>
          {musicQueue && musicQueue.items.length > 1 && (
            <button onClick={nextTrack} title="Next" className="pressable p-2 rounded-full hover:bg-white/15">
              <SkipForward className="w-4 h-4" />
            </button>
          )}
          <button onClick={() => seekBy(-10000)} title="Back 10s (J)" className="pressable p-2 rounded-full hover:bg-white/15 hidden sm:flex">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button onClick={() => seekBy(10000)} title="Forward 10s (L)" className="pressable p-2 rounded-full hover:bg-white/15 hidden sm:flex">
            <RotateCw className="w-4 h-4" />
          </button>
          <button onClick={toggleMute} title="Mute (M)" className="pressable p-2 rounded-full hover:bg-white/15">
            {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="w-20 h-1 accent-white hidden md:block cursor-pointer"
          />
          <span className="text-xs font-medium text-white/90 ml-2 tabular-nums">
            {formatDurationMs(positionMs)} / {formatDurationMs(durationMs)}
          </span>

          <div className="flex-1" />

          {/* Speed selector */}
          <div className="relative">
            <button
              onClick={() => setSpeedOpen((v) => !v)}
              className="pressable px-2.5 py-1 rounded-lg hover:bg-white/15 text-xs font-bold"
            >
              {speed === 1 ? "1x" : `${speed}x`}
            </button>
            {speedOpen && (
              <div className="absolute bottom-9 right-0 bg-[#161B22] border border-white/15 rounded-xl py-1 shadow-xl min-w-[92px] z-30">
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setSpeed(s);
                      setSpeedOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs font-medium hover:bg-white/10 ${
                      speed === s ? "text-[var(--primary)] font-bold" : "text-white"
                    }`}
                  >
                    {s === 1 ? "Normal" : `${s}x`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={() => setFullscreen(!fullscreen)}
            title="Fullscreen (F / F11)"
            className="pressable p-2 rounded-full hover:bg-white/15"
          >
            {fullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export const StandalonePlayerScreen: React.FC = () => {
  const { nowPlaying, back, fullscreen, setFullscreen } = useApp();

  useEffect(() => {
    return () => {
      if (fullscreen) setFullscreen(false);
    };
  }, [fullscreen, setFullscreen]);

  return (
    <div className="flex flex-col h-full w-full bg-black">
      {!fullscreen && (
        <QtTopBar
          title={nowPlaying?.title || "Player"}
          subtitle={nowPlaying?.subtitle}
          onBack={back}
        />
      )}
      <PlayerView className="flex-1 w-full" />
    </div>
  );
};

export const MiniPlayer: React.FC = () => {
  const {
    nowPlaying,
    playing,
    positionMs,
    durationMs,
    togglePlay,
    stopPlayer,
    navigate,
    route,
  } = useApp();

  if (!nowPlaying || route.name === "player" || route.name === "video") return null;

  const pct = durationMs > 0 ? Math.min(100, (positionMs / durationMs) * 100) : 0;

  return (
    <div className="shrink-0 bg-[var(--surface)] border-t border-[var(--outline-variant)]/60">
      <div className="h-[2.5px] w-full bg-[var(--primary)]/20">
        <div className="h-full bg-[var(--primary)] transition-all duration-200" style={{ width: `${pct}%` }} />
      </div>
      <div
        onClick={() => navigate({ name: "player" })}
        className="flex items-center gap-3 px-3 h-16 cursor-pointer hover:bg-[var(--surface-high)]/60 transition-colors"
      >
        <Thumbnail src={nowPlaying.artwork} className="w-[72px] h-11 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate text-[var(--on-bg)]">{nowPlaying.title}</p>
          {nowPlaying.subtitle && (
            <p className="text-xs text-[var(--on-surface-variant)] truncate">{nowPlaying.subtitle}</p>
          )}
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          title={playing ? "Pause" : "Play"}
          className="pressable w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-highest)] text-[var(--on-bg)]"
        >
          {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            stopPlayer();
          }}
          title="Close player"
          className="pressable w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
