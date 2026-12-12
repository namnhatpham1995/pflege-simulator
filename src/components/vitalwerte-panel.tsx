'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { DatePartsPicker } from '@/components/date-parts-picker';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { formatDeDateTime, nowInBerlin, todayInBerlin } from '@/lib/date';
import {
  PULSE_RHYTHMS,
  PULSE_RHYTHM_LABELS,
  PULSE_SITES,
  PULSE_SITE_LABELS,
  categoryDefinition,
  type EntryGroup,
  type MeasurementCategory,
  type PulseRhythm,
  type PulseSite,
  type RecentEntries,
  type VitalField,
} from '@/lib/types';
import { formatVitalValue, pulseDetailsLabel, RECENT_ENTRIES_LIMIT } from '@/lib/vitals';
import { HANDZEICHEN_MAX, VITAL_RULES } from '@/lib/validation/vitals';

export interface VitalwertePanelProps {
  patientId: string;
  recent: RecentEntries;
}

function groupLabel(group: EntryGroup): string {
  // The category order keeps the line identical to the Dashboard tooltip.
  const values = (categoryDefinition(group.category).fields as readonly VitalField[])
    .filter((field) => group.values[field] !== undefined)
    .map(
      (field) =>
        `${VITAL_RULES[field].label}: ${formatVitalValue(field, group.values[field]!)} ${VITAL_RULES[field].unit}`,
    )
    .join(' · ');
  const details = pulseDetailsLabel(group);
  return details ? `${values} · ${details}` : values;
}

/** The category tabs shown before a category is chosen, in three visible groups. */
const CATEGORY_GROUPS: readonly (readonly MeasurementCategory[])[] = [
  ['blutdruck', 'puls', 'temperatur'],
  ['gewicht', 'groesse'],
  ['schmerzen', 'blutzucker'],
];

export function VitalwertePanel({ patientId, recent }: VitalwertePanelProps) {
  const router = useRouter();
  const initialNow = nowInBerlin();
  const [active, setActive] = useState<MeasurementCategory | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pulseRhythm, setPulseRhythm] = useState<PulseRhythm | ''>('');
  const [pulseSite, setPulseSite] = useState<PulseSite | ''>('');
  const [pulseSiteDetail, setPulseSiteDetail] = useState('');
  const [date, setDate] = useState(initialNow.date);
  const [time, setTime] = useState(initialNow.time);
  const [handzeichen, setHandzeichen] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [recentEntries, setRecentEntries] = useState<RecentEntries>(recent);
  const [deleteTarget, setDeleteTarget] = useState<EntryGroup | null>(null);
  const [deleting, setDeleting] = useState(false);

  function resetPulseDetails() {
    setPulseRhythm('');
    setPulseSite('');
    setPulseSiteDetail('');
  }

  function selectCategory(category: MeasurementCategory) {
    setActive(category);
    setValues({});
    resetPulseDetails();
    setErrors({});
    setMessage(null);
    setSaved(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !active) return;
    const definition = categoryDefinition(active);
    setPending(true);
    setErrors({});
    setMessage(null);
    setSaved(null);

    const payloadValues = Object.fromEntries(
      definition.fields.map((field) => [field, values[field] ?? '']),
    );
    const payload: Record<string, unknown> = {
      category: active,
      values: payloadValues,
      date,
      time,
    };
    if (active === 'puls') {
      if (pulseRhythm) payload.pulseRhythm = pulseRhythm;
      if (pulseSite) payload.pulseSite = pulseSite;
      if (pulseSite === 'sonstige' && pulseSiteDetail.trim()) {
        payload.pulseSiteDetail = pulseSiteDetail.trim();
      }
    }
    payload.handzeichen = handzeichen.trim();

    try {
      const response = await fetch(`/api/patients/${patientId}/vitals`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string; fields?: Record<string, string> } }
          | null;
        setErrors(payload?.error?.fields ?? {});
        setMessage(payload?.error?.message ?? 'Der Messwert konnte nicht gespeichert werden.');
        return;
      }

      const created = (await response.json()) as { groups: EntryGroup[] };
      setRecentEntries((current) => ({
        ...current,
        [active]: [...created.groups, ...current[active]].slice(0, RECENT_ENTRIES_LIMIT),
      }));
      setValues({});
      resetPulseDetails();
      setHandzeichen('');
      const now = nowInBerlin();
      setDate(now.date);
      setTime(now.time);
      setSaved('Gespeichert.');
      router.refresh();
    } catch {
      setMessage('Der Messwert konnte nicht gespeichert werden.');
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !active) return;
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/patients/${patientId}/vitals/${deleteTarget.submissionId}`,
        { method: 'DELETE' },
      );
      if (!response.ok) {
        setMessage('Der Eintrag konnte nicht gelöscht werden.');
        return;
      }
      const submissionId = deleteTarget.submissionId;
      setRecentEntries((current) => ({
        ...current,
        [active]: current[active].filter((group) => group.submissionId !== submissionId),
      }));
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setMessage('Der Eintrag konnte nicht gelöscht werden.');
    } finally {
      setDeleting(false);
    }
  }

  const categoryTabs = (
    <div role="tablist" aria-label="Messkategorien" className="flex flex-wrap items-center gap-2">
      {CATEGORY_GROUPS.map((row) => (
        <div
          key={row.join('-')}
          role="group"
          aria-label={row.map((key) => categoryDefinition(key).label).join(', ')}
          className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1 shadow-panel"
        >
          {row.map((key) => {
            const category = categoryDefinition(key);
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active === key}
                onClick={() => selectCategory(key)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium',
                  active === key
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                {category.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  // Nothing is selected at first: only the category tabs, no input boxes.
  if (active === null) {
    return <div className="space-y-5">{categoryTabs}</div>;
  }

  const definition = categoryDefinition(active);
  const groups = recentEntries[active];

  return (
    <div className="space-y-5">
      {categoryTabs}

      <form
        onSubmit={save}
        className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-panel"
        data-testid={`entry-form-${active}`}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {definition.fields.map((field) => (
            <Field
              key={field}
              label={`${VITAL_RULES[field].label} (${VITAL_RULES[field].unit})`}
              htmlFor={`entry-${field}`}
              error={errors[field]}
              required
            >
              <input
                id={`entry-${field}`}
                value={values[field] ?? ''}
                inputMode={VITAL_RULES[field].kind === 'integer' ? 'numeric' : 'decimal'}
                autoComplete="off"
                onChange={(event) =>
                  setValues((current) => ({ ...current, [field]: event.target.value }))
                }
                className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink tabular-nums"
              />
            </Field>
          ))}
        </div>

        {active === 'puls' ? (
          <div className="grid gap-4 border-t border-line pt-3 sm:grid-cols-2">
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-ink">
                Pulsrhythmus
                <span className="ml-1 text-danger" aria-hidden="true">
                  *
                </span>
              </legend>
              <div className="flex flex-wrap gap-4">
                {PULSE_RHYTHMS.map((rhythm) => (
                  <label
                    key={rhythm}
                    className="inline-flex items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="radio"
                      name="pulse-rhythm"
                      value={rhythm}
                      checked={pulseRhythm === rhythm}
                      onChange={() => setPulseRhythm(rhythm)}
                      className="h-4 w-4 accent-accent"
                    />
                    {PULSE_RHYTHM_LABELS[rhythm]}
                  </label>
                ))}
              </div>
              {errors.pulseRhythm ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {errors.pulseRhythm}
                </p>
              ) : null}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-ink">
                Messort
                <span className="ml-1 text-danger" aria-hidden="true">
                  *
                </span>
              </legend>
              <div className="grid gap-1.5">
                {PULSE_SITES.filter((site) => site !== 'sonstige').map((site) => (
                  <label
                    key={site}
                    className="inline-flex items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="radio"
                      name="pulse-site"
                      value={site}
                      checked={pulseSite === site}
                      onChange={() => {
                        setPulseSite(site);
                        setPulseSiteDetail('');
                      }}
                      className="h-4 w-4 accent-accent"
                    />
                    {PULSE_SITE_LABELS[site]}
                  </label>
                ))}
                <label className="inline-flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={pulseSite === 'sonstige'}
                    onChange={(event) => {
                      setPulseSite(event.target.checked ? 'sonstige' : '');
                      if (!event.target.checked) setPulseSiteDetail('');
                    }}
                    className="h-4 w-4 accent-accent"
                  />
                  Anderer Messort (manuelle Eingabe)
                </label>
              </div>
              {pulseSite === 'sonstige' ? (
                <Field
                  label="Messort (manuell)"
                  htmlFor="entry-pulse-site-detail"
                  error={errors.pulseSiteDetail}
                >
                  <input
                    id="entry-pulse-site-detail"
                    value={pulseSiteDetail}
                    autoComplete="off"
                    onChange={(event) => setPulseSiteDetail(event.target.value)}
                    className="h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink"
                  />
                </Field>
              ) : null}
              {errors.pulseSite ? (
                <p role="alert" className="text-xs font-medium text-danger">
                  {errors.pulseSite}
                </p>
              ) : null}
            </fieldset>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end gap-4">
          <DatePartsPicker value={date} onChange={setDate} label="Tag" />
          <Field label="Uhrzeit (HH:MM)" htmlFor="entry-time" error={errors.time} required>
            <input
              id="entry-time"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink tabular-nums"
            />
          </Field>
        </div>

        <Field
          label="Handzeichen (Name)"
          htmlFor="entry-handzeichen"
          error={errors.handzeichen}
          hint="Wer den Wert dokumentiert hat."
        >
          <input
            id="entry-handzeichen"
            value={handzeichen}
            maxLength={HANDZEICHEN_MAX}
            autoComplete="off"
            onChange={(event) => setHandzeichen(event.target.value)}
            className="h-10 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
          />
        </Field>

        {message ? (
          <p role="alert" className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            {message}
          </p>
        ) : null}
        {saved ? (
          <p className="text-sm text-ink-muted">{saved}</p>
        ) : null}

        <Button type="submit" disabled={pending}>
          {pending ? 'Speichern…' : 'Speichern'}
        </Button>
      </form>

      <section className="space-y-2" aria-label={`Letzte Einträge – ${definition.label}`}>
        <h3 className="text-sm font-semibold text-ink">Letzte Einträge</h3>
        {groups.length === 0 ? (
          <p className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink-muted">
            Noch keine Einträge in dieser Kategorie.
          </p>
        ) : (
          <ol className="divide-y divide-line rounded-lg border border-line bg-surface shadow-panel">
            {groups.map((group) => (
              <li
                key={group.submissionId}
                data-testid={`recent-${group.submissionId}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium text-ink">
                    {formatDeDateTime(group.observedDate, group.observedTime)}
                  </span>
                  <span className="ml-2 text-ink-muted">{groupLabel(group)}</span>
                  {group.handzeichen ? (
                    <span className="ml-2 text-xs text-ink-muted">
                      Handzeichen: {group.handzeichen}
                    </span>
                  ) : null}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Eintrag vom ${formatDeDateTime(group.observedDate, group.observedTime)} löschen`}
                  onClick={() => setDeleteTarget(group)}
                >
                  Löschen
                </Button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Eintrag löschen"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Abbrechen
            </Button>
            <Button variant="danger" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? 'Löschen…' : 'Löschen'}
            </Button>
          </>
        }
      >
        {deleteTarget ? (
          <p className="text-sm text-ink">
            {formatDeDateTime(deleteTarget.observedDate, deleteTarget.observedTime)} –{' '}
            {groupLabel(deleteTarget)}. Der Eintrag wird endgültig entfernt.
          </p>
        ) : null}
      </Dialog>
    </div>
  );
}
