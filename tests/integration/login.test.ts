import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loginAttempts, patients, sessions, studentGroups } from '@/db/schema';
import { HttpError } from '@/lib/api-error';
import { resetEnvCache } from '@/lib/env';
import type { Actor } from '@/lib/types';
import { GENERIC_LOGIN_FAILURE, login } from '@/server/auth/login';
import { anonymousActor, requirePatientAccess } from '@/server/services/access';
import {
  hasStudentPassword,
  listStudentPasswordStates,
  setStudentPassword,
} from '@/server/services/student-access';
import { appDatabase } from '../helpers/database';
import type { Database } from '@/db/client';

let db: Database;
const originalPassword = process.env.TEACHER_PASSWORD;
const originalSecret = process.env.SESSION_SECRET;

async function expectHttpError(promise: Promise<unknown>, status: number, code?: string) {
  try {
    await promise;
    throw new Error('expected the call to fail');
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(status);
    if (code) expect((error as HttpError).code).toBe(code);
    return error as HttpError;
  }
}

beforeAll(async () => {
  db = await appDatabase();
});

beforeEach(async () => {
  await db.delete(loginAttempts);
  await db.delete(sessions);
});

afterEach(() => {
  process.env.TEACHER_PASSWORD = originalPassword;
  process.env.SESSION_SECRET = originalSecret;
  resetEnvCache();
});

afterAll(async () => {
  const { closeDatabase } = await import('@/db/client');
  await closeDatabase();
});

describe('teacher login', () => {
  it('accepts the configured teacher password and issues a session', async () => {
    const result = await login('lehrer-test-passwort', { ip: '10.0.1.1' });
    expect(result.actor).toMatchObject({ type: 'teacher', id: 'teacher' });
    expect(result.session.token).toHaveLength(43);

    const rows = await db.select().from(sessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actorType).toBe('teacher');
    expect(rows[0]?.idHash).not.toBe(result.session.token);
  });

  it('accepts a short, simple phrase', async () => {
    process.env.TEACHER_PASSWORD = 'kurz';
    resetEnvCache();

    const result = await login('kurz', { ip: '10.0.1.2' });
    expect(result.actor.type).toBe('teacher');
  });

  it('rejects a wrong password with one generic 401 and no cookie data', async () => {
    const error = await expectHttpError(login('falsch', { ip: '10.0.1.3' }), 401, 'UNAUTHENTICATED');
    expect(error.message).toBe(GENERIC_LOGIN_FAILURE);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it('reports 429 with a retry time on the fifth failed attempt', async () => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expectHttpError(login('falsch', { ip: '10.0.1.4' }), 401);
    }
    const error = await expectHttpError(
      login('falsch', { ip: '10.0.1.4' }),
      429,
      'RATE_LIMITED',
    );
    expect(error.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps a correct password from bypassing an exhausted window', async () => {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expectHttpError(login('falsch', { ip: '10.0.1.5' }), attempt === 5 ? 429 : 401);
    }
    await expectHttpError(login('lehrer-test-passwort', { ip: '10.0.1.5' }), 429);
  });

  it('clears the failure counter after a successful login', async () => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await expectHttpError(login('falsch', { ip: '10.0.1.6' }), 401);
    }
    await login('lehrer-test-passwort', { ip: '10.0.1.6' });

    const remaining = await db.select().from(loginAttempts);
    expect(remaining.every((row) => row.key !== 'code:login')).toBe(true);

    await expectHttpError(login('falsch', { ip: '10.0.1.7' }), 401);
  });
});

describe('student login', () => {
  const teacher: Actor = { type: 'teacher', id: 'teacher', displayName: 'Lehrkraft' };

  beforeAll(async () => {
    const now = new Date().toISOString();
    await db
      .insert(patients)
      .values({
        id: 'p-login',
        displayName: 'Frau Ebert (Zimmer 105)',
        dateOfBirth: '1969-04-12',
        createdAt: now,
      })
      .onConflictDoNothing();
  });

  it('accepts the student password the teacher set and opens that patient', async () => {
    await setStudentPassword(teacher, 'p-login', { password: 'zimmer105' });

    const result = await login('zimmer105', { ip: '10.0.2.1' });
    expect(result.actor).toMatchObject({ type: 'group', patientId: 'p-login' });
    expect(result.redirectTo).toBe('/patients/p-login/dashboard');

    const request = new Request('http://localhost/api', {
      headers: { cookie: `pflege_session=${result.session.token}` },
    });
    const access = await requirePatientAccess('p-login', request);
    expect(access.actor).toMatchObject({
      type: 'group',
      id: result.actor.id,
      patientId: 'p-login',
    });
  });

  it('replaces an existing password', async () => {
    await setStudentPassword(teacher, 'p-login', { password: 'neu1054' });

    await expectHttpError(login('zimmer105', { ip: '10.0.2.2' }), 401);
    const result = await login('neu1054', { ip: '10.0.2.3' });
    expect(result.actor.type).toBe('group');
  });

  it('refuses a short password and a non-teacher actor', async () => {
    await expectHttpError(setStudentPassword(teacher, 'p-login', { password: 'abc' }), 400);
    await expectHttpError(
      setStudentPassword(anonymousActor('p-login'), 'p-login', { password: 'langgenug' }),
      403,
    );
  });

  it('keeps a password of one patient away from the other patients', async () => {
    const now = new Date().toISOString();
    await db
      .insert(patients)
      .values([
        { id: 'p-a', displayName: 'Frau A', dateOfBirth: null, createdAt: now },
        { id: 'p-b', displayName: 'Frau B', dateOfBirth: null, createdAt: now },
      ])
      .onConflictDoNothing();

    await setStudentPassword(teacher, 'p-a', { password: 'nur-fuer-a' });

    expect(await hasStudentPassword('p-a')).toBe(true);
    expect(await hasStudentPassword('p-b')).toBe(false);
    const states = await listStudentPasswordStates();
    expect(states['p-a']).toBe(true);
    expect(states['p-b']).toBe(false);

    const result = await login('nur-fuer-a', { ip: '10.0.2.10' });
    expect(result.actor).toMatchObject({ type: 'group', patientId: 'p-a' });
  });

  it('counts no password where an old hash format is stored', async () => {
    const now = new Date().toISOString();
    await db
      .insert(patients)
      .values({ id: 'p-legacy', displayName: 'Frau Alt', dateOfBirth: null, createdAt: now })
      .onConflictDoNothing();
    await db
      .insert(studentGroups)
      .values({
        id: 'g-legacy',
        displayName: 'Gruppe alt',
        patientId: 'p-legacy',
        accessCodeHash: `scrypt$16384$8$1$${'a'.repeat(32)}$${'b'.repeat(64)}`,
        isActive: 1,
      })
      .onConflictDoNothing();

    expect(await hasStudentPassword('p-legacy')).toBe(false);
    expect((await listStudentPasswordStates())['p-legacy']).toBe(false);
    await expectHttpError(login('a'.repeat(32), { ip: '10.0.2.9' }), 401);
  });

  it('keeps the teacher password independent of the student passwords', async () => {
    const result = await login('lehrer-test-passwort', { ip: '10.0.2.4' });
    expect(result.actor.type).toBe('teacher');
    expect(result.redirectTo).toBe('/teacher');
  });
});
