import { z } from 'zod';

/** Shared by the teacher dialog and the server, so both state the same rule. */
export const STUDENT_PASSWORD_MIN = 4;
export const STUDENT_PASSWORD_MAX = 80;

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
