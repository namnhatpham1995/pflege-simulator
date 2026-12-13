import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getRange, POST as createEntry } from '@/app/api/patients/[patientId]/vitals/route';
import { PATCH as updateEntry } from '@/app/api/patients/[patientId]/vitals/[submissionId]/route';
import { GET as getRevisions } from '@/app/api/patients/[patientId]/vitals/[submissionId]/revisions/route';
import { patients, vitalEntries } from '@/db/schema';
import { createSession } from '@/server/auth/session';
import type { Actor } from '@/lib/types';
import { appDatabase } from '../helpers/database';
import type { Database } from '@/db/client';

let db: Database;
let teacherToken = '';
let submissionId = '';

const ORIGIN = 'http://localhost:3000';

function ctx(patientId: string, submission = '') {
  return { params: Promise.resolve({ patientId, submissionId: submission }) };
}

function post(body: unknown, options: { cookie?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.origin !== null) headers.origin = options.origin ?? ORIGIN;
  if (options.cookie) headers.cookie = options.cookie;
  return new Request(`${ORIGIN}/api/patients/p-1/vitals`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function patch(body: unknown, options: { cookie?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.origin !== null) headers.origin = options.origin ?? ORIGIN;
  if (options.cookie) headers.cookie = options.cookie;
  return new Request(`${ORIGIN}/api/patients/p-1/vitals/${submissionId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  });
}

function revisionsRequest(options: { cookie?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.cookie = options.cookie;
  return new Request(`${ORIGIN}/api/patients/p-1/vitals/${submissionId}/revisions`, {
    headers,
  });
}

beforeAll(async () => {
  db = await appDatabase();
  const now = new Date().toISOString();
  await db.insert(patients).values([
    { id: 'p-1', displayName: 'Frau Albrecht', createdAt: now },
    { id: 'p-2', displayName: 'Herr Brandt', createdAt: now },
  ]);
  const teacher: Actor = { type: 'teacher', id: 'teacher', displayName: 'Test-Lehrkraft' };
  teacherToken = (await createSession(teacher)).token;
});

afterAll(async () => {
  const { closeDatabase } = await import('@/db/client');
  await closeDatabase();
});

describe('GET vitals route', () => {
  it('requires from and to', async () => {
    const response = await getRange(
      new Request(`${ORIGIN}/api/patients/p-1/vitals`),
      ctx('p-1'),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('VALIDATION');
  });

  it('serves an anonymous range read', async () => {
    const response = await getRange(
      new Request(`${ORIGIN}/api/patients/p-1/vitals?from=2026-11-10&to=2026-11-16`),
      ctx('p-1'),
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(Array.isArray(payload.entries)).toBe(true);
  });

  it('answers 404 for an unknown patient', async () => {
    const response = await getRange(
      new Request(`${ORIGIN}/api/patients/missing/vitals?from=2026-11-10&to=2026-11-16`),
      ctx('missing'),
    );
    expect(response.status).toBe(404);
  });
});

describe('POST vitals route', () => {
  it('requires a measurement site for a pulse', async () => {
    const response = await createEntry(
      post({ category: 'puls', values: { pulse: 70 }, date: '2026-11-12', time: '09:15' }),
      ctx('p-1'),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.fields.pulseSite).toBe('Bitte einen Messort wählen.');
  });

  it('rejects a foreign or missing origin', async () => {
    const foreign = await createEntry(
      post({ category: 'puls', values: { pulse: 70 }, date: '2026-11-12', time: '09:15' }, { origin: 'https://evil.example' }),
      ctx('p-1'),
    );
    expect(foreign.status).toBe(403);
    expect((await foreign.json()).error.code).toBe('ORIGIN');

    const missing = await createEntry(
      post({ category: 'puls', values: { pulse: 70 }, date: '2026-11-12', time: '09:15' }, { origin: null }),
      ctx('p-1'),
    );
    expect(missing.status).toBe(403);
  });

  it('creates an anonymous entry with 201', async () => {
    const response = await createEntry(
      post({ category: 'blutdruck', values: { systolic: 120, diastolic: 80 }, date: '2026-11-12', time: '08:00' }),
      ctx('p-1'),
    );
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.entries).toHaveLength(2);
    expect(payload.groups[0].values).toEqual({ systolic: 120, diastolic: 80 });
    submissionId = payload.entries[0].submissionId;
  });

  it('rejects an invalid pair without writing a row', async () => {
    const response = await createEntry(
      post({ category: 'blutdruck', values: { systolic: 120 }, date: '2026-11-12', time: '09:00' }),
      ctx('p-1'),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.fields.diastolic).toBeTruthy();
  });

  it('accepts a teacher entry with 201', async () => {
    const response = await createEntry(
      post(
        {
          category: 'puls',
          values: { pulse: 70 },
          date: '2026-11-12',
          time: '10:00',
          pulseRhythm: 'rhythmisch',
          pulseSite: 'radialis',
        },
        { cookie: `pflege_session=${teacherToken}` },
      ),
      ctx('p-1'),
    );
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.entries).toHaveLength(1);
    expect(payload.groups[0].values).toEqual({ pulse: 70 });
  });
});

describe('PATCH vitals route', () => {
  it('corrects the pair, keeps the old version and answers 404 for an unknown entry', async () => {
    const response = await updateEntry(
      patch({ category: 'blutdruck', values: { systolic: 118, diastolic: 78 }, date: '2026-11-12', time: '08:00' }),
      ctx('p-1', submissionId),
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.group.values).toEqual({ systolic: 118, diastolic: 78 });
    expect(payload.group.version).toBe(2);

    const revisions = await getRevisions(revisionsRequest(), ctx('p-1', submissionId));
    expect(revisions.status).toBe(200);
    const history = await revisions.json();
    expect(history.revisions.map((revision: { version: number }) => revision.version)).toEqual([1, 2]);

    const unknown = await updateEntry(
      patch({ category: 'blutdruck', values: { systolic: 110, diastolic: 70 }, date: '2026-11-12', time: '08:00' }),
      ctx('p-1', 'missing-submission'),
    );
    expect(unknown.status).toBe(404);
    expect(await db.select().from(vitalEntries)).toHaveLength(3);
  });

  it('tags a teacher correction and rejects a foreign origin', async () => {
    const created = await createEntry(
      post({
        category: 'puls',
        values: { pulse: 66 },
        date: '2026-11-12',
        time: '11:00',
        pulseRhythm: 'rhythmisch',
        pulseSite: 'radialis',
      }),
      ctx('p-1'),
    );
    const id = (await created.json()).entries[0].submissionId;

    const foreign = await updateEntry(
      patch(
        { category: 'puls', values: { pulse: 64 }, date: '2026-11-12', time: '11:00', pulseRhythm: 'rhythmisch', pulseSite: 'radialis' },
        { cookie: `pflege_session=${teacherToken}`, origin: 'https://evil.example' },
      ),
      ctx('p-1', id),
    );
    expect(foreign.status).toBe(403);

    const response = await updateEntry(
      patch(
        { category: 'puls', values: { pulse: 64 }, date: '2026-11-12', time: '11:00', pulseRhythm: 'rhythmisch', pulseSite: 'radialis' },
        { cookie: `pflege_session=${teacherToken}` },
      ),
      ctx('p-1', id),
    );
    expect(response.status).toBe(200);

    submissionId = id;
    const history = await (await getRevisions(revisionsRequest(), ctx('p-1', id))).json();
    expect(history.revisions.map((revision: { actorType: string }) => revision.actorType)).toEqual([
      'group',
      'teacher',
    ]);
  });
});
