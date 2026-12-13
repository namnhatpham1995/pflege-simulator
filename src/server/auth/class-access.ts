import { createHmac, timingSafeEqual } from 'node:crypto';
import { CLASS_ACCESS_TTL_MS, CLASS_COOKIE_NAME } from '@/lib/class-access';
import { getEnv } from '@/lib/env';
import { readCookieValue } from './session';

/**
 * The class cookie holds only an expiry time and a keyed signature, so it tells
 * that a browser typed the class password without storing the password or a
 * session row.
 */
function signatureFor(expiresAt: string): string {
  return createHmac('sha256', getEnv().SESSION_SECRET)
    .update(`class:${expiresAt}`)
    .digest('base64url');
}

export function createClassAccessCookie(now = Date.now()): { value: string; maxAge: number } {
  const expiresAt = String(now + CLASS_ACCESS_TTL_MS);
  return {
    value: `${expiresAt}.${signatureFor(expiresAt)}`,
    maxAge: Math.floor(CLASS_ACCESS_TTL_MS / 1000),
  };
}

export function verifyClassAccessValue(value: string | undefined, now = Date.now()): boolean {
  if (!value) return false;
  const separator = value.indexOf('.');
  if (separator === -1) return false;

  const expiresAt = value.slice(0, separator);
  const given = value.slice(separator + 1);
  if (!/^\d+$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= now) return false;

  const expected = signatureFor(expiresAt);
  const givenBytes = Buffer.from(given);
  const expectedBytes = Buffer.from(expected);
  return (
    givenBytes.length === expectedBytes.length && timingSafeEqual(givenBytes, expectedBytes)
  );
}

export function classAccessCookieOptions(maxAge: number): {
  httpOnly: true;
  sameSite: 'lax';
  path: string;
  secure: boolean;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge,
  };
}

/** True when this browser typed the class password and the cookie has not expired. */
export async function hasClassAccess(request?: Request): Promise<boolean> {
  if (request) {
    return verifyClassAccessValue(
      readCookieValue(request.headers.get('cookie'), CLASS_COOKIE_NAME),
    );
  }
  const { cookies } = await import('next/headers');
  const store = await cookies();
  return verifyClassAccessValue(store.get(CLASS_COOKIE_NAME)?.value);
}
