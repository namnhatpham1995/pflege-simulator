import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { isStoredStudentPassword } from '@/lib/validation/student-access';

/** scrypt with a per-password salt; the hash is all that is ever stored. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

/** False for an empty hash and for a hash in a format this build cannot check. */
export function passwordMatchesHash(password: string, stored: string): boolean {
  if (!isStoredStudentPassword(stored)) return false;
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash!, 'hex');
  const actual = scryptSync(password, salt!, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
