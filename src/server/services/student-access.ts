import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { auditLog, patients, studentGroups } from '@/db/schema';
import { HttpError, validationErrorFromZod } from '@/lib/api-error';
import type { Actor } from '@/lib/types';
import { isStoredStudentPassword, studentPasswordSchema } from '@/lib/validation/student-access';
import { serialiseWrites } from '@/server/write-queue';

/** scrypt with a per-password salt; the hash is all that is ever stored. */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function passwordMatches(password: string, stored: string): boolean {
  if (!isStoredStudentPassword(stored)) return false;
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash!, 'hex');
  const actual = scryptSync(password, salt!, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface StudentPasswordState {
  patientId: string;
  hasPassword: boolean;
}

/**
 * Which patients have a usable student password. Only the stored hash prefix is
 * checked, never the password itself; a hash in an old format counts as unset
 * because it cannot be verified any more.
 */
export async function listStudentPasswordStates(): Promise<Record<string, boolean>> {
  const [patientRows, groupRows] = await Promise.all([
    db.select({ id: patients.id }).from(patients),
    db
      .select({
        patientId: studentGroups.patientId,
        isActive: studentGroups.isActive,
        accessCodeHash: studentGroups.accessCodeHash,
      })
      .from(studentGroups),
  ]);

  // Every patient is listed, so a caller never has to read an absent key as "no".
  const states: Record<string, boolean> = Object.fromEntries(
    patientRows.map((row) => [row.id, false]),
  );
  for (const row of groupRows) {
    states[row.patientId] = row.isActive === 1 && isStoredStudentPassword(row.accessCodeHash);
  }
  return states;
}

/** True when the patient has a usable student password. */
export async function hasStudentPassword(patientId: string): Promise<boolean> {
  const rows = await db
    .select({ isActive: studentGroups.isActive, accessCodeHash: studentGroups.accessCodeHash })
    .from(studentGroups)
    .where(eq(studentGroups.patientId, patientId))
    .limit(1);
  const row = rows[0];
  return Boolean(row && row.isActive === 1 && isStoredStudentPassword(row.accessCodeHash));
}

/** Teacher-only: create the student password of one patient, or replace it. */
export async function setStudentPassword(
  actor: Actor,
  patientId: string,
  input: unknown,
): Promise<StudentPasswordState> {
  if (actor.type !== 'teacher') {
    throw HttpError.forbidden('Nur die Lehrkraft darf Schüler-Passwörter ändern.');
  }

  const parsed = studentPasswordSchema.safeParse(input);
  if (!parsed.success) throw validationErrorFromZod(parsed.error);

  const patientRows = await db
    .select({ id: patients.id, displayName: patients.displayName })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  const patient = patientRows[0];
  if (!patient) throw HttpError.notFound('Patient nicht gefunden.');

  const passwordHash = hashPassword(parsed.data.password);
  const now = new Date().toISOString();

  return serialiseWrites(() =>
    db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: studentGroups.id })
        .from(studentGroups)
        .where(eq(studentGroups.patientId, patientId))
        .limit(1);

      const groupId = existing[0]?.id ?? randomUUID();
      if (existing[0]) {
        await tx
          .update(studentGroups)
          .set({ accessCodeHash: passwordHash, isActive: 1 })
          .where(eq(studentGroups.id, groupId));
      } else {
        await tx.insert(studentGroups).values({
          id: groupId,
          displayName: patient.displayName,
          patientId,
          accessCodeHash: passwordHash,
          isActive: 1,
        });
      }

      await tx.insert(auditLog).values({
        id: randomUUID(),
        actorType: actor.type,
        actorId: actor.id,
        patientId,
        entityType: 'student_group',
        entityId: groupId,
        action: 'set_student_password',
        changes: JSON.stringify([{ field: 'password', from: null, to: 'geändert' }]),
        occurredAt: now,
      });

      return { patientId, hasPassword: true };
    }),
  );
}

export interface StudentLogin {
  actor: Actor;
  patientId: string;
}

/** The group whose password was typed; null when no patient password matches. */
export async function findStudentByPassword(password: string): Promise<StudentLogin | null> {
  if (!password) return null;
  const rows = await db
    .select({
      id: studentGroups.id,
      displayName: studentGroups.displayName,
      patientId: studentGroups.patientId,
      accessCodeHash: studentGroups.accessCodeHash,
    })
    .from(studentGroups)
    .where(eq(studentGroups.isActive, 1));

  for (const row of rows) {
    if (!passwordMatches(password, row.accessCodeHash)) continue;
    return {
      patientId: row.patientId,
      actor: {
        type: 'group',
        id: row.id,
        displayName: row.displayName,
        patientId: row.patientId,
      },
    };
  }
  return null;
}
