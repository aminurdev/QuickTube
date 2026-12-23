import React, { useMemo, useState } from "react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { ClipboardPaste, FileText, ListPlus, X } from "lucide-react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { api, extractUrls } from "../../api";
import { useDownloader } from "../../state/DownloaderContext";
import { isTauriRuntime } from "../../utils/mediahuman";

export const MultipleLinksModal: React.FC = () => {
  const { addUrls, showToast, setModal } = useDownloader();
  const [text, setText] = useState("");
  const [expandPlaylists, setExpandPlaylists] = useState(true);

  const detected = useMemo(() => extractUrls(text), [text]);

  const handlePaste = async () => {
    try {
      const clip = isTauriRuntime()
        ? (await readText()) || ""
        : (await navigator.clipboard?.readText()) || "";
      if (clip) {
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${clip}` : clip));
      }
    } catch {
      // ignore
    }
  };

  const handleImportTxt = async () => {
    if (!isTauriRuntime()) {
      showToast("File import is available in the desktop app");
      return;
    }
    try {
      const file = await openFileDialog({
        multiple: false,
        filters: [{ name: "Text files", extensions: ["txt", "csv", "m3u"] }],
      });
      if (file && typeof file === "string") {
        const content = await api.readTextFile(file);
        setText((prev) => (prev.trim() ? `${prev.trim()}\n${content}` : content));
      }
    } catch {
      // cancelled
    }
  };

  const handleAdd = async () => {
    if (!detected.length) return;
    setModal(null);
    await addUrls(detected, { expandPlaylist: expandPlaylists });
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[520px] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListPlus className="w-4 h-4 text-[var(--mh-accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">
              Add multiple links
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-high)] text-[var(--mh-text-muted)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] text-[var(--mh-text-muted)]">
              Paste one URL per line (or any text containing video/playlist links):
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePaste}
                className="mh-pill-btn h-[26px] px-2 rounded-md text-[11.5px] font-medium flex items-center gap-1"
              >
                <ClipboardPaste className="w-3 h-3" />
                Paste
              </button>
              <button
                type="button"
                onClick={handleImportTxt}
                className="mh-pill-btn h-[26px] px-2 rounded-md text-[11.5px] font-medium flex items-center gap-1"
              >
                <FileText className="w-3 h-3" />
                Load .txt…
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"https://www.youtube.com/watch?v=...\nhttps://www.youtube.com/playlist?list=..."}
            className="w-full p-2.5 rounded-lg bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12px] font-mono text-[var(--mh-text)] outline-none resize-none"
          />

          <label className="flex items-center gap-2 text-[12px] text-[var(--mh-text)] cursor-pointer">
            <input
              type="checkbox"
              checked={expandPlaylists}
              onChange={(e) => setExpandPlaylists(e.target.checked)}
              className="accent-[var(--mh-accent)]"
            />
            <span>Expand playlist links into individual videos</span>
          </label>
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <span className="text-[12px] text-[var(--mh-text-muted)]">
            {detected.length > 0
              ? `${detected.length} unique link${detected.length === 1 ? "" : "s"} detected`
              : "No links detected yet"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal(null)}
              className="mh-pill-btn h-[30px] px-3.5 rounded-lg text-[12.5px] font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!detected.length}
              onClick={handleAdd}
              className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              Add {detected.length > 0 ? `(${detected.length})` : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
