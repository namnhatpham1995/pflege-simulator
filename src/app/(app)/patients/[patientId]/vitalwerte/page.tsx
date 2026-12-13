import { notFound } from 'next/navigation';
import { VitalwertePanel } from '@/components/vitalwerte-panel';
import { HttpError } from '@/lib/api-error';
import { requirePatientAccess } from '@/server/services/access';
import { listRecentEntries } from '@/server/services/vitals';

export const metadata = {
  title: 'Werte – Pflegedokumentation',
};

export default async function VitalwertePage({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;

  try {
    await requirePatientAccess(patientId);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }

  const recent = await listRecentEntries(patientId);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-ink">Werte</h2>
        <p className="text-sm text-ink-muted">
          Erst eine Kategorie wählen, dann Wert, Tag und Uhrzeit eintragen und ausdrücklich
          speichern. Gespeicherte Einträge lassen sich korrigieren, nicht löschen; jede Fassung
          bleibt mit der Angabe im Verlauf, ob Lehrkraft oder Schüler:in sie geändert hat.
        </p>
      </div>

      <VitalwertePanel patientId={patientId} recent={recent} />
    </section>
  );
}
