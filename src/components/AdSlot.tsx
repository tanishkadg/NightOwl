import React from 'react';

interface AdSlotProps {
  slotLabel?: string;
}

export const AdSlot: React.FC<AdSlotProps> = ({ slotLabel = 'Study Sponsor Slot' }) => {
  return (
    <aside
      aria-label="Sponsor slot"
      className="no-print rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[var(--text-muted)]"
    >
      <div>
        <span className="font-medium text-[var(--text-secondary)]">{slotLabel}</span>
        <span className="mx-2" aria-hidden="true">·</span>
        <span>Non-intrusive placement keeping NightOwl 100% free for students</span>
      </div>
      <span className="font-mono-nums text-[11px]">728×90 / Responsive</span>
    </aside>
  );
};
