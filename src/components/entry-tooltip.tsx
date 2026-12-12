'use client';

import { cn } from '@/lib/cn';

export interface EntryTooltipData {
  /** Date and time of the save, e.g. "12.12.2026 20:57". */
  when: string;
  /** The values with label and unit, e.g. "Blutdruck systolisch: 123 mmHg · …". */
  details: string;
  handzeichen: string | null;
}

export interface EntryTooltipProps {
  data: EntryTooltipData;
  id?: string;
  className?: string;
}

/** The same three lines in the table and at a chart point. */
export function EntryTooltip({ data, id, className }: EntryTooltipProps) {
  return (
    <span
      role="tooltip"
      id={id}
      className={cn(
        'rounded border border-line bg-surface px-2 py-1 text-xs text-ink shadow-panel',
        className,
      )}
    >
      <span className="block font-medium">{data.when}</span>
      <span className="block">{data.details}</span>
      {data.handzeichen ? (
        <span className="block text-ink-muted">Handzeichen: {data.handzeichen}</span>
      ) : null}
    </span>
  );
}
