import {
  MEASUREMENT_CATEGORIES,
  PULSE_RHYTHM_LABELS,
  PULSE_SITE_LABELS,
  VITAL_FIELD_LABELS,
  VITAL_FIELD_UNITS,
  categoryDefinition,
  categoryForKind,
  type ActorType,
  type EntryGroup,
  type MeasurementCategory,
  type RecentEntries,
  type VitalEntry,
  type VitalEntryRevision,
  type VitalField,
} from '@/lib/types';
import { formatDeDateTime, formatIsoDateTimeDe } from '@/lib/date';
import { VITAL_RULES } from '@/lib/validation/vitals';

export const RECENT_ENTRIES_LIMIT = 50;

export function formatVitalValue(kind: VitalField, value: number): string {
  if (VITAL_RULES[kind].kind === 'integer') return String(value);
  return String(value).replace('.', ',');
}

/**
 * The values of one save with label, value and unit, in category order (systolic
 * before diastolic). The Vitalwerte list and the Dashboard tooltip share it.
 */
export function entryValuesLabel(entries: VitalEntry[]): string {
  const order = (entry: VitalEntry): number => {
    const fields = categoryDefinition(categoryForKind(entry.kind)).fields as readonly VitalField[];
    return fields.indexOf(entry.kind);
  };

  return [...entries]
    .sort((a, b) => order(a) - order(b))
    .map(
      (entry) =>
        `${VITAL_FIELD_LABELS[entry.kind]}: ${formatVitalValue(entry.kind, entry.value)} ${VITAL_FIELD_UNITS[entry.kind]}`,
    )
    .join(' · ');
}

/** "Arrhythmisch · A. radialis (Handgelenk)"; null when nothing was documented. */
export function pulseDetailsLabel(
  group: Pick<EntryGroup, 'category' | 'pulseRhythm' | 'pulseSite' | 'pulseSiteDetail'>,
): string | null {
  if (group.category !== 'puls') return null;

  const parts: string[] = [];
  if (group.pulseRhythm) parts.push(PULSE_RHYTHM_LABELS[group.pulseRhythm]);

  if (group.pulseSite === 'sonstige') {
    parts.push(
      group.pulseSiteDetail
        ? `${PULSE_SITE_LABELS.sonstige}: ${group.pulseSiteDetail}`
        : PULSE_SITE_LABELS.sonstige,
    );
  } else if (group.pulseSite) {
    parts.push(PULSE_SITE_LABELS[group.pulseSite]);
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The two rows of one blood-pressure save become one list line. */
export function groupEntries(entries: VitalEntry[]): EntryGroup[] {
  const groups = new Map<string, EntryGroup>();
  for (const entry of entries) {
    const existing = groups.get(entry.submissionId);
    if (existing) {
      existing.values[entry.kind] = entry.value;
      continue;
    }
    groups.set(entry.submissionId, {
      submissionId: entry.submissionId,
      category: categoryForKind(entry.kind),
      observedDate: entry.observedDate,
      observedTime: entry.observedTime,
      values: { [entry.kind]: entry.value },
      createdAt: entry.createdAt,
      pulseRhythm: entry.pulseRhythm ?? null,
      pulseSite: entry.pulseSite ?? null,
      pulseSiteDetail: entry.pulseSiteDetail ?? null,
      handzeichen: entry.handzeichen ?? null,
      ...(entry.version !== undefined ? { version: entry.version } : {}),
      ...(entry.lastChangedAt ? { lastChangedAt: entry.lastChangedAt } : {}),
      ...(entry.lastChangedBy ? { lastChangedBy: entry.lastChangedBy } : {}),
    });
  }
  return [...groups.values()];
}

export function emptyRecentEntries(): RecentEntries {
  return Object.fromEntries(
    MEASUREMENT_CATEGORIES.map((category) => [category.key, [] as EntryGroup[]]),
  ) as RecentEntries;
}

export function recentByCategory(groups: EntryGroup[]): RecentEntries {
  const result = emptyRecentEntries();
  for (const category of MEASUREMENT_CATEGORIES) {
    result[category.key] = groups
      .filter((group) => group.category === category.key)
      .sort((a, b) => {
        if (a.observedDate !== b.observedDate) return a.observedDate < b.observedDate ? 1 : -1;
        if (a.observedTime !== b.observedTime) return a.observedTime < b.observedTime ? 1 : -1;
        return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
      })
      .slice(0, RECENT_ENTRIES_LIMIT);
  }
  return result;
}

export function entriesForCategory(groups: EntryGroup[], category: MeasurementCategory): EntryGroup[] {
  return groups.filter((group) => group.category === category);
}

/**
 * Everything one saved value shows: on the Werte page and, word for word, in
 * the hover box on the Dashboard. One source keeps the two from drifting.
 */
export interface EntrySummary {
  when: string;
  details: string;
  handzeichen: string | null;
  recordedAt: string;
  version: number;
  lastChangedAt: string | null;
  lastChangedBy: ActorType | null;
}

function detailsOf(
  category: MeasurementCategory,
  values: Partial<Record<VitalField, number>>,
  group: Pick<EntryGroup, 'category' | 'pulseRhythm' | 'pulseSite' | 'pulseSiteDetail'>,
): string {
  const valuesText = (categoryDefinition(category).fields as readonly VitalField[])
    .filter((field) => values[field] !== undefined)
    .map(
      (field) =>
        `${VITAL_RULES[field].label}: ${formatVitalValue(field, values[field]!)} ${VITAL_RULES[field].unit}`,
    )
    .join(' · ');
  const pulse = pulseDetailsLabel(group);
  return pulse ? `${valuesText} · ${pulse}` : valuesText;
}

export function groupSummary(group: EntryGroup): EntrySummary {
  const version = group.version ?? 1;
  return {
    when: formatDeDateTime(group.observedDate, group.observedTime),
    details: detailsOf(group.category, group.values, group),
    handzeichen: group.handzeichen ?? null,
    recordedAt: formatIsoDateTimeDe(group.createdAt),
    version,
    lastChangedAt: version > 1 && group.lastChangedAt ? formatIsoDateTimeDe(group.lastChangedAt) : null,
    lastChangedBy: version > 1 ? (group.lastChangedBy ?? null) : null,
  };
}

/** The same lines for one saved version in the history dialog. */
export function revisionSummary(revision: VitalEntryRevision): EntrySummary {
  return {
    when: formatDeDateTime(revision.observedDate, revision.observedTime),
    details: detailsOf(revision.category, revision.values, revision),
    handzeichen: revision.handzeichen,
    recordedAt: formatIsoDateTimeDe(revision.createdAt),
    version: revision.version,
    lastChangedAt: null,
    lastChangedBy: null,
  };
}
