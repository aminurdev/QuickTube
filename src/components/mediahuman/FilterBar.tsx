import React from "react";
import { Search, X } from "lucide-react";
import { useDownloader } from "../../state/DownloaderContext";
import type { QueueFilterTab } from "../../types";

const TABS: { id: QueueFilterTab; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "WAITING", label: "Waiting" },
  { id: "DOWNLOADING", label: "Downloading" },
  { id: "COMPLETED", label: "Completed" },
  { id: "EXISTS", label: "Exists" },
  { id: "FAILED", label: "Failed" },
];

export const FilterBar: React.FC = () => {
  const { settings, filterTab, setFilterTab, counts, searchFilter, setSearchFilter } =
    useDownloader();

  if (!settings.showFilterPanel || counts.ALL === 0) return null;

  return (
    <div className="shrink-0 h-[34px] px-3 bg-[var(--mh-filter-bg)] border-b border-[var(--mh-row-border)] flex items-center justify-between gap-2 select-none">
      {/* Filter tabs */}
      <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
        {TABS.map((tab) => {
          const active = filterTab === tab.id;
          const count = counts[tab.id];
          const isAlert =
            (tab.id === "FAILED" && count > 0) || (tab.id === "EXISTS" && count > 0);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`h-[24px] px-2.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-[var(--mh-accent)] text-white shadow-xs"
                  : "text-[var(--mh-text-muted)] hover:text-[var(--mh-text)] hover:bg-[var(--mh-row-hover)]"
              }`}
            >
              <span>{tab.label}</span>
              {count > 0 && (
                <span
                  className={`px-1.5 py-0 rounded-full text-[10.5px] font-semibold leading-[16px] ${
                    active
                      ? "bg-white/25 text-white"
                      : tab.id === "FAILED"
                      ? "bg-[var(--mh-danger)]/15 text-[var(--mh-danger)]"
                      : tab.id === "EXISTS"
                      ? "bg-[var(--mh-warning)]/15 text-[var(--mh-warning)]"
                      : isAlert
                      ? "bg-[var(--mh-accent-soft)] text-[var(--mh-accent)]"
                      : "bg-[var(--surface-high)] text-[var(--mh-text-muted)]"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Compact inline filter search */}
      <div className="relative w-[170px] shrink-0 hidden sm:flex items-center">
        <Search className="w-3 h-3 text-[var(--mh-text-subtle)] absolute left-2 pointer-events-none" />
        <input
          type="text"
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="Filter list…"
          className="w-full h-[22px] pl-6 pr-5 rounded-md bg-[var(--mh-input-bg)] border border-[var(--mh-pill-border)]/70 focus:border-[var(--mh-accent)] text-[11.5px] outline-none text-[var(--mh-text)] placeholder:text-[var(--mh-text-subtle)]"
        />
        {searchFilter && (
          <button
            type="button"
            onClick={() => setSearchFilter("")}
            className="absolute right-1.5 text-[var(--mh-text-subtle)] hover:text-[var(--mh-text)] cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
};
