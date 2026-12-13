import { cn } from '@/lib/cn';
import type { ActorType } from '@/lib/types';

/** Says plainly whether a saved version came from the teacher or a student. */
export function ActorTag({ actor, className }: { actor: ActorType; className?: string }) {
  return (
    <span
      data-actor-tag={actor}
      className={cn(
        'rounded px-1.5 py-0.5 text-[11px] font-medium',
        actor === 'teacher'
          ? 'bg-accent-soft text-accent'
          : 'bg-surface-muted text-ink-muted',
        className,
      )}
    >
      {actor === 'teacher' ? 'Lehrkraft' : 'Schüler:in'}
    </span>
  );
}
