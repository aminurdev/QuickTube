import React, { useState } from "react";
import { open as openFolderDialog } from "@tauri-apps/plugin-dialog";
import {
  Binoculars,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Loader2,
  Music,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import { api } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import type { ThemeMode } from "../../types";
import {
  AFTER_DOWNLOAD_OPTIONS,
  AUDIO_BITRATE_OPTIONS,
  AUDIO_FORMAT_OPTIONS,
  isTauriRuntime,
  SPEED_LIMIT_PRESETS,
  VIDEO_FORMAT_OPTIONS,
  VIDEO_QUALITY_OPTIONS,
} from "../../utils/mediahuman";

type PrefTab = "general" | "download" | "video" | "audio" | "tracking" | "engine";

const TABS: { id: PrefTab; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <Settings className="w-4 h-4" /> },
  { id: "download", label: "Download", icon: <Download className="w-4 h-4" /> },
  { id: "video", label: "Video output", icon: <Film className="w-4 h-4" /> },
  { id: "audio", label: "Audio output", icon: <Music className="w-4 h-4" /> },
  { id: "tracking", label: "Tracking", icon: <Binoculars className="w-4 h-4" /> },
  { id: "engine", label: "Network & Engine", icon: <Cpu className="w-4 h-4" /> },
];

export const PreferencesModal: React.FC<{ initialTab?: string }> = ({ initialTab }) => {
  const { settings, updateSettings, tools, refreshTools, showToast, setModal } = useDownloader();
  const [tab, setTab] = useState<PrefTab>(
    (["general", "download", "video", "audio", "tracking", "engine"].includes(initialTab || "")
      ? (initialTab as PrefTab)
      : "general"),
  );
  const [updatingYtdlp, setUpdatingYtdlp] = useState(false);
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);

  const pickFolder = async (field: "downloadDir" | "audioDownloadDir") => {
    if (!isTauriRuntime()) {
      showToast("Folder picker is available in the desktop app");
      return;
    }
    try {
      const picked = await openFolderDialog({
        directory: true,
        multiple: false,
        defaultPath:
          field === "downloadDir"
            ? settings.downloadDir || tools?.defaultDownloadDir
            : settings.audioDownloadDir || tools?.defaultAudioDownloadDir,
      });
      if (picked && typeof picked === "string") {
        await updateSettings({ [field]: picked });
        showToast("Download folder updated", "success");
      }
    } catch {
      // cancelled
    }
  };

  const handleUpdateYtdlp = async () => {
    if (updatingYtdlp || !isTauriRuntime()) return;
    setUpdatingYtdlp(true);
    try {
      const ver = await api.updateYtdlp();
      await refreshTools();
      showToast(`yt-dlp updated to ${ver}`, "success");
    } catch (e: unknown) {
      showToast(`Update failed: ${String(e)}`, "error", 4000);
    } finally {
      setUpdatingYtdlp(false);
    }
  };

  const handleInstallFfmpeg = async () => {
    if (installingFfmpeg || !isTauriRuntime()) return;
    setInstallingFfmpeg(true);
    try {
      const ver = await api.installFfmpeg();
      await refreshTools();
      showToast(`FFmpeg installed (${ver})`, "success");
    } catch (e: unknown) {
      showToast(`Install failed: ${String(e)}`, "error", 4000);
    } finally {
      setInstallingFfmpeg(false);
    }
  };

  const insertToken = (field: "videoFilenameTemplate" | "audioFilenameTemplate", token: string) => {
    const cur = settings[field] || "";
    const sep = cur && !cur.endsWith(" ") && !cur.endsWith("-") ? " - " : "";
    updateSettings({ [field]: `${cur}${sep}${token}` });
  };

  const previewVideoName = (settings.videoFilenameTemplate || "{Title}")
    .replace(/\{Title\}/gi, "Cinematic 4K Nature Documentary")
    .replace(/\{Uploader\}/gi, "EarthVisuals")
    .replace(/\{Quality\}/gi, "2160p")
    .replace(/\{Number\}/gi, "01")
    .replace(/\{PlaylistTitle\}/gi, "Nature 4K")
    .replace(/\{DownloadDate\}/gi, new Date().toISOString().slice(0, 10));

  const previewAudioName = (settings.audioFilenameTemplate || "{Artist} - {Title}")
    .replace(/\{Artist\}/gi, "Daft Punk")
    .replace(/\{Title\}/gi, "Instant Crush")
    .replace(/\{Album\}/gi, "Random Access Memories")
    .replace(/\{Year\}/gi, "2013")
    .replace(/\{Number\}/gi, "05")
    .replace(/\{PlaylistTitle\}/gi, "Favorites");

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[680px] h-[500px] max-h-[86vh] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Title bar */}
        <div className="px-4 py-2.5 border-b border-[var(--mh-row-border)] flex items-center justify-between bg-[var(--mh-modal-sidebar)] shrink-0">
          <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">Preferences</h3>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* MediaHuman Top Icon Tabs (classic desktop Preferences strip) */}
        <div className="px-3 py-1.5 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[var(--mh-accent)] text-white shadow-2xs"
                    : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--surface-high)]"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "general" && (
            <>
              <FieldRow label="Appearance">
                <div className="flex gap-1.5">
                  {(
                    [
                      ["SYSTEM", "System"],
                      ["LIGHT", "Light"],
                      ["DARK", "Dark"],
                    ] as [ThemeMode, string][]
                  ).map(([m, label]) => (
                    <ChoiceChip
                      key={m}
                      label={label}
                      active={settings.themeMode === m}
                      onClick={() => updateSettings({ themeMode: m })}
                    />
                  ))}
                </div>
              </FieldRow>

              <CheckboxRow
                label="Auto add links from clipboard"
                hint="Monitors your clipboard and automatically adds supported video links to the list."
                checked={settings.autoPasteClipboard}
                onChange={(v) => updateSettings({ autoPasteClipboard: v })}
              />
              <CheckboxRow
                label="Automatically start downloading"
                hint="Starts downloading videos immediately as soon as links are pasted or added."
                checked={settings.autoDownload}
                onChange={(v) => updateSettings({ autoDownload: v })}
              />
              <CheckboxRow
                label="Check for previously downloaded files (Exists tab)"
                hint="Skips videos already in your download history and groups them under the Exists tab."
                checked={settings.skipExisting}
                onChange={(v) => updateSettings({ skipExisting: v })}
              />
              <CheckboxRow
                label="Show filter panel above download list"
                hint="Displays All, Waiting, Downloading, Completed, Exists, and Failed filter tabs."
                checked={settings.showFilterPanel}
                onChange={(v) => updateSettings({ showFilterPanel: v })}
              />

              <FieldRow label="When all downloads are finished">
                <select
                  value={settings.afterDownloadAction}
                  onChange={(e) => updateSettings({ afterDownloadAction: e.target.value })}
                  className="h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12.5px] text-[var(--mh-text)] outline-none focus:border-[var(--mh-accent)]"
                >
                  {AFTER_DOWNLOAD_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldRow>
            </>
          )}

          {tab === "download" && (
            <>
              <FieldRow label="Video download folder">
                <div className="flex items-center gap-1.5 flex-1 max-w-[380px]">
                  <input
                    type="text"
                    readOnly
                    value={settings.downloadDir || tools?.defaultDownloadDir || "Videos/QuickTube"}
                    className="flex-1 h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12px] text-[var(--mh-text)] truncate outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => pickFolder("downloadDir")}
                    className="mh-pill-btn h-[30px] px-2.5 rounded-md text-[12px] font-medium flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Browse…
                  </button>
                </div>
              </FieldRow>

              <FieldRow label="Audio download folder">
                <div className="flex items-center gap-1.5 flex-1 max-w-[380px]">
                  <input
                    type="text"
                    readOnly
                    value={
                      settings.audioDownloadDir ||
                      tools?.defaultAudioDownloadDir ||
                      "Music/QuickTube"
                    }
                    className="flex-1 h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12px] text-[var(--mh-text)] truncate outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => pickFolder("audioDownloadDir")}
                    className="mh-pill-btn h-[30px] px-2.5 rounded-md text-[12px] font-medium flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Browse…
                  </button>
                </div>
              </FieldRow>

              <FieldRow label="Simultaneous downloads">
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 6, 8].map((n) => (
                    <ChoiceChip
                      key={n}
                      label={String(n)}
                      active={settings.maxTasks === n}
                      onClick={() => updateSettings({ maxTasks: n })}
                    />
                  ))}
                </div>
              </FieldRow>

              <div className="space-y-2 pt-1">
                <CheckboxRow
                  label="Limit download speed"
                  hint="Toggle anytime using the snail icon in the status bar."
                  checked={settings.speedLimitEnabled}
                  onChange={(v) => updateSettings({ speedLimitEnabled: v })}
                />
                <div className="pl-6 flex flex-wrap items-center gap-1.5">
                  {SPEED_LIMIT_PRESETS.map((p) => (
                    <ChoiceChip
                      key={p.kbps}
                      label={p.label}
                      active={settings.speedLimitKbps === p.kbps}
                      onClick={() =>
                        updateSettings({ speedLimitKbps: p.kbps, speedLimitEnabled: true })
                      }
                    />
                  ))}
                </div>
              </div>

              <CheckboxRow
                label="Place in subfolder named as playlist title"
                hint="Organizes playlists and split video chapters into their own dedicated subfolder."
                checked={settings.playlistSubfolder}
                onChange={(v) => updateSettings({ playlistSubfolder: v })}
              />

              <CheckboxRow
                label="Download subtitles alongside videos (.srt)"
                hint="Automatically saves matching English or primary captions next to downloaded videos."
                checked={settings.saveSubtitles}
                onChange={(v) => updateSettings({ saveSubtitles: v })}
              />
            </>
          )}

          {tab === "video" && (
            <>
              <FieldRow label="Default video format">
                <select
                  value={settings.videoOutputFormat}
                  onChange={(e) => updateSettings({ videoOutputFormat: e.target.value })}
                  className="h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12.5px] text-[var(--mh-text)] outline-none focus:border-[var(--mh-accent)]"
                >
                  {VIDEO_FORMAT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <FieldRow label="Default video quality">
                <select
                  value={settings.videoQuality}
                  onChange={(e) => updateSettings({ videoQuality: e.target.value })}
                  className="h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12.5px] text-[var(--mh-text)] outline-none focus:border-[var(--mh-accent)]"
                >
                  {VIDEO_QUALITY_OPTIONS.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-[var(--mh-text)] block">
                  Filename template
                </label>
                <input
                  type="text"
                  value={settings.videoFilenameTemplate}
                  onChange={(e) => updateSettings({ videoFilenameTemplate: e.target.value })}
                  className="w-full h-[32px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] text-[var(--mh-text)] outline-none font-mono"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {["{Title}", "{Uploader}", "{Quality}", "{Number}", "{PlaylistTitle}", "{DownloadDate}"].map(
                    (tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => insertToken("videoFilenameTemplate", tok)}
                        className="px-2 py-0.5 rounded bg-[var(--surface)] hover:bg-[var(--surface-high)] text-[11px] font-mono text-[var(--mh-accent)] cursor-pointer"
                      >
                        +{tok}
                      </button>
                    ),
                  )}
                </div>
                <p className="text-[11.5px] text-[var(--mh-text-muted)]">
                  Preview:{" "}
                  <span className="font-mono text-[var(--mh-text)]">
                    {settings.addTrackNumber ? `01 - ${previewVideoName}` : previewVideoName}.mp4
                  </span>
                </p>
              </div>

              <CheckboxRow
                label="Add number to filename for playlists & chapters"
                hint='Prepends track numbers (e.g. "01 - Introduction.mp4") so files stay in order.'
                checked={settings.addTrackNumber}
                onChange={(v) => updateSettings({ addTrackNumber: v })}
              />
            </>
          )}

          {tab === "audio" && (
            <>
              <FieldRow label="Default audio format">
                <select
                  value={settings.audioOutputFormat}
                  onChange={(e) => updateSettings({ audioOutputFormat: e.target.value })}
                  className="h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12.5px] text-[var(--mh-text)] outline-none focus:border-[var(--mh-accent)]"
                >
                  {AUDIO_FORMAT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </FieldRow>

              <FieldRow label="Audio bitrate">
                <div className="flex gap-1.5">
                  {AUDIO_BITRATE_OPTIONS.map((kbps) => (
                    <ChoiceChip
                      key={kbps}
                      label={`${kbps} kbps`}
                      active={settings.audioBitrate === kbps}
                      onClick={() => updateSettings({ audioBitrate: kbps })}
                    />
                  ))}
                </div>
              </FieldRow>

              <div className="space-y-1.5">
                <label className="text-[12.5px] font-medium text-[var(--mh-text)] block">
                  Audio filename template
                </label>
                <input
                  type="text"
                  value={settings.audioFilenameTemplate}
                  onChange={(e) => updateSettings({ audioFilenameTemplate: e.target.value })}
                  className="w-full h-[32px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] text-[var(--mh-text)] outline-none font-mono"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {["{Artist}", "{Title}", "{Album}", "{Year}", "{Number}", "{PlaylistTitle}"].map(
                    (tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => insertToken("audioFilenameTemplate", tok)}
                        className="px-2 py-0.5 rounded bg-[var(--surface)] hover:bg-[var(--surface-high)] text-[11px] font-mono text-[var(--mh-accent)] cursor-pointer"
                      >
                        +{tok}
                      </button>
                    ),
                  )}
                </div>
                <p className="text-[11.5px] text-[var(--mh-text-muted)]">
                  Preview:{" "}
                  <span className="font-mono text-[var(--mh-text)]">
                    {settings.addTrackNumber ? `05 - ${previewAudioName}` : previewAudioName}.
                    {(settings.audioOutputFormat || "mp3").toLowerCase()}
                  </span>
                </p>
              </div>

              <CheckboxRow
                label="Add track number to filename"
                hint="Keeps music albums and chapter-split tracks ordered automatically."
                checked={settings.addTrackNumber}
                onChange={(v) => updateSettings({ addTrackNumber: v })}
              />
            </>
          )}

          {tab === "tracking" && (
            <>
              <FieldRow label="Default check interval">
                <select
                  value={settings.trackingIntervalMin}
                  onChange={(e) =>
                    updateSettings({ trackingIntervalMin: parseInt(e.target.value, 10) || 60 })
                  }
                  className="h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] text-[12.5px] text-[var(--mh-text)] outline-none focus:border-[var(--mh-accent)]"
                >
                  <option value={15}>Every 15 minutes</option>
                  <option value={30}>Every 30 minutes</option>
                  <option value={60}>Every hour</option>
                  <option value={360}>Every 6 hours</option>
                  <option value={1440}>Once a day</option>
                </select>
              </FieldRow>

              <CheckboxRow
                label="Automatically add new videos from tracked sources"
                hint="When new uploads are detected, add them directly to the download list."
                checked={settings.trackingAutoAdd}
                onChange={(v) => updateSettings({ trackingAutoAdd: v })}
              />

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setModal({ type: "tracking" })}
                  className="mh-pill-btn h-[32px] px-3.5 rounded-lg text-[12.5px] font-semibold text-[var(--mh-accent)] flex items-center gap-2"
                >
                  <Binoculars className="w-4 h-4" />
                  Open Tracking manager…
                </button>
              </div>
            </>
          )}

          {tab === "engine" && (
            <>
              <div className="rounded-lg border border-[var(--mh-row-border)] divide-y divide-[var(--mh-row-border)]">
                <div className="p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-[var(--mh-text)]">yt-dlp extractor</p>
                    <p className="text-[11.5px] text-[var(--mh-text-muted)]">
                      {tools?.ytdlpVersion
                        ? `Installed · v${tools.ytdlpVersion}`
                        : "Not detected yet (downloads automatically on first link)"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleUpdateYtdlp}
                    disabled={updatingYtdlp}
                    className="mh-pill-btn h-[30px] px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5"
                  >
                    {updatingYtdlp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Update yt-dlp
                  </button>
                </div>

                <div className="p-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-[var(--mh-text)]">FFmpeg processor</p>
                    <p className="text-[11.5px] text-[var(--mh-text-muted)]">
                      {tools?.ffmpegVersion
                        ? `Installed · ${tools.ffmpegVersion}`
                        : "Used for HD/4K merging, MP3/FLAC conversion & chapter splitting"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleInstallFfmpeg}
                    disabled={installingFfmpeg}
                    className="mh-pill-btn h-[30px] px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5"
                  >
                    {installingFfmpeg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {tools?.ffmpegVersion ? "Reinstall" : "Install FFmpeg"}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="text-[12.5px] font-medium text-[var(--mh-text)] block">
                  HTTP / SOCKS5 Proxy (optional)
                </label>
                <input
                  type="text"
                  value={settings.proxyUrl}
                  onChange={(e) => updateSettings({ proxyUrl: e.target.value })}
                  placeholder="http://127.0.0.1:8080 or socks5://127.0.0.1:1080"
                  className="w-full h-[32px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] text-[var(--mh-text)] outline-none font-mono"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between shrink-0">
          <span className="text-[11.5px] text-[var(--mh-text-subtle)]">
            Changes are saved automatically
          </span>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="h-[30px] px-5 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const FieldRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-4">
    <span className="text-[12.5px] font-medium text-[var(--mh-text)] shrink-0">{label}</span>
    <div className="flex items-center justify-end flex-1 min-w-0">{children}</div>
  </div>
);

const CheckboxRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-start gap-2.5 cursor-pointer">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 w-4 h-4 accent-[var(--mh-accent)] rounded cursor-pointer shrink-0"
    />
    <div className="min-w-0">
      <p className="text-[12.5px] font-medium text-[var(--mh-text)] leading-snug">{label}</p>
      {hint && <p className="text-[11.5px] text-[var(--mh-text-muted)] mt-0.5">{hint}</p>}
    </div>
  </label>
);

const ChoiceChip: React.FC<{ label: string; active: boolean; onClick: () => void }> = ({
  label,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-[26px] px-2.5 rounded-md text-[12px] font-semibold transition-colors cursor-pointer ${
      active
        ? "bg-[var(--mh-accent)] text-white"
        : "bg-[var(--surface)] text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--surface-high)]"
    }`}
  >
    {label}
  </button>
);
