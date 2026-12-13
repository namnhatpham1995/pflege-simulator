import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ClassAccessForm } from '@/components/class-access-form';
import { hasClassAccess } from '@/server/auth/class-access';
import { isClassPasswordSet } from '@/server/services/class-access';

export const metadata = {
  title: 'Start – Pflegedokumentation',
};

export const dynamic = 'force-dynamic';

/**
 * The way in for students. Without a class password Start stays open, as
 * before; with one, this page asks for it once per browser.
 */
export default async function StartPage() {
  if (!(await isClassPasswordSet())) redirect('/patients');
  if (await hasClassAccess()) redirect('/patients');

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">
          Pflegedokumentation – Simulation
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-ink">Start</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Bitte das Klassen-Passwort eingeben. Die Lehrkraft gibt es an die Klasse weiter.
        </p>
      </div>
      <div className="rounded-lg border border-line bg-surface p-5 shadow-panel">
        <ClassAccessForm />
      </div>
      <Link
        href="/"
        className="inline-flex h-11 w-fit items-center rounded-md border border-line px-5 text-sm font-semibold text-ink hover:bg-surface"
      >
        ← Zurück zur Startseite
      </Link>
    </main>
  );
}
