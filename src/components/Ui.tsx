import React from "react";
import {
  ArrowLeft,
  Download,
  ListVideo,
  Music,
  Play,
  RefreshCw,
  Tv,
  Users,
  X,
} from "lucide-react";
import { formatCount, formatDuration, formatViews } from "../api";
import type { MediaItem } from "../types";

export const QtTopBar: React.FC<{
  title: string;
  subtitle?: string | null;
  onBack?: () => void;
  actions?: React.ReactNode;
}> = ({ title, subtitle, onBack, actions }) => (
  <header className="sticky top-0 z-20 flex items-center gap-2 px-4 py-3 bg-[var(--bg)]/95 backdrop-blur-md border-b border-[var(--outline-variant)]/40 shrink-0">
    {onBack && (
      <button
        onClick={onBack}
        title="Back (Esc)"
        className="pressable w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--surface-high)] text-[var(--on-bg)] shrink-0"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
    )}
    <div className="min-w-0 flex-1 px-1">
      <h1 className="text-[17px] font-bold truncate leading-tight text-[var(--on-bg)]">{title}</h1>
      {subtitle && (
        <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">{subtitle}</p>
      )}
    </div>
    {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
  </header>
);

export const QtChip: React.FC<{
  label: string;
  selected: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}> = ({ label, selected, onClick, icon }) => (
  <button
    onClick={onClick}
    className={`pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
      selected
        ? "bg-[var(--primary)] text-[var(--on-primary)] border-transparent"
        : "bg-[var(--surface-high)] text-[var(--on-bg)] border-[var(--outline-variant)]/70 hover:bg-[var(--surface-highest)]"
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export const PillButton: React.FC<{
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  secondary?: boolean;
  disabled?: boolean;
  className?: string;
}> = ({ label, onClick, icon, secondary = false, disabled = false, className = "" }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`pressable inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition-all disabled:opacity-45 disabled:pointer-events-none ${
      secondary
        ? "bg-[var(--surface-high)] text-[var(--on-bg)] hover:bg-[var(--surface-highest)] border border-[var(--outline-variant)]/60"
        : "brand-bg text-[var(--on-primary)] shadow-sm hover:brightness-105"
    } ${className}`}
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);

export const QtCard: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = "",
}) => (
  <div
    className={`rounded-[20px] bg-[var(--surface-low)] border border-[var(--outline-variant)]/50 overflow-hidden ${className}`}
  >
    {children}
  </div>
);

export const Badge: React.FC<{ text: string; accent?: boolean }> = ({ text, accent }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide ${
      accent
        ? "bg-[var(--primary-container)] text-[var(--primary)]"
        : "bg-[var(--surface-highest)] text-[var(--on-surface-variant)]"
    }`}
  >
    {text}
  </span>
);

const BRAND_COLORS: Record<string, { bg: string; fg: string; abbr: string }> = {
  youtube: { bg: "#FF0033", fg: "#FFFFFF", abbr: "YT" },
  "youtube web": { bg: "#E62117", fg: "#FFFFFF", abbr: "YT" },
  instagram: { bg: "linear-gradient(135deg,#F58529,#DD2A7B,#8134AF)", fg: "#FFFFFF", abbr: "IG" },
  facebook: { bg: "#1877F2", fg: "#FFFFFF", abbr: "FB" },
  tiktok: { bg: "#111111", fg: "#FFFFFF", abbr: "TT" },
  "twitter/x": { bg: "#111111", fg: "#FFFFFF", abbr: "X" },
  x: { bg: "#111111", fg: "#FFFFFF", abbr: "X" },
  dailymotion: { bg: "#0066DC", fg: "#FFFFFF", abbr: "DM" },
  vimeo: { bg: "#1AB7EA", fg: "#FFFFFF", abbr: "VM" },
  soundcloud: { bg: "#FF5500", fg: "#FFFFFF", abbr: "SC" },
  bilibili: { bg: "#00A1D6", fg: "#FFFFFF", abbr: "BI" },
  twitch: { bg: "#9146FF", fg: "#FFFFFF", abbr: "TW" },
  reddit: { bg: "#FF4500", fg: "#FFFFFF", abbr: "RD" },
};

export const BrandTile: React.FC<{ name: string; size?: number }> = ({ name, size = 48 }) => {
  const key = name.toLowerCase().trim();
  const match =
    BRAND_COLORS[key] ??
    Object.entries(BRAND_COLORS).find(([k]) => key.includes(k))?.[1] ?? {
      bg: "var(--brand-gradient)",
      fg: "#FFFFFF",
      abbr: name.slice(0, 2).toUpperCase() || "W",
    };

  return (
    <div
      style={{
        width: size,
        height: size,
        background: match.bg,
        color: match.fg,
        borderRadius: Math.round(size * 0.32),
      }}
      className="flex items-center justify-center font-extrabold tracking-tight shadow-sm shrink-0 select-none"
    >
      <span style={{ fontSize: Math.max(11, Math.round(size * 0.34)) }}>{match.abbr}</span>
    </div>
  );
};

export const Thumbnail: React.FC<{
  src: string | null | undefined;
  className?: string;
  children?: React.ReactNode;
}> = ({ src, className = "", children }) => (
  <div className={`relative overflow-hidden bg-[var(--surface-high)] shrink-0 ${className}`}>
    {src ? (
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover"
      />
    ) : (
      <div className="w-full h-full flex items-center justify-center text-[var(--on-surface-variant)]/40">
        <Play className="w-8 h-8" />
      </div>
    )}
    {children}
  </div>
);

export const Avatar: React.FC<{ src: string | null | undefined; name?: string; size?: number }> = ({
  src,
  name = "",
  size = 38,
}) => (
  <div
    style={{ width: size, height: size }}
    className="rounded-full overflow-hidden bg-[var(--surface-highest)] flex items-center justify-center shrink-0 text-xs font-bold text-[var(--on-surface-variant)]"
  >
    {src ? (
      <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />
    ) : (
      <span>{(name.trim()[0] || "?").toUpperCase()}</span>
    )}
  </div>
);

export const VideoFeedCard: React.FC<{
  item: MediaItem;
  onClick: () => void;
  onDownload: () => void;
  onChannel?: () => void;
}> = ({ item, onClick, onDownload, onChannel }) => {
  const meta = [formatViews(item.viewCount, item.isLive), item.uploadDate || ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="group flex flex-col rounded-2xl p-2 hover:bg-[var(--surface-low)] transition-colors">
      <div onClick={onClick} className="pressable relative cursor-pointer">
        <Thumbnail src={item.thumbnail} className="w-full aspect-video rounded-2xl">
          {(item.isLive || item.durationSec > 0) && (
            <span
              className={`absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md text-[11px] font-bold text-white ${
                item.isLive ? "bg-[#E5243B]" : "bg-black/75"
              }`}
            >
              {item.isLive ? "LIVE" : formatDuration(item.durationSec)}
            </span>
          )}
        </Thumbnail>
      </div>
      <div className="flex items-start gap-2.5 pt-2.5 px-0.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (onChannel) onChannel();
            else onClick();
          }}
          className="pressable shrink-0 mt-0.5"
        >
          <Avatar src={item.uploaderAvatar} name={item.uploader || item.title} size={36} />
        </button>
        <div onClick={onClick} className="min-w-0 flex-1 cursor-pointer">
          <h3 className="text-sm font-semibold leading-snug line-clamp-2 text-[var(--on-bg)]">
            {item.title}
          </h3>
          <p className="text-xs text-[var(--on-surface-variant)] truncate mt-1">
            {[item.uploader, meta].filter(Boolean).join(" · ")}
          </p>
        </div>
        {!item.isLive && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDownload();
            }}
            title="Download"
            className="pressable w-9 h-9 rounded-full flex items-center justify-center bg-[var(--surface-high)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)] text-[var(--on-bg)] shrink-0 transition-colors"
          >
            <Download className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export const MediaRow: React.FC<{
  item: MediaItem;
  onClick: () => void;
  onDownload?: () => void;
  trailing?: React.ReactNode;
}> = ({ item, onClick, onDownload, trailing }) => {
  const isChannel = item.kind === "CHANNEL";
  const isPlaylist = item.kind === "PLAYLIST";
  const subParts = isChannel
    ? [item.subscriberCount >= 0 ? `${formatCount(item.subscriberCount)} subscribers` : "Channel"]
    : isPlaylist
    ? [item.uploader, item.streamCount >= 0 ? `${item.streamCount} videos` : "Playlist"]
    : [item.uploader, formatViews(item.viewCount, item.isLive), item.uploadDate || ""];

  return (
    <div
      onClick={onClick}
      className="pressable flex items-center gap-3 px-3 py-2 rounded-2xl hover:bg-[var(--surface-low)] transition-colors cursor-pointer"
    >
      {isChannel ? (
        <div className="w-[132px] flex items-center justify-center shrink-0">
          <Avatar src={item.thumbnail} name={item.title} size={64} />
        </div>
      ) : (
        <Thumbnail src={item.thumbnail} className="w-[144px] aspect-video rounded-xl">
          {isPlaylist ? (
            <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white flex items-center gap-1">
              <ListVideo className="w-3 h-3" />
              {item.streamCount > 0 ? item.streamCount : "List"}
            </div>
          ) : (
            (item.isLive || item.durationSec > 0) && (
              <span
                className={`absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${
                  item.isLive ? "bg-[#E5243B]" : "bg-black/75"
                }`}
              >
                {item.isLive ? "LIVE" : formatDuration(item.durationSec)}
              </span>
            )
          )}
        </Thumbnail>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold line-clamp-2 text-[var(--on-bg)] leading-snug">
          {item.title}
        </p>
        <p className="text-xs text-[var(--on-surface-variant)] truncate mt-1">
          {subParts.filter(Boolean).join(" · ")}
        </p>
      </div>
      {trailing}
      {onDownload && !isChannel && !isPlaylist && !item.isLive && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          title="Download"
          className="pressable w-9 h-9 rounded-full flex items-center justify-center bg-[var(--surface-high)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)] text-[var(--on-surface-variant)] shrink-0 transition-colors"
        >
          <Download className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export const EmptyBox: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}> = ({ title, subtitle, icon }) => (
  <div className="flex flex-col items-center justify-center text-center py-20 px-6">
    <div className="w-14 h-14 rounded-2xl bg-[var(--surface-high)] text-[var(--primary)] flex items-center justify-center mb-4">
      {icon ?? <Tv className="w-7 h-7" />}
    </div>
    <h3 className="text-base font-bold text-[var(--on-bg)]">{title}</h3>
    {subtitle && (
      <p className="text-sm text-[var(--on-surface-variant)] max-w-sm mt-1.5">{subtitle}</p>
    )}
  </div>
);

export const ErrorBox: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div className="flex flex-col items-center justify-center text-center py-16 px-6">
    <p className="text-sm font-medium text-[var(--error)] max-w-md">{message}</p>
    {onRetry && (
      <PillButton
        label="Try again"
        onClick={onRetry}
        icon={<RefreshCw className="w-4 h-4" />}
        secondary
        className="mt-4"
      />
    )}
  </div>
);

export const FeedSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 p-5">
    {Array.from({ length: 8 }).map((_, i) => (
      <div key={i} className="space-y-3">
        <div className="w-full aspect-video rounded-2xl shimmer" />
        <div className="flex gap-3">
          <div className="w-9 h-9 rounded-full shimmer shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 rounded-full shimmer w-11/12" />
            <div className="h-3 rounded-full shimmer w-7/12" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

export const ConfirmDialog: React.FC<{
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ title, message, confirmLabel, destructive, onConfirm, onCancel }) => (
  <div
    onClick={onCancel}
    className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-sm rounded-3xl bg-[var(--surface-high)] border border-[var(--outline-variant)] p-5 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-bold text-[var(--on-bg)]">{title}</h3>
        <button onClick={onCancel} className="p-1 text-[var(--on-surface-variant)] hover:text-[var(--on-bg)]">
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-sm text-[var(--on-surface-variant)] mt-2 leading-relaxed">{message}</p>
      <div className="flex justify-end gap-2 mt-5">
        <button
          onClick={onCancel}
          className="pressable px-4 py-2 rounded-full text-sm font-semibold text-[var(--on-surface-variant)] hover:bg-[var(--surface-highest)]"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className={`pressable px-4 py-2 rounded-full text-sm font-semibold ${
            destructive
              ? "bg-[var(--error)] text-white"
              : "bg-[var(--primary)] text-[var(--on-primary)]"
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

export const IconBadge: React.FC<{ icon: React.ReactNode; color?: string }> = ({
  icon,
  color = "var(--primary)",
}) => (
  <div
    style={{ backgroundColor: `color-mix(in srgb, ${color} 15%, transparent)`, color }}
    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
  >
    {icon}
  </div>
);

export const MusicNotePlaceholder: React.FC = () => (
  <div className="w-full h-full flex items-center justify-center bg-[var(--primary-container)] text-[var(--primary)]">
    <Music className="w-10 h-10" />
  </div>
);

export const UsersIcon = Users;
