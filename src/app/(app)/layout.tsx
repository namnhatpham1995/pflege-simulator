import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LogoutButton } from '@/components/logout-button';
import type { Actor } from '@/lib/types';
import { requireActor } from '@/server/auth/session';
import { hasClassAccess } from '@/server/auth/class-access';
import { isClassPasswordSet } from '@/server/services/class-access';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let actor: Actor | null = null;
  try {
    actor = await requireActor();
  } catch {
    actor = null;
  }
  const isTeacher = actor?.type === 'teacher';

  // With a class password set, only a signed-in person or a browser that typed
  // it may use the app. Without one, Start stays open as before.
  if (actor?.type !== 'teacher' && (await isClassPasswordSet())) {
    if (!actor && !(await hasClassAccess())) redirect('/start');
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <Link
              href="/"
              className="text-xs font-semibold uppercase tracking-wide text-accent hover:underline"
            >
              Pflegedokumentation – Simulation
            </Link>
            <p className="text-sm font-medium text-ink">
              {actor ? actor.displayName : 'Anonymer Übungsbetrieb'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/patients" className="text-sm text-ink-muted hover:text-ink">
              Patienten
            </Link>
            {isTeacher ? (
              <>
                <Link href="/teacher" className="text-sm text-ink-muted hover:text-ink">
                  Lehrkraft-Konsole
                </Link>
                <LogoutButton />
              </>
            ) : actor ? (
              <LogoutButton />
            ) : (
              <Link href="/login" className="text-sm text-ink-muted hover:text-ink">
                Anmeldung
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
