import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from '@/lib/api-error';
import { getEnv } from '@/lib/env';
import type { Actor } from '@/lib/types';
import { findStudentByPassword } from '@/server/services/student-access';
import {
  assertLoginAllowed,
  clearCodeAttempts,
  registerFailedAttempt,
  type AttemptKeys,
} from './rate-limit';
import { createSession, type CreatedSession } from './session';

export const GENERIC_LOGIN_FAILURE = 'Das Passwort ist falsch.';

export interface LoginContext {
  /** Client address used for the backstop rate limit; never stored in cleartext. */
  ip: string;
}

export interface LoginSuccess {
  actor: Actor;
  session: CreatedSession;
  /** Where the signed-in person starts: teacher console or patient dashboard. */
  redirectTo: string;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Constant-time comparison of two strings of any length. */
function passwordMatches(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const LOGIN_CODE_KEY = 'code:login';

/**
 * One password field, two kinds of account: the teacher password from the
 * environment and the student password the teacher set for a patient. A wrong
 * password is one generic failure and one shared throttle window.
 */
export async function login(password: string, context: LoginContext): Promise<LoginSuccess> {
  if (!password) throw HttpError.validation({ password: 'Bitte das Passwort eingeben.' });

  const keys: AttemptKeys = {
    codeKey: LOGIN_CODE_KEY,
    ipKey: `ip:${sha256(context.ip)}`,
  };
  await assertLoginAllowed(keys);

  const env = getEnv();
  if (passwordMatches(password, env.TEACHER_PASSWORD)) {
    await clearCodeAttempts(keys.codeKey);
    const actor: Actor = {
      type: 'teacher',
      id: 'teacher',
      displayName: env.TEACHER_DISPLAY_NAME,
    };
    return { actor, session: await createSession(actor), redirectTo: '/teacher' };
  }

  const student = await findStudentByPassword(password);
  if (student) {
    await clearCodeAttempts(keys.codeKey);
    return {
      actor: student.actor,
      session: await createSession(student.actor),
      redirectTo: `/patients/${student.patientId}/dashboard`,
    };
  }

  await registerFailedAttempt(keys);
  throw HttpError.unauthenticated(GENERIC_LOGIN_FAILURE);
}
