import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  auditLog,
  vitalEntries,
  vitalEntryRevisions,
  type VitalEntryRevisionRow,
  type VitalEntryRow,
} from '@/db/schema';
import { HttpError, validationErrorFromZod } from '@/lib/api-error';
import { compareDates, dayDifference, isValidCalendarDate } from '@/lib/date';
import {
  categoryDefinition,
  categoryForKind,
  type Actor,
  type ActorType,
  type ChangeRecord,
  type EntryGroup,
  type MeasurementCategory,
  type RecentEntries,
  type VitalEntry,
  type VitalEntryRevision,
  type VitalField,
} from '@/lib/types';
import { groupEntries, recentByCategory } from '@/lib/vitals';
import { categoryValueErrors, entryCreateSchema, pulseDetailErrors } from '@/lib/validation/vitals';
import { serialiseWrites } from '@/server/write-queue';

export const MAX_RANGE_DAYS = 31;

function toEntry(row: VitalEntryRow): VitalEntry {
  return {
    id: row.id,
    patientId: row.patientId,
    kind: row.kind,
    value: row.value,
    observedDate: row.observedDate,
    observedTime: row.observedTime,
    submissionId: row.submissionId,
    createdAt: row.createdAt,
    pulseRhythm: row.pulseRhythm,
    pulseSite: row.pulseSite,
    pulseSiteDetail: row.pulseSiteDetail,
    handzeichen: row.handzeichen,
  };
}

function toRevision(row: VitalEntryRevisionRow): VitalEntryRevision {
  return {
    id: row.id,
    patientId: row.patientId,
    submissionId: row.submissionId,
    version: row.version,
    category: row.category as MeasurementCategory,
    observedDate: row.observedDate,
    observedTime: row.observedTime,
    values: JSON.parse(row.valuesJson) as Partial<Record<VitalField, number>>,
    pulseRhythm: row.pulseRhythm,
    pulseSite: row.pulseSite,
    pulseSiteDetail: row.pulseSiteDetail,
    handzeichen: row.handzeichen,
    actorType: row.actorType,
    actorId: row.actorId,
    createdAt: row.createdAt,
  };
}

interface RevisionInfo {
  version: number;
  lastChangedAt: string;
  lastChangedBy: ActorType;
}

/** Newest saved version per submission; missing rows simply carry no history. */
async function revisionInfoBySubmission(patientId: string): Promise<Map<string, RevisionInfo>> {
  const rows = await db
    .select({
      submissionId: vitalEntryRevisions.submissionId,
      version: vitalEntryRevisions.version,
      actorType: vitalEntryRevisions.actorType,
      createdAt: vitalEntryRevisions.createdAt,
    })
    .from(vitalEntryRevisions)
    .where(eq(vitalEntryRevisions.patientId, patientId))
    .orderBy(asc(vitalEntryRevisions.version), asc(vitalEntryRevisions.createdAt));

  const map = new Map<string, RevisionInfo>();
  for (const row of rows) {
    const current = map.get(row.submissionId);
    if (!current || row.version >= current.version) {
      map.set(row.submissionId, {
        version: row.version,
        lastChangedAt: row.createdAt,
        lastChangedBy: row.actorType,
      });
    }
  }
  return map;
}

function withRevisionInfo(entries: VitalEntry[], info: Map<string, RevisionInfo>): VitalEntry[] {
  return entries.map((entry) => {
    const summary = info.get(entry.submissionId);
    return summary ? { ...entry, ...summary } : entry;
  });
}

function assertDate(value: string, field = 'date'): void {
  if (!isValidCalendarDate(value)) {
    throw HttpError.validation({ [field]: 'Bitte ein gültiges Datum im Format JJJJ-MM-TT angeben.' });
  }
}

/** Inclusive range, capped at 31 days, ordered by date, time and creation. */
export async function getEntriesRange(
  patientId: string,
  from: string,
  to: string,
): Promise<VitalEntry[]> {
  assertDate(from, 'from');
  assertDate(to, 'to');
  if (compareDates(from, to) > 0) {
    throw HttpError.validation({ from: 'Das Startdatum liegt nach dem Enddatum.' });
  }
  if (dayDifference(from, to) > MAX_RANGE_DAYS - 1) {
    throw HttpError.validation({
      to: `Der Zeitraum ist auf ${MAX_RANGE_DAYS} Tage begrenzt.`,
    });
  }

  const rows = await db
    .select()
    .from(vitalEntries)
    .where(
      and(
        eq(vitalEntries.patientId, patientId),
        gte(vitalEntries.observedDate, from),
        lte(vitalEntries.observedDate, to),
      ),
    )
    .orderBy(
      asc(vitalEntries.observedDate),
      asc(vitalEntries.observedTime),
      asc(vitalEntries.createdAt),
      asc(vitalEntries.id),
    );

  const info = await revisionInfoBySubmission(patientId);
  return withRevisionInfo(rows.map(toEntry), info);
}

/** Newest 50 per category for the Vitalwerte tab; a blood-pressure pair counts once. */
export async function listRecentEntries(patientId: string): Promise<RecentEntries> {
  const rows = await db
    .select()
    .from(vitalEntries)
    .where(eq(vitalEntries.patientId, patientId))
    .orderBy(
      desc(vitalEntries.observedDate),
      desc(vitalEntries.observedTime),
      desc(vitalEntries.createdAt),
    )
    .limit(2000);

  const info = await revisionInfoBySubmission(patientId);
  return recentByCategory(groupEntries(withRevisionInfo(rows.map(toEntry), info)));
}

function snapshotValues(rows: VitalEntryRow[]): Partial<Record<VitalField, number>> {
  return Object.fromEntries(rows.map((row) => [row.kind, row.value])) as Partial<
    Record<VitalField, number>
  >;
}

/** One immutable version row for a submission, taken from stored rows. */
function snapshot(
  patientId: string,
  submissionId: string,
  version: number,
  rows: VitalEntryRow[],
  actorType: ActorType,
  actorId: string,
  createdAt: string,
) {
  const first = rows[0]!;
  const pulseRow = rows.find((row) => row.kind === 'pulse');
  return {
    id: randomUUID(),
    patientId,
    submissionId,
    version,
    category: categoryForKind(first.kind),
    observedDate: first.observedDate,
    observedTime: first.observedTime,
    valuesJson: JSON.stringify(snapshotValues(rows)),
    pulseRhythm: pulseRow?.pulseRhythm ?? null,
    pulseSite: pulseRow?.pulseSite ?? null,
    pulseSiteDetail: pulseRow?.pulseSiteDetail ?? null,
    handzeichen: rows.find((row) => row.handzeichen)?.handzeichen ?? null,
    actorType,
    actorId,
    createdAt,
  };
}

export interface CreatedEntries {
  entries: VitalEntry[];
  groups: EntryGroup[];
}

/**
 * One save is one submission: a single value or the two rows of a blood
 * pressure pair, written with its first version and its audit row in one
 * transaction. Pulse details belong to a pulse row only and are stored with it.
 */
export async function createEntries(
  actor: Actor,
  patientId: string,
  input: unknown,
): Promise<CreatedEntries> {
  const parsed = entryCreateSchema.safeParse(input);
  if (!parsed.success) throw validationErrorFromZod(parsed.error);

  const { category, values, date, time, pulseRhythm, pulseSite, pulseSiteDetail, handzeichen } =
    parsed.data;
  const errors = {
    ...categoryValueErrors(category, values),
    ...pulseDetailErrors(category, {
      rhythm: pulseRhythm,
      site: pulseSite,
      siteDetail: pulseSiteDetail,
    }),
  };
  if (Object.keys(errors).length > 0) throw HttpError.validation(errors);

  const definition = categoryDefinition(category);
  const submissionId = randomUUID();
  const now = new Date().toISOString();

  const pulseDetails =
    category === 'puls'
      ? {
          pulseRhythm: pulseRhythm ?? null,
          pulseSite: pulseSite ?? null,
          pulseSiteDetail: pulseSite === 'sonstige' ? (pulseSiteDetail ?? null) : null,
        }
      : { pulseRhythm: null, pulseSite: null, pulseSiteDetail: null };

  const entries = await serialiseWrites(() =>
    db.transaction(async (tx) => {
      const inserted = await tx
        .insert(vitalEntries)
        .values(
          definition.fields.map((kind) => ({
            id: randomUUID(),
            patientId,
            kind: kind as VitalField,
            value: values[kind] as number,
            observedDate: date,
            observedTime: time,
            submissionId,
            createdAt: now,
            handzeichen: handzeichen ?? null,
            ...pulseDetails,
          })),
        )
        .returning();

      await tx
        .insert(vitalEntryRevisions)
        .values(snapshot(patientId, submissionId, 1, inserted, actor.type, actor.id, now));

      await tx.insert(auditLog).values({
        id: randomUUID(),
        actorType: actor.type,
        actorId: actor.id,
        patientId,
        entityType: 'vital_entry',
        entityId: submissionId,
        action: 'create',
        changes: JSON.stringify(
          inserted.map((row) => ({
            field: row.kind,
            from: null,
            to: row.value,
            date: row.observedDate,
            time: row.observedTime,
            ...(row.pulseRhythm ? { rhythm: row.pulseRhythm } : {}),
            ...(row.pulseSite ? { site: row.pulseSite } : {}),
            ...(row.pulseSiteDetail ? { siteDetail: row.pulseSiteDetail } : {}),
          })),
        ),
        occurredAt: now,
      });

      return inserted.map((row) => ({
        ...toEntry(row),
        version: 1,
        lastChangedAt: now,
        lastChangedBy: actor.type,
      }));
    }),
  );

  return { entries, groups: groupEntries(entries) };
}

export interface UpdatedEntries {
  group: EntryGroup;
  revisions: VitalEntryRevision[];
}

/**
 * Corrects one submission instead of deleting it. The new state is stored with
 * a new immutable version; a value, date, time, pulse detail or Handzeichen is
 * never removed without a trace. Both students and the teacher may correct.
 */
export async function updateEntries(
  actor: Actor,
  patientId: string,
  submissionId: string,
  input: unknown,
): Promise<UpdatedEntries> {
  const parsed = entryCreateSchema.safeParse(input);
  if (!parsed.success) throw validationErrorFromZod(parsed.error);

  const { category, values, date, time, pulseRhythm, pulseSite, pulseSiteDetail, handzeichen } =
    parsed.data;
  const errors = {
    ...categoryValueErrors(category, values),
    ...pulseDetailErrors(category, {
      rhythm: pulseRhythm,
      site: pulseSite,
      siteDetail: pulseSiteDetail,
    }),
  };
  if (Object.keys(errors).length > 0) throw HttpError.validation(errors);

  const now = new Date().toISOString();

  return serialiseWrites(() =>
    db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(vitalEntries)
        .where(
          and(
            eq(vitalEntries.patientId, patientId),
            eq(vitalEntries.submissionId, submissionId),
          ),
        )
        .orderBy(asc(vitalEntries.id));

      const first = existing[0];
      if (!first) throw HttpError.notFound('Messwert nicht gefunden.');
      if (categoryForKind(first.kind) !== category) {
        throw HttpError.validation({ category: 'Die Messart gehört nicht zu diesem Eintrag.' });
      }

      const previousHandzeichen = existing.find((row) => row.handzeichen)?.handzeichen ?? null;
      const nextHandzeichen = handzeichen ?? null;

      const changes: ChangeRecord[] = [];
      for (const row of existing) {
        const next = values[row.kind];
        if (typeof next === 'number' && next !== row.value) {
          changes.push({ field: row.kind, from: row.value, to: next });
        }
      }
      if (date !== first.observedDate) {
        changes.push({ field: 'date', from: first.observedDate, to: date });
      }
      if (time !== first.observedTime) {
        changes.push({ field: 'time', from: first.observedTime, to: time });
      }
      if (previousHandzeichen !== nextHandzeichen) {
        changes.push({ field: 'handzeichen', from: previousHandzeichen, to: nextHandzeichen });
      }

      const previousVersions = await tx
        .select()
        .from(vitalEntryRevisions)
        .where(
          and(
            eq(vitalEntryRevisions.patientId, patientId),
            eq(vitalEntryRevisions.submissionId, submissionId),
          ),
        )
        .orderBy(desc(vitalEntryRevisions.version));

      if (changes.length === 0) {
        const info = previousVersions[0]
          ? {
              version: previousVersions[0].version,
              lastChangedAt: previousVersions[0].createdAt,
              lastChangedBy: previousVersions[0].actorType,
            }
          : {};
        const unchanged = existing.map((row) => ({ ...toEntry(row), ...info }));
        return { group: groupEntries(unchanged)[0]!, revisions: previousVersions.map(toRevision) };
      }

      // A value saved before this history existed keeps its original state as
      // version 1; the correction is then version 2 and never overwrites it.
      if (previousVersions.length === 0) {
        await tx
          .insert(vitalEntryRevisions)
          .values(
            snapshot(patientId, submissionId, 1, existing, 'group', `patient:${patientId}`, first.createdAt),
          );
      }
      const nextVersion = (previousVersions[0]?.version ?? 1) + 1;

      for (const row of existing) {
        await tx
          .update(vitalEntries)
          .set({
            value: values[row.kind] as number,
            observedDate: date,
            observedTime: time,
            handzeichen: nextHandzeichen,
            ...(row.kind === 'pulse'
              ? {
                  pulseRhythm: pulseRhythm ?? null,
                  pulseSite: pulseSite ?? null,
                  pulseSiteDetail: pulseSite === 'sonstige' ? (pulseSiteDetail ?? null) : null,
                }
              : {}),
          })
          .where(eq(vitalEntries.id, row.id));
      }

      const updatedRows = await tx
        .select()
        .from(vitalEntries)
        .where(
          and(
            eq(vitalEntries.patientId, patientId),
            eq(vitalEntries.submissionId, submissionId),
          ),
        )
        .orderBy(asc(vitalEntries.id));

      await tx
        .insert(vitalEntryRevisions)
        .values(
          snapshot(patientId, submissionId, nextVersion, updatedRows, actor.type, actor.id, now),
        );

      await tx.insert(auditLog).values({
        id: randomUUID(),
        actorType: actor.type,
        actorId: actor.id,
        patientId,
        entityType: 'vital_entry',
        entityId: submissionId,
        action: 'update',
        changes: JSON.stringify(changes),
        occurredAt: now,
      });

      const revisionRows = await tx
        .select()
        .from(vitalEntryRevisions)
        .where(
          and(
            eq(vitalEntryRevisions.patientId, patientId),
            eq(vitalEntryRevisions.submissionId, submissionId),
          ),
        )
        .orderBy(asc(vitalEntryRevisions.version));

      const entries = updatedRows.map((row) => ({
        ...toEntry(row),
        version: nextVersion,
        lastChangedAt: now,
        lastChangedBy: actor.type,
      }));

      return { group: groupEntries(entries)[0]!, revisions: revisionRows.map(toRevision) };
    }),
  );
}

/** Every saved version of one submission, oldest first. */
export async function listEntryRevisions(
  patientId: string,
  submissionId: string,
): Promise<VitalEntryRevision[]> {
  const entries = await db
    .select({ id: vitalEntries.id })
    .from(vitalEntries)
    .where(
      and(eq(vitalEntries.patientId, patientId), eq(vitalEntries.submissionId, submissionId)),
    )
    .limit(1);
  if (!entries[0]) throw HttpError.notFound('Messwert nicht gefunden.');

  const rows = await db
    .select()
    .from(vitalEntryRevisions)
    .where(
      and(
        eq(vitalEntryRevisions.patientId, patientId),
        eq(vitalEntryRevisions.submissionId, submissionId),
      ),
    )
    .orderBy(asc(vitalEntryRevisions.version));

  return rows.map(toRevision);
}
