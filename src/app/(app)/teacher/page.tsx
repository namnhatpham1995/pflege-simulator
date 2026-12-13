import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ResetClassDataButton } from '@/components/reset-class-data-button';
import { ClassPasswordCard } from '@/components/class-password-card';
import { StudentPasswordDialog } from '@/components/student-password-dialog';
import { formatDe } from '@/lib/date';
import { patientLabel } from '@/lib/patients';
import { requireActor } from '@/server/auth/session';
import { listPatients } from '@/server/services/patients';
import { isClassPasswordSet } from '@/server/services/class-access';
import { listStudentPasswordStates } from '@/server/services/student-access';
import type { Actor } from '@/lib/types';

export const metadata = {
  title: 'Lehrkraft-Konsole – Pflegedokumentation',
};

export const dynamic = 'force-dynamic';

export default async function TeacherPage() {
  let actor: Actor | null = null;
  try {
    actor = await requireActor();
  } catch {
    actor = null;
  }
  if (!actor) redirect('/login');
  if (actor.type !== 'teacher') notFound();

  const [patients, passwordStates, classPasswordSet] = await Promise.all([
    listPatients(),
    listStudentPasswordStates(),
    isClassPasswordSet(),
  ]);

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Lehrkraft-Konsole</h1>
        <p className="text-sm text-ink-muted">
          Zugriff auf alle fiktiven Patienten. Die Lehrkraft korrigiert Messwerte, legt
          Schüler-Passwörter an und bearbeitet Namen und Geburtsdaten. Pflegeberichte liest sie nur.
        </p>
      </div>

      <ClassPasswordCard isSet={classPasswordSet} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {patients.map((patient) => (
          <div
            key={patient.id}
            className="rounded-lg border border-line bg-surface p-3 shadow-panel"
          >
            <p className="text-sm font-medium text-ink">{patientLabel(patient)}</p>
            <p className="text-xs text-ink-muted">
              {patient.dateOfBirth
                ? `Geburtsdatum: ${formatDe(patient.dateOfBirth)}`
                : 'Geburtsdatum nicht angegeben'}
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <Link href={`/patients/${patient.id}/dashboard`} className="text-accent hover:underline">
                Dashboard ansehen
              </Link>
              <Link
                href={`/patients/${patient.id}/pflegebericht`}
                className="text-accent hover:underline"
              >
                Pflegeberichte ansehen
              </Link>
            </div>
            <div className="mt-3 space-y-1">
              <p className="text-xs text-ink-muted">
                {passwordStates[patient.id]
                  ? 'Schüler-Passwort: gesetzt'
                  : 'Schüler-Passwort: noch nicht angelegt'}
              </p>
              <StudentPasswordDialog
                patientId={patient.id}
                patientName={patient.displayName}
                hasPassword={passwordStates[patient.id] ?? false}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-danger bg-surface p-4 shadow-panel">
        <h2 className="text-sm font-semibold text-ink">Klassendaten zurücksetzen</h2>
        <p className="mb-2 text-xs text-ink-muted">
          Löscht Messwerte, Pflegeberichte, frühere Fassungen und das Protokoll. Patienten mit
          ihren Namen und Geburtsdaten bleiben erhalten. Am Semesterende gedacht.
        </p>
        <ResetClassDataButton />
      </div>
    </section>
  );
}
