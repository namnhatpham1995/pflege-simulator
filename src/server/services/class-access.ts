import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { appSettings, auditLog } from '@/db/schema';
import { HttpError, validationErrorFromZod } from '@/lib/api-error';
import type { Actor } from '@/lib/types';
import { isStoredStudentPassword, studentPasswordSchema } from '@/lib/validation/student-access';
import { hashPassword, passwordMatchesHash } from '@/server/auth/password';
import { serialiseWrites } from '@/server/write-queue';

const CLASS_PASSWORD_KEY = 'class_password_hash';

export async function readClassPasswordHash(): Promise<string | null> {
  const rows = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, CLASS_PASSWORD_KEY))
    .limit(1);
  const value = rows[0]?.value;
  return value && isStoredStudentPassword(value) ? value : null;
}

/** True when the teacher set a class password, so Start asks for it. */
export async function isClassPasswordSet(): Promise<boolean> {
  return (await readClassPasswordHash()) !== null;
}

/** False when no class password is set, so no password opens the class. */
export async function verifyClassPassword(password: string): Promise<boolean> {
  const hash = await readClassPasswordHash();
  if (!hash) return false;
  return passwordMatchesHash(password, hash);
}

function assertTeacher(actor: Actor): void {
  if (actor.type !== 'teacher') {
    throw HttpError.forbidden('Nur die Lehrkraft darf das Klassen-Passwort ändern.');
  }
}

/** The audit row goes into the caller's transaction, never into the outer client. */
function classPasswordAudit(
  actor: Actor,
  action: 'set_class_password' | 'clear_class_password',
): typeof auditLog.$inferInsert {
  return {
    id: randomUUID(),
    actorType: actor.type,
    actorId: actor.id,
    patientId: null,
    entityType: 'app_setting',
    entityId: CLASS_PASSWORD_KEY,
    action,
    changes: JSON.stringify([
      {
        field: 'class_password',
        from: action === 'set_class_password' ? null : 'gesetzt',
        to: action === 'set_class_password' ? 'gesetzt' : null,
      },
    ]),
    occurredAt: new Date().toISOString(),
  };
}

/** Teacher-only: set the class password, or replace it. */
export async function setClassPassword(actor: Actor, input: unknown): Promise<void> {
  assertTeacher(actor);
  const parsed = studentPasswordSchema.safeParse(input);
  if (!parsed.success) throw validationErrorFromZod(parsed.error);

  const value = hashPassword(parsed.data.password);
  const now = new Date().toISOString();

  await serialiseWrites(() =>
    db.transaction(async (tx) => {
      await tx
        .insert(appSettings)
        .values({ key: CLASS_PASSWORD_KEY, value, updatedAt: now })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value, updatedAt: now },
        });
      await tx.insert(auditLog).values(classPasswordAudit(actor, 'set_class_password'));
    }),
  );
}

/** Teacher-only: remove the class password, so Start needs no password again. */
export async function clearClassPassword(actor: Actor): Promise<void> {
  assertTeacher(actor);

  await serialiseWrites(() =>
    db.transaction(async (tx) => {
      await tx.delete(appSettings).where(eq(appSettings.key, CLASS_PASSWORD_KEY));
      await tx.insert(auditLog).values(classPasswordAudit(actor, 'clear_class_password'));
    }),
  );
}
