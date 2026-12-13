import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { appSettings, auditLog } from '@/db/schema';
import { HttpError } from '@/lib/api-error';
import { CLASS_ACCESS_TTL_MS } from '@/lib/class-access';
import type { Actor } from '@/lib/types';
import { createClassAccessCookie, verifyClassAccessValue } from '@/server/auth/class-access';
import {
  clearClassPassword,
  isClassPasswordSet,
  setClassPassword,
  verifyClassPassword,
} from '@/server/services/class-access';
import { appDatabase } from '../helpers/database';
import type { Database } from '@/db/client';

let db: Database;

const teacher: Actor = { type: 'teacher', id: 'teacher', displayName: 'Lehrkraft' };
const student: Actor = {
  type: 'group',
  id: 'group-1',
  displayName: 'Gruppe 1',
  patientId: 'p-1',
};

async function expectHttpError(promise: Promise<unknown>, status: number) {
  try {
    await promise;
    throw new Error('expected the call to fail');
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(status);
  }
}

beforeAll(async () => {
  db = await appDatabase();
});

beforeEach(async () => {
  await db.delete(appSettings);
  await db.delete(auditLog);
});

afterAll(async () => {
  const { closeDatabase } = await import('@/db/client');
  await closeDatabase();
});

describe('class password', () => {
  it('is absent at first, so Start asks for nothing', async () => {
    expect(await isClassPasswordSet()).toBe(false);
    expect(await verifyClassPassword('irgendwas')).toBe(false);
  });

  it('accepts the password the teacher set and rejects a wrong one', async () => {
    await setClassPassword(teacher, { password: 'kurs-2026' });

    expect(await isClassPasswordSet()).toBe(true);
    expect(await verifyClassPassword('kurs-2026')).toBe(true);
    expect(await verifyClassPassword('kurs-2025')).toBe(false);
  });

  it('replaces an existing class password', async () => {
    await setClassPassword(teacher, { password: 'kurs-2026' });
    await setClassPassword(teacher, { password: 'kurs-2027' });

    expect(await verifyClassPassword('kurs-2026')).toBe(false);
    expect(await verifyClassPassword('kurs-2027')).toBe(true);
  });

  it('refuses a short password and a student actor', async () => {
    await expectHttpError(setClassPassword(teacher, { password: 'abc' }), 400);
    await expectHttpError(setClassPassword(student, { password: 'langgenug' }), 403);
  });

  it('can be removed, so Start is open again', async () => {
    await setClassPassword(teacher, { password: 'kurs-2026' });
    await clearClassPassword(teacher);

    expect(await isClassPasswordSet()).toBe(false);
    expect(await verifyClassPassword('kurs-2026')).toBe(false);
  });
});

describe('class access cookie', () => {
  it('accepts the cookie it just created', () => {
    const cookie = createClassAccessCookie();
    expect(verifyClassAccessValue(cookie.value)).toBe(true);
  });

  it('rejects an expired cookie', () => {
    const now = Date.now();
    const cookie = createClassAccessCookie(now);
    expect(verifyClassAccessValue(cookie.value, now + CLASS_ACCESS_TTL_MS + 1)).toBe(false);
  });

  it('rejects a changed or missing cookie', () => {
    const cookie = createClassAccessCookie();
    expect(verifyClassAccessValue(`${cookie.value}x`)).toBe(false);
    expect(verifyClassAccessValue(undefined)).toBe(false);
    expect(verifyClassAccessValue('kein-cookie')).toBe(false);
  });
});
