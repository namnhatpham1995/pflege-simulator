'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ActorTag } from '@/components/actor-tag';
import { DatePartsPicker } from '@/components/date-parts-picker';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { nowInBerlin } from '@/lib/date';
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
  type VitalEntryRevision,
} from '@/lib/types';
import {
  formatVitalValue,
  groupSummary,
  revisionSummary,
  RECENT_ENTRIES_LIMIT,
} from '@/lib/vitals';
import { HANDZEICHEN_MAX, VITAL_RULES } from '@/lib/validation/vitals';

export interface VitalwertePanelProps {
  patientId: string;
  recent: RecentEntries;
}

/** The category tabs shown before a category is chosen, in three visible groups. */
const CATEGORY_GROUPS: readonly (readonly MeasurementCategory[])[] = [
  ['blutdruck', 'puls', 'temperatur'],
  ['gewicht', 'groesse'],
  ['schmerzen', 'blutzucker'],
];

function valuesFromGroup(group: EntryGroup): Record<string, string> {
  return Object.fromEntries(
    categoryDefinition(group.category).fields.map((field) => [
      field,
      group.values[field] === undefined ? '' : formatVitalValue(field, group.values[field]!),
    ]),
  );
}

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

  const [editTarget, setEditTarget] = useState<EntryGroup | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editRhythm, setEditRhythm] = useState<PulseRhythm | ''>('');
  const [editSite, setEditSite] = useState<PulseSite | ''>('');
  const [editSiteDetail, setEditSiteDetail] = useState('');
  const [editHandzeichen, setEditHandzeichen] = useState('');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<EntryGroup | null>(null);
  const [history, setHistory] = useState<VitalEntryRevision[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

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

  function openEdit(group: EntryGroup) {
    setEditTarget(group);
    setEditValues(valuesFromGroup(group));
    setEditDate(group.observedDate);
    setEditTime(group.observedTime);
    setEditRhythm(group.pulseRhythm ?? '');
    setEditSite(group.pulseSite ?? '');
    setEditSiteDetail(group.pulseSiteDetail ?? '');
    setEditHandzeichen(group.handzeichen ?? '');
    setEditErrors({});
    setEditMessage(null);
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget || savingEdit) return;
    const category = editTarget.category;
    const definition = categoryDefinition(category);

    setSavingEdit(true);
    setEditErrors({});
    setEditMessage(null);

    const payload: Record<string, unknown> = {
      category,
      values: Object.fromEntries(
        definition.fields.map((field) => [field, editValues[field] ?? '']),
      ),
      date: editDate,
      time: editTime,
      handzeichen: editHandzeichen.trim(),
    };
    if (category === 'puls') {
      if (editRhythm) payload.pulseRhythm = editRhythm;
      if (editSite) payload.pulseSite = editSite;
      if (editSite === 'sonstige' && editSiteDetail.trim()) {
        payload.pulseSiteDetail = editSiteDetail.trim();
      }
    }

    try {
      const response = await fetch(
        `/api/patients/${patientId}/vitals/${editTarget.submissionId}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string; fields?: Record<string, string> } }
          | null;
        setEditErrors(body?.error?.fields ?? {});
        setEditMessage(body?.error?.message ?? 'Die Änderung konnte nicht gespeichert werden.');
        return;
      }

      const result = (await response.json()) as { group: EntryGroup };
      setRecentEntries((current) => ({
        ...current,
        [result.group.category]: current[result.group.category].map((group) =>
          group.submissionId === result.group.submissionId ? result.group : group,
        ),
      }));
      setEditTarget(null);
      router.refresh();
    } catch {
      setEditMessage('Die Änderung konnte nicht gespeichert werden.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function openHistory(group: EntryGroup) {
    setHistoryTarget(group);
    setHistory([]);
    setHistoryError(null);
    setLoadingHistory(true);
    try {
      const response = await fetch(
        `/api/patients/${patientId}/vitals/${group.submissionId}/revisions`,
      );
      if (!response.ok) {
        setHistoryError('Der Verlauf konnte nicht geladen werden.');
        return;
      }
      const payload = (await response.json()) as { revisions: VitalEntryRevision[] };
      setHistory(payload.revisions);
    } catch {
      setHistoryError('Der Verlauf konnte nicht geladen werden.');
    } finally {
      setLoadingHistory(false);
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
  const currentVersion =
    historyTarget?.version ?? (history.length > 0 ? history[history.length - 1]!.version : 0);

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
            {groups.map((group) => {
              const summary = groupSummary(group);
              return (
                <li
                  key={group.submissionId}
                  data-testid={`recent-${group.submissionId}`}
                  className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{summary.when}</span>
                    <span className="ml-2 text-ink-muted">{summary.details}</span>
                    {summary.handzeichen ? (
                      <span className="ml-2 text-xs text-ink-muted">
                        Handzeichen: {summary.handzeichen}
                      </span>
                    ) : null}
                    <span className="block text-xs text-ink-muted">
                      Erfasst: {summary.recordedAt} · {summary.version}{' '}
                      {summary.version === 1 ? 'Fassung' : 'Fassungen'}
                    </span>
                    {summary.lastChangedAt && summary.lastChangedBy ? (
                      <span className="block text-xs text-ink-muted">
                        Geändert: {summary.lastChangedAt}{' '}
                        <ActorTag actor={summary.lastChangedBy} />
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Eintrag vom ${summary.when} bearbeiten`}
                      onClick={() => openEdit(group)}
                    >
                      Bearbeiten
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Verlauf für den Eintrag vom ${summary.when}`}
                      onClick={() => void openHistory(group)}
                    >
                      Verlauf
                    </Button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <Dialog
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="Eintrag korrigieren"
        className="max-w-2xl"
      >
        {editTarget ? (
          <form onSubmit={saveEdit} className="space-y-4" data-testid="entry-edit-form">
            <p className="text-xs text-ink-muted">
              Löschen ist nicht möglich. Die bisherige Fassung bleibt im Verlauf erhalten und
              zeigt, wer sie gespeichert hat.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              {categoryDefinition(editTarget.category).fields.map((field) => (
                <Field
                  key={field}
                  label={`${VITAL_RULES[field].label} (${VITAL_RULES[field].unit})`}
                  htmlFor={`edit-${field}`}
                  error={editErrors[field]}
                  required
                >
                  <input
                    id={`edit-${field}`}
                    value={editValues[field] ?? ''}
                    inputMode={VITAL_RULES[field].kind === 'integer' ? 'numeric' : 'decimal'}
                    autoComplete="off"
                    onChange={(event) =>
                      setEditValues((current) => ({ ...current, [field]: event.target.value }))
                    }
                    className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink tabular-nums"
                  />
                </Field>
              ))}
            </div>

            {editTarget.category === 'puls' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Pulsrhythmus"
                  htmlFor="edit-pulse-rhythm"
                  error={editErrors.pulseRhythm}
                  required
                >
                  <select
                    id="edit-pulse-rhythm"
                    value={editRhythm}
                    onChange={(event) => setEditRhythm(event.target.value as PulseRhythm | '')}
                    className="h-10 rounded-md border border-line bg-surface px-2 text-sm text-ink"
                  >
                    <option value="">Bitte wählen</option>
                    {PULSE_RHYTHMS.map((rhythm) => (
                      <option key={rhythm} value={rhythm}>
                        {PULSE_RHYTHM_LABELS[rhythm]}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field
                  label="Messort"
                  htmlFor="edit-pulse-site"
                  error={editErrors.pulseSite}
                  required
                >
                  <select
                    id="edit-pulse-site"
                    value={editSite}
                    onChange={(event) => setEditSite(event.target.value as PulseSite | '')}
                    className="h-10 rounded-md border border-line bg-surface px-2 text-sm text-ink"
                  >
                    <option value="">Bitte wählen</option>
                    {PULSE_SITES.map((site) => (
                      <option key={site} value={site}>
                        {site === 'sonstige' ? 'Anderer Messort' : PULSE_SITE_LABELS[site]}
                      </option>
                    ))}
                  </select>
                </Field>

                {editSite === 'sonstige' ? (
                  <Field
                    label="Messort (manuell)"
                    htmlFor="edit-pulse-site-detail"
                    error={editErrors.pulseSiteDetail}
                    required
                  >
                    <input
                      id="edit-pulse-site-detail"
                      value={editSiteDetail}
                      autoComplete="off"
                      onChange={(event) => setEditSiteDetail(event.target.value)}
                      className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </Field>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-end gap-4">
              <DatePartsPicker value={editDate} onChange={setEditDate} label="Tag" />
              <Field label="Uhrzeit (HH:MM)" htmlFor="edit-time" error={editErrors.time} required>
                <input
                  id="edit-time"
                  type="time"
                  value={editTime}
                  onChange={(event) => setEditTime(event.target.value)}
                  className="h-9 rounded-md border border-line bg-surface px-2 text-sm text-ink tabular-nums"
                />
              </Field>
            </div>

            <Field
              label="Handzeichen (Name)"
              htmlFor="edit-handzeichen"
              error={editErrors.handzeichen}
              hint="Wer den Wert dokumentiert hat."
            >
              <input
                id="edit-handzeichen"
                value={editHandzeichen}
                maxLength={HANDZEICHEN_MAX}
                autoComplete="off"
                onChange={(event) => setEditHandzeichen(event.target.value)}
                className="h-10 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink"
              />
            </Field>

            {editMessage ? (
              <p role="alert" className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
                {editMessage}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setEditTarget(null)}
                disabled={savingEdit}
              >
                Abbrechen
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? 'Speichern…' : 'Änderung speichern'}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog
        open={historyTarget !== null}
        onClose={() => setHistoryTarget(null)}
        title="Verlauf"
        footer={
          <Button variant="secondary" onClick={() => setHistoryTarget(null)}>
            Schließen
          </Button>
        }
      >
        {loadingHistory ? (
          <p className="text-sm text-ink-muted">Verlauf wird geladen…</p>
        ) : historyError ? (
          <p role="alert" className="text-sm text-danger">
            {historyError}
          </p>
        ) : history.length === 0 ? (
          <p className="text-sm text-ink-muted">Keine Fassungen gespeichert.</p>
        ) : (
          <ol className="space-y-2" data-testid="entry-history">
            {[...history].reverse().map((revision) => {
              const summary = revisionSummary(revision);
              return (
                <li
                  key={revision.id}
                  className="rounded-md border border-line bg-surface-muted px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-ink">Fassung {revision.version}</span>
                    <ActorTag actor={revision.actorType} />
                    {revision.version === currentVersion ? (
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 font-medium text-accent">
                        aktuell
                      </span>
                    ) : null}
                    <span className="text-ink-muted">Gespeichert: {summary.recordedAt}</span>
                  </div>
                  <p className="mt-1 text-ink">
                    {summary.when} · {summary.details}
                  </p>
                  {summary.handzeichen ? (
                    <p className="text-xs text-ink-muted">Handzeichen: {summary.handzeichen}</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </Dialog>
    </div>
  );
}
