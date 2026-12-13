import { z } from 'zod';

/** Shared by the teacher dialog and the server, so both state the same rule. */
export const STUDENT_PASSWORD_MIN = 4;
export const STUDENT_PASSWORD_MAX = 80;

/**
 * The stored form of a student password: "scrypt$<32 hex salt>$<128 hex hash>".
 * Hashes in another format come from old data and can no longer be checked, so
 * they never count as a set password.
 */
const STORED_STUDENT_PASSWORD = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/;

export function isStoredStudentPassword(hash: string): boolean {
  return STORED_STUDENT_PASSWORD.test(hash);
}

export const studentPasswordSchema = z.strictObject({
  password: z
    .string({ required_error: 'Bitte ein Passwort eingeben.' })
    .trim()
    .min(STUDENT_PASSWORD_MIN, `Das Passwort braucht mindestens ${STUDENT_PASSWORD_MIN} Zeichen.`)
    .max(
      STUDENT_PASSWORD_MAX,
      `Das Passwort darf höchstens ${STUDENT_PASSWORD_MAX} Zeichen lang sein.`,
    ),
});
