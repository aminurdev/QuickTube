import React, { useEffect, useState } from "react";
import { open as openFolderDialog } from "@tauri-apps/plugin-dialog";
import {
  Check,
  Cpu,
  Download,
  Film,
  Folder,
  Gauge,
  Globe,
  History,
  Info,
  Loader2,
  Moon,
  PlayCircle,
  RefreshCw,
  Subtitles,
  TrendingUp,
} from "lucide-react";
import { api } from "../api";
import { IconBadge, QtCard, QtChip } from "../components/Ui";
import { useApp } from "../state/AppContext";
import {
  ACCENT_SPECS,
  type ThemeAccent,
  type ThemeMode,
  type ToolsStatus,
} from "../types";

export const SettingsScreen: React.FC = () => {
  const { settings, updateSettings, showToast, openExternal } = useApp();
  const [tools, setTools] = useState<ToolsStatus | null>(null);
  const [updatingYt, setUpdatingYt] = useState(false);
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);

  const loadTools = () => {
    api.getToolsStatus().then(setTools).catch(() => {});
  };

  useEffect(() => {
    loadTools();
  }, []);

  const pickDownloadFolder = async () => {
    try {
      const picked = await openFolderDialog({
        directory: true,
        multiple: false,
        defaultPath: settings.downloadDir || tools?.defaultDownloadDir,
      });
      if (picked && typeof picked === "string") {
        await updateSettings({ downloadDir: picked });
        showToast("Download folder updated");
      }
    } catch {
      // cancelled
    }
  };

  const handleUpdateYtdlp = async () => {
    if (updatingYt) return;
    setUpdatingYt(true);
    try {
      const ver = await api.updateYtdlp();
      showToast(`yt-dlp updated (${ver})`);
      loadTools();
    } catch (e: unknown) {
      showToast(`Couldn't update yt-dlp: ${String(e)}`, 4000);
    } finally {
      setUpdatingYt(false);
    }
  };

  const handleInstallFfmpeg = async () => {
    if (installingFfmpeg) return;
    setInstallingFfmpeg(true);
    showToast("Downloading FFmpeg for Windows… (this takes ~15–30s)", 5000);
    try {
      const ver = await api.installFfmpeg();
      showToast(`FFmpeg installed (${ver})`);
      loadTools();
    } catch (e: unknown) {
      showToast(`Couldn't install FFmpeg: ${String(e)}`, 4500);
    } finally {
      setInstallingFfmpeg(false);
    }
  };

  const folderShown = settings.downloadDir || tools?.defaultDownloadDir || "Downloads\\QuickTube";

  return (
    <div className="h-full overflow-y-auto px-5 py-6">
      <div className="max-w-[760px] mx-auto space-y-6 pb-12">
        <h1 className="text-2xl font-extrabold px-1">Settings</h1>

        {/* Appearance */}
        <section>
          <GroupTitle title="Appearance" />
          <QtCard>
            <div className="p-4 space-y-4">
              <div>
                <p className="text-sm font-semibold mb-2.5">Theme</p>
                <div className="flex gap-2">
                  {(
                    [
                      ["SYSTEM", "System"],
                      ["LIGHT", "Light"],
                      ["DARK", "Dark"],
                    ] as [ThemeMode, string][]
                  ).map(([m, label]) => (
                    <QtChip
                      key={m}
                      label={label}
                      selected={settings.themeMode === m}
                      onClick={() => updateSettings({ themeMode: m })}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold mb-2.5">Accent</p>
                <div className="flex flex-wrap gap-3.5">
                  {(Object.keys(ACCENT_SPECS) as ThemeAccent[]).map((key) => {
                    const spec = ACCENT_SPECS[key];
                    const active = settings.accent === key;
                    return (
                      <button
                        key={key}
                        onClick={() => updateSettings({ accent: key })}
                        className="pressable flex flex-col items-center gap-1"
                      >
                        <div
                          style={{
                            background: `linear-gradient(135deg, ${spec.dark}, ${spec.partner})`,
                          }}
                          className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                            active ? "ring-2 ring-offset-2 ring-offset-[var(--surface-low)] ring-[var(--on-bg)]" : ""
                          }`}
                        >
                          {active && <Check className="w-5 h-5 text-white stroke-[3]" />}
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--on-surface-variant)]">
                          {spec.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <RowDivider />
            <SwitchRow
              icon={<Moon className="w-5 h-5" />}
              title="Pure black"
              subtitle="True black backgrounds in dark mode"
              checked={settings.amoled}
              onChange={(v) => updateSettings({ amoled: v })}
            />
          </QtCard>
        </section>

        {/* Downloads */}
        <section>
          <GroupTitle title="Downloads" />
          <QtCard>
            <NavRow
              icon={<Folder className="w-5 h-5" />}
              title="Download folder"
              subtitle={folderShown}
              onClick={pickDownloadFolder}
            />
            <RowDivider />
            <div className="p-4 space-y-4">
              <div>
                <p className="text-sm font-semibold mb-2.5">Downloads at the same time</p>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 6, 8].map((n) => (
                    <QtChip
                      key={n}
                      label={String(n)}
                      selected={settings.maxTasks === n}
                      onClick={() => updateSettings({ maxTasks: n })}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold mb-2.5">Default quality</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    ["ASK", "Ask (720p)"],
                    ["P360", "360p"],
                    ["P720", "720p"],
                    ["P1080", "1080p"],
                    ["BEST", "Best"],
                    ["AUDIO", "Audio"],
                    ["MP3", "MP3"],
                  ].map(([k, label]) => (
                    <QtChip
                      key={k}
                      label={label}
                      selected={settings.defaultQuality === k}
                      onClick={() => updateSettings({ defaultQuality: k })}
                    />
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold mb-2.5 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-[var(--primary)]" /> Speed limit
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    [0, "Unlimited"],
                    [512, "512 KB/s"],
                    [1024, "1 MB/s"],
                    [2048, "2 MB/s"],
                    [5120, "5 MB/s"],
                    [10240, "10 MB/s"],
                  ].map(([kbps, label]) => (
                    <QtChip
                      key={String(kbps)}
                      label={String(label)}
                      selected={settings.speedLimitKbps === Number(kbps)}
                      onClick={() => updateSettings({ speedLimitKbps: Number(kbps) })}
                    />
                  ))}
                </div>
              </div>
            </div>
            <RowDivider />
            <SwitchRow
              icon={<Subtitles className="w-5 h-5" />}
              title="Save captions"
              subtitle="YouTube downloads keep their subtitles beside them (.srt)"
              checked={settings.saveSubtitles}
              onChange={(v) => updateSettings({ saveSubtitles: v })}
            />
          </QtCard>
        </section>

        {/* Discovery & Player */}
        <section>
          <GroupTitle title="Discovery & Player" />
          <QtCard>
            <SwitchRow
              icon={<TrendingUp className="w-5 h-5" />}
              title="Recommended on Home"
              subtitle='Show the "Recommended for you" carousel on the Search tab'
              checked={settings.showTrending}
              onChange={(v) => updateSettings({ showTrending: v })}
            />
            <RowDivider />
            <SwitchRow
              icon={<History className="w-5 h-5" />}
              title="Keep watch history & resume"
              subtitle="Remember playback positions locally on this PC"
              checked={settings.playHistory}
              onChange={(v) => updateSettings({ playHistory: v, resumePlayback: v })}
            />
          </QtCard>
        </section>

        {/* Windows Engine & Tools */}
        <section>
          <GroupTitle title="Windows Engine & Tools" />
          <QtCard>
            <NavRow
              icon={
                installingFfmpeg ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Film className="w-5 h-5" />
                )
              }
              title="FFmpeg"
              subtitle={
                tools?.ffmpegVersion
                  ? `Installed (${tools.ffmpegVersion}) — merges HD video+audio, MP3/FLAC, HLS & cuts`
                  : installingFfmpeg
                  ? "Downloading FFmpeg for Windows…"
                  : "Not found — click to auto-install FFmpeg for Windows (1-click)"
              }
              trailing={
                !tools?.ffmpegVersion && !installingFfmpeg ? (
                  <span className="px-3 py-1 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold shrink-0">
                    Install
                  </span>
                ) : undefined
              }
              onClick={tools?.ffmpegVersion ? () => {} : handleInstallFfmpeg}
            />
            <RowDivider />
            <NavRow
              icon={
                updatingYt ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <RefreshCw className="w-5 h-5" />
                )
              }
              title="yt-dlp"
              subtitle={
                (tools?.ytdlpVersion ? `Version ${tools.ytdlpVersion}` : "Not downloaded yet") +
                (updatingYt ? " · updating…" : " · click to update")
              }
              onClick={handleUpdateYtdlp}
            />
            <RowDivider />
            <NavRow
              icon={<PlayCircle className="w-5 h-5" />}
              title="Built-in GPU Player"
              subtitle="Hardware-accelerated WebView2 HTML5 video & dual-stream audio (no VLC needed)"
              onClick={() => {}}
            />
            <RowDivider />
            <NavRow
              icon={<Cpu className="w-5 h-5" />}
              title="Native Rust Core"
              subtitle={`Tauri v2 · SQLite WAL · Local Range Proxy on 127.0.0.1:${tools?.proxyPort ?? "…"}`}
              onClick={() => {}}
            />
          </QtCard>
        </section>

        {/* About */}
        <section>
          <GroupTitle title="About" />
          <QtCard>
            <NavRow
              icon={<Info className="w-5 h-5" />}
              title="QuickTube for Windows"
              subtitle="Version 2.0.0 · Tauri Native Edition"
              onClick={() => {}}
            />
            <RowDivider />
            <NavRow
              icon={<Globe className="w-5 h-5" />}
              title="Website"
              subtitle="https://edureminder.com"
              onClick={() => openExternal("https://edureminder.com")}
            />
            <RowDivider />
            <NavRow
              icon={<Download className="w-5 h-5" />}
              title="App data folder"
              subtitle={tools?.appDataDir || "%APPDATA%\\QuickTube"}
              onClick={() => tools?.appDataDir && api.showInFolder(tools.appDataDir)}
            />
          </QtCard>
        </section>
      </div>
    </div>
  );
};

const GroupTitle: React.FC<{ title: string }> = ({ title }) => (
  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] px-3 mb-2">
    {title}
  </h2>
);

const RowDivider: React.FC = () => (
  <div className="h-px bg-[var(--outline-variant)]/40 ml-[72px]" />
);

const NavRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  trailing?: React.ReactNode;
  onClick: () => void;
}> = ({ icon, title, subtitle, trailing, onClick }) => (
  <button
    onClick={onClick}
    className="pressable w-full flex items-center gap-3.5 px-4 py-3.5 text-left hover:bg-[var(--surface-high)]/60 transition-colors"
  >
    <IconBadge icon={icon} />
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-[var(--on-surface-variant)] truncate mt-0.5">{subtitle}</p>
    </div>
    {trailing}
  </button>
);

const SwitchRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ icon, title, subtitle, checked, onChange }) => (
  <div
    onClick={() => onChange(!checked)}
    className="pressable w-full flex items-center gap-3.5 px-4 py-3.5 hover:bg-[var(--surface-high)]/60 cursor-pointer transition-colors"
  >
    <IconBadge icon={icon} />
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">{subtitle}</p>
    </div>
    <div
      className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
        checked ? "bg-[var(--primary)]" : "bg-[var(--surface-highest)]"
      }`}
    >
      <div
        className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </div>
  </div>
);
