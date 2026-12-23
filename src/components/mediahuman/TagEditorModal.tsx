import React, { useState } from "react";
import { Image as ImageIcon, Tag, X } from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";
import { applyFilenameTemplate } from "../../utils/mediahuman";

export const TagEditorModal: React.FC<{ uid: string }> = ({ uid }) => {
  const { items, settings, updateItemMeta, setModal } = useDownloader();
  const item = items.find((i) => i.uid === uid);

  const [title, setTitle] = useState(item?.title || "");
  const [artist, setArtist] = useState(item?.artist || "");
  const [album, setAlbum] = useState(item?.album || "");
  const [year, setYear] = useState(item?.year || "");
  const [trackNumber, setTrackNumber] = useState(
    item?.trackNumber != null ? String(item.trackNumber) : "",
  );
  const [thumbnail, setThumbnail] = useState(item?.thumbnail || "");

  if (!item) return null;

  const previewFilename = applyFilenameTemplate(
    {
      ...item,
      title,
      artist,
      album,
      year,
      trackNumber: trackNumber ? parseInt(trackNumber, 10) || null : null,
    },
    settings,
    item.qualityLabel || "",
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateItemMeta(uid, {
      title: title.trim() || item.title,
      artist: artist.trim(),
      album: album.trim(),
      year: year.trim(),
      trackNumber: trackNumber.trim() ? parseInt(trackNumber, 10) || null : null,
      thumbnail: thumbnail.trim() || null,
    });
    setModal(null);
  };

  return (
    <div
      onClick={() => setModal(null)}
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="mh-pop-in w-full max-w-[480px] rounded-xl bg-[var(--mh-modal-bg)] border border-[var(--mh-menu-border)] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[var(--mh-accent)]" />
            <h3 className="text-[13.5px] font-semibold text-[var(--mh-text)]">
              Edit Tags &amp; Cover Art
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
          {/* Cover preview + URL */}
          <div className="flex items-center gap-3">
            <div className="w-[104px] h-[60px] rounded-md overflow-hidden bg-[var(--surface-high)] border border-[var(--mh-row-border)] shrink-0 flex items-center justify-center">
              {thumbnail ? (
                <img src={thumbnail} alt="" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-5 h-5 text-[var(--mh-text-subtle)]" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
                Cover image URL
              </label>
              <input
                type="text"
                value={thumbnail}
                onChange={(e) => setThumbnail(e.target.value)}
                placeholder="https://…"
                className="w-full h-[28px] px-2 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12px] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
                Artist
              </label>
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] outline-none"
              />
            </div>
            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
                Album
              </label>
              <input
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                className="w-full h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
                Year
              </label>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2026"
                className="w-full h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] outline-none"
              />
            </div>
            <div>
              <label className="text-[11.5px] font-medium text-[var(--mh-text-muted)] block mb-1">
                Track #
              </label>
              <input
                type="number"
                min={1}
                value={trackNumber}
                onChange={(e) => setTrackNumber(e.target.value)}
                placeholder="1"
                className="w-full h-[30px] px-2.5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)] focus:border-[var(--mh-accent)] text-[12.5px] outline-none"
              />
            </div>
          </div>

          <div className="px-2.5 py-1.5 rounded-md bg-[var(--mh-filter-bg)] border border-[var(--mh-row-border)] text-[11.5px] text-[var(--mh-text-muted)] truncate">
            Output file:{" "}
            <span className="font-mono text-[var(--mh-text)]">{previewFilename}</span>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--mh-row-border)] bg-[var(--mh-modal-sidebar)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setModal(null)}
            className="mh-pill-btn h-[30px] px-3.5 rounded-lg text-[12.5px] font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-[30px] px-4 rounded-lg bg-[var(--mh-accent)] hover:bg-[var(--mh-accent-hover)] text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Save tags
          </button>
        </div>
      </form>
    </div>
  );
};
