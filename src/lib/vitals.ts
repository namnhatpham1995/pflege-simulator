import {
  MEASUREMENT_CATEGORIES,
  PULSE_RHYTHM_LABELS,
  PULSE_SITE_LABELS,
  VITAL_FIELD_LABELS,
  VITAL_FIELD_UNITS,
  categoryDefinition,
  categoryForKind,
  type EntryGroup,
  type MeasurementCategory,
  type RecentEntries,
  type VitalEntry,
  type VitalField,
} from '@/lib/types';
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
export function pulseDetailsLabel(group: EntryGroup): string | null {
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
