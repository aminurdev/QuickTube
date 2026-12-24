import React, { useEffect, useRef, useState } from "react";
import {
  Binoculars,
  Check,
  Clock,
  HelpCircle,
  History,
  ListPlus,
  Moon,
  PauseOctagon,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { formatSpeed } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import { AFTER_DOWNLOAD_OPTIONS, SPEED_LIMIT_PRESETS } from "../../utils/mediahuman";

type OpenMenu = null | "clear" | "options" | "speed" | "clock" | "tracking";

/** Custom crisp MediaHuman-style Broom icon */
const BroomIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M19 3L11 11" />
    <path d="M8.5 10.5L13.5 15.5" />
    <path d="M11 13L5 19c1.5 1.5 4.5 2 7 0l3-3" />
    <path d="M8 10L4 14c-1 1-1 3 1 5" />
  </svg>
);

/** Custom crisp MediaHuman-style Snail icon for Speed Limit */
const SnailIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M2 15a6 6 0 1 0 12 0 4 4 0 1 0-8 0 2 2 0 1 0 4 0" />
    <circle cx="10" cy="15" r="6" />
    <path d="M2 21h12c4.4 0 8-3.6 8-8V7a2 2 0 1 0-4 0v6" />
    <path d="M18 3l1.1 2.2" />
    <path d="M22 3l-1.1 2.2" />
  </svg>
);

export const StatusBar: React.FC = () => {
  const {
    settings,
    updateSettings,
    isDark,
    items,
    counts,
    selectedUids,
    activeCount,
    totalSpeedBps,
    clearList,
    stopWaiting,
    trackedSources,
    trackingChecking,
    totalTrackedNew,
    checkAllTrackedSources,
    addTrackedNewToQueue,
    setModal,
  } = useDownloader();

  const clearableCount = items.filter(
    (i) => i.state !== "DOWNLOADING" && i.state !== "MERGING" && i.state !== "QUEUED",
  ).length;

  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openMenu]);

  const toggleMenu = (m: OpenMenu) => setOpenMenu((cur) => (cur === m ? null : m));

  const speedActive = settings.speedLimitEnabled && settings.speedLimitKbps > 0;
  const clockActive = settings.afterDownloadAction && settings.afterDownloadAction !== "NONE";

  const statusSummary =
    activeCount > 0
      ? `Downloading ${activeCount}${counts.WAITING > 0 ? ` · ${counts.WAITING} waiting` : ""} · ${formatSpeed(totalSpeedBps)}`
      : counts.ALL > 0
      ? `${counts.ALL} item${counts.ALL === 1 ? "" : "s"}${
          counts.COMPLETED > 0 ? ` · ${counts.COMPLETED} completed` : ""
        }${counts.FAILED > 0 ? ` · ${counts.FAILED} failed` : ""}`
      : "Ready";

  return (
    <footer
      ref={barRef}
      className="mh-statusbar shrink-0 h-[34px] px-2 flex items-center justify-between gap-2 select-none relative z-30"
    >
      {/* LEFT ICON CLUSTER (Exact MediaHuman Order: Clear, Options, Speed Limit, When Finished, Tracking) */}
      <div className="flex items-center gap-0.5">
        {/* 1. Clear (Broom) */}
        <div className="relative">
          <StatusIconBtn
            active={openMenu === "clear"}
            title="Clear list…"
            onClick={() => toggleMenu("clear")}
          >
            <BroomIcon className="w-[15px] h-[15px]" />
          </StatusIconBtn>

          {openMenu === "clear" && (
            <UpwardMenu>
              <MenuItem
                label={`Remove completed (${counts.COMPLETED})`}
                disabled={counts.COMPLETED === 0}
                onClick={() => {
                  setOpenMenu(null);
                  clearList("completed");
                }}
              />
              <MenuItem
                label={`Remove existing from list (${counts.EXISTS})`}
                disabled={counts.EXISTS === 0}
                onClick={() => {
                  setOpenMenu(null);
                  clearList("existing");
                }}
              />
              <MenuItem
                label={`Remove failed (${counts.FAILED})`}
                disabled={counts.FAILED === 0}
                onClick={() => {
                  setOpenMenu(null);
                  clearList("failed");
                }}
              />
              <MenuItem
                label={`Remove selected (${selectedUids.size})`}
                disabled={selectedUids.size === 0}
                onClick={() => {
                  setOpenMenu(null);
                  clearList("selected");
                }}
              />
              <MenuDivider />
              <MenuItem
                label={
                  activeCount > 0 ? "Clear list (keeps active)" : "Clear list"
                }
                disabled={clearableCount === 0}
                danger
                onClick={() => {
                  setOpenMenu(null);
                  clearList("all");
                }}
              />
            </UpwardMenu>
          )}
        </div>

        {/* 2. Options (Gear) */}
        <div className="relative">
          <StatusIconBtn
            active={openMenu === "options"}
            title="Options & Preferences"
            onClick={() => toggleMenu("options")}
          >
            <Settings className="w-[15px] h-[15px]" />
          </StatusIconBtn>

          {openMenu === "options" && (
            <UpwardMenu width={245}>
              <MenuItem
                icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                label="Preferences…"
                shortcut="Ctrl+,"
                onClick={() => {
                  setOpenMenu(null);
                  setModal({ type: "preferences" });
                }}
              />
              <MenuItem
                icon={<ListPlus className="w-3.5 h-3.5" />}
                label="Add multiple links…"
                shortcut="Ctrl+M"
                onClick={() => {
                  setOpenMenu(null);
                  setModal({ type: "multipleLinks" });
                }}
              />
              <MenuDivider />
              <MenuCheckItem
                label="Filter panel"
                checked={settings.showFilterPanel}
                onClick={() => {
                  updateSettings({ showFilterPanel: !settings.showFilterPanel });
                  setOpenMenu(null);
                }}
              />
              <MenuCheckItem
                label="Auto add from clipboard"
                checked={settings.autoPasteClipboard}
                onClick={() => {
                  updateSettings({ autoPasteClipboard: !settings.autoPasteClipboard });
                  setOpenMenu(null);
                }}
              />
              <MenuCheckItem
                label="Automatically download"
                checked={settings.autoDownload}
                onClick={() => {
                  updateSettings({ autoDownload: !settings.autoDownload });
                  setOpenMenu(null);
                }}
              />
              <MenuDivider />
              <MenuItem
                icon={<PauseOctagon className="w-3.5 h-3.5" />}
                label="Stop waiting"
                onClick={() => {
                  setOpenMenu(null);
                  stopWaiting();
                }}
              />
              <MenuItem
                icon={<History className="w-3.5 h-3.5" />}
                label="History browser…"
                shortcut="Ctrl+H"
                onClick={() => {
                  setOpenMenu(null);
                  setModal({ type: "history" });
                }}
              />
            </UpwardMenu>
          )}
        </div>

        <div className="w-px h-4 bg-[var(--mh-toolbar-border)] mx-1" />

        {/* 3. Speed Limit (Snail — turns MediaHuman Blue when active!) */}
        <div className="relative">
          <StatusIconBtn
            active={openMenu === "speed"}
            highlighted={speedActive}
            title={
              speedActive
                ? `Speed limit ON (${settings.speedLimitKbps} KB/s). Click to configure.`
                : "Speed limit OFF. Click to limit download speed."
            }
            onClick={() => toggleMenu("speed")}
          >
            <SnailIcon className="w-[15px] h-[15px]" />
          </StatusIconBtn>

          {openMenu === "speed" && (
            <UpwardMenu width={205}>
              <MenuCheckItem
                label="Enable speed limit"
                checked={settings.speedLimitEnabled}
                onClick={() => {
                  updateSettings({ speedLimitEnabled: !settings.speedLimitEnabled });
                }}
              />
              <MenuDivider />
              {SPEED_LIMIT_PRESETS.map((p) => (
                <MenuCheckItem
                  key={p.kbps}
                  label={p.label}
                  checked={settings.speedLimitEnabled && settings.speedLimitKbps === p.kbps}
                  onClick={() => {
                    updateSettings({ speedLimitEnabled: true, speedLimitKbps: p.kbps });
                    setOpenMenu(null);
                  }}
                />
              ))}
              <MenuDivider />
              <MenuItem
                label="Custom speed in Preferences…"
                onClick={() => {
                  setOpenMenu(null);
                  setModal({ type: "preferences", tab: "download" });
                }}
              />
            </UpwardMenu>
          )}
        </div>

        {/* 4. When all downloads are finished (Clock — turns Blue when active!) */}
        <div className="relative">
          <StatusIconBtn
            active={openMenu === "clock"}
            highlighted={Boolean(clockActive)}
            title="When all downloads are finished…"
            onClick={() => toggleMenu("clock")}
          >
            <Clock className="w-[15px] h-[15px]" />
          </StatusIconBtn>

          {openMenu === "clock" && (
            <UpwardMenu width={215}>
              <div className="px-3 py-1 text-[11px] font-semibold text-[var(--mh-text-subtle)]">
                When all downloads finish:
              </div>
              {AFTER_DOWNLOAD_OPTIONS.map((opt) => (
                <MenuCheckItem
                  key={opt.id}
                  label={opt.label}
                  checked={settings.afterDownloadAction === opt.id}
                  onClick={() => {
                    updateSettings({ afterDownloadAction: opt.id });
                    setOpenMenu(null);
                  }}
                />
              ))}
            </UpwardMenu>
          )}
        </div>

        {/* 5. Tracking (Binoculars + count; turns Red when new videos found!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleMenu("tracking")}
            title={
              totalTrackedNew > 0
                ? `${totalTrackedNew} new videos found in tracked channels/playlists`
                : `Tracking ${trackedSources.length} channels/playlists`
            }
            className={`mh-icon-btn h-[26px] px-1.5 rounded-md flex items-center gap-1 text-[11.5px] font-semibold ${
              totalTrackedNew > 0
                ? "text-[var(--mh-danger)] bg-[var(--mh-danger)]/10"
                : trackedSources.length > 0
                ? "text-[var(--mh-accent)] hover:bg-[var(--mh-row-hover)]"
                : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--mh-row-hover)]"
            }`}
          >
            <Binoculars className={`w-[15px] h-[15px] ${trackingChecking ? "animate-pulse" : ""}`} />
            {trackedSources.length > 0 && (
              <span className="tabular-nums">{trackedSources.length}</span>
            )}
            {totalTrackedNew > 0 && (
              <span className="px-1 rounded-full bg-[var(--mh-danger)] text-white text-[10px] leading-[14px]">
                +{totalTrackedNew}
              </span>
            )}
          </button>

          {openMenu === "tracking" && (
            <UpwardMenu width={220}>
              {totalTrackedNew > 0 && (
                <>
                  <MenuItem
                    label={`Add ${totalTrackedNew} found video${totalTrackedNew === 1 ? "" : "s"}`}
                    onClick={() => {
                      setOpenMenu(null);
                      addTrackedNewToQueue();
                    }}
                  />
                  <MenuDivider />
                </>
              )}
              <MenuItem
                icon={<RefreshCw className={`w-3.5 h-3.5 ${trackingChecking ? "animate-spin" : ""}`} />}
                label="Check for new videos now"
                disabled={trackedSources.length === 0 || trackingChecking}
                onClick={() => {
                  setOpenMenu(null);
                  checkAllTrackedSources();
                }}
              />
              <MenuItem
                icon={<Binoculars className="w-3.5 h-3.5" />}
                label="Tracking settings…"
                onClick={() => {
                  setOpenMenu(null);
                  setModal({ type: "tracking" });
                }}
              />
            </UpwardMenu>
          )}
        </div>
      </div>

      {/* CENTER: Live transfer / queue telemetry */}
      <div className="flex-1 min-w-0 flex items-center justify-center gap-2 text-[11.5px] text-[var(--mh-text-muted)] truncate tabular-nums">
        {settings.autoPasteClipboard && (
          <span className="hidden md:inline-flex items-center gap-1 px-1.5 py-0 rounded bg-[var(--mh-accent-soft)] text-[var(--mh-accent)] text-[10.5px] font-semibold">
            Clipboard ON
          </span>
        )}
        <span className="truncate">{statusSummary}</span>
      </div>

      {/* RIGHT: Theme Toggle & Help (?) */}
      <div className="flex items-center gap-0.5 shrink-0">
        <StatusIconBtn
          title={isDark ? "Switch to Light theme" : "Switch to Dark theme"}
          onClick={() => updateSettings({ themeMode: isDark ? "LIGHT" : "DARK" })}
        >
          {isDark ? <Sun className="w-[15px] h-[15px]" /> : <Moon className="w-[15px] h-[15px]" />}
        </StatusIconBtn>

        <StatusIconBtn
          title="About Downloader & Help"
          onClick={() => setModal({ type: "about" })}
        >
          <HelpCircle className="w-[15px] h-[15px]" />
        </StatusIconBtn>
      </div>
    </footer>
  );
};

const StatusIconBtn: React.FC<{
  children: React.ReactNode;
  title: string;
  active?: boolean;
  highlighted?: boolean;
  onClick: () => void;
}> = ({ children, title, active, highlighted, onClick }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`mh-icon-btn w-[28px] h-[26px] rounded-md flex items-center justify-center ${
      highlighted
        ? "text-[var(--mh-accent)] bg-[var(--mh-accent-soft)]"
        : active
        ? "bg-[var(--surface-high)] text-[var(--mh-text)]"
        : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--mh-row-hover)]"
    }`}
  >
    {children}
  </button>
);

const UpwardMenu: React.FC<{ children: React.ReactNode; width?: number }> = ({
  children,
  width = 215,
}) => (
  <div
    style={{ width }}
    className="mh-menu mh-pop-in absolute left-0 bottom-[32px] rounded-lg py-1 z-50"
  >
    {children}
  </div>
);

const MenuItem: React.FC<{
  icon?: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon, label, shortcut, disabled, danger, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[12.5px] text-left transition-colors ${
      disabled
        ? "text-[var(--mh-text-subtle)] opacity-55 cursor-not-allowed"
        : danger
        ? "text-[var(--mh-danger)] hover:bg-[var(--mh-danger)]/10 cursor-pointer"
        : "text-[var(--mh-text)] hover:bg-[var(--mh-accent)] hover:text-white cursor-pointer"
    }`}
  >
    <span className="flex items-center gap-2 truncate">
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <span className="text-[11px] opacity-65 shrink-0 font-mono">{shortcut}</span>
    )}
  </button>
);

const MenuCheckItem: React.FC<{
  label: string;
  checked: boolean;
  onClick: () => void;
}> = ({ label, checked, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="w-full px-3 py-1.5 flex items-center gap-2 text-[12.5px] text-left text-[var(--mh-text)] hover:bg-[var(--mh-accent)] hover:text-white transition-colors cursor-pointer"
  >
    <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
      {checked && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
    </span>
    <span className="truncate">{label}</span>
  </button>
);

const MenuDivider: React.FC = () => (
  <div className="my-1 border-t border-[var(--mh-row-border)]" />
);
