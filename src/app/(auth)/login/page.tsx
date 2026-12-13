import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import type { Actor } from '@/lib/types';
import { requireActor } from '@/server/auth/session';

export const metadata = {
  title: 'Anmeldung – Pflegedokumentation',
};

export default async function LoginPage() {
  let actor: Actor | null = null;
  try {
    actor = await requireActor();
  } catch {
    actor = null;
  }
  if (actor) {
    redirect(actor.type === 'teacher' ? '/teacher' : `/patients/${actor.patientId}/dashboard`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">
          Pflegedokumentation – Simulation
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-ink">Anmeldung</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Die Lehrkraft meldet sich mit ihrem Passwort an. Hat ein Patient ein eigenes Passwort,
          öffnet er sich nach der Eingabe dieses Passworts. Studierende kommen über{' '}
          <strong>Start</strong> mit dem Klassen-Passwort hinein.
        </p>
      </div>
      <div className="rounded-lg border border-line bg-surface p-5 shadow-panel">
        <LoginForm />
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
