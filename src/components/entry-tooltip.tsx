'use client';

import { ActorTag } from '@/components/actor-tag';
import { cn } from '@/lib/cn';
import type { EntrySummary } from '@/lib/vitals';

export interface EntryTooltipProps {
  data: EntrySummary;
  id?: string;
  className?: string;
}

/**
 * The same lines as a row in "Letzte Einträge": when the value belongs to, the
 * values with unit, the Handzeichen, when it was recorded, how many versions
 * exist and who saved the newest one.
 */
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
      <span className="block text-ink-muted">
        Erfasst: {data.recordedAt} · {data.version} {data.version === 1 ? 'Fassung' : 'Fassungen'}
      </span>
      {data.lastChangedAt && data.lastChangedBy ? (
        <span className="block text-ink-muted">
          Geändert: {data.lastChangedAt} <ActorTag actor={data.lastChangedBy} />
        </span>
      ) : null}
    </span>
  );
}
