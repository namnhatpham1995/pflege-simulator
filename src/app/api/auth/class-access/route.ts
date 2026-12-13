import { NextResponse } from 'next/server';
import { z } from 'zod';
import { HttpError, parseJsonBody, toErrorResponse } from '@/lib/api-error';
import { CLASS_COOKIE_NAME } from '@/lib/class-access';
import { assertSameOrigin } from '@/server/services/access';
import { verifyClassPassword } from '@/server/services/class-access';
import {
  assertLoginAllowed,
  clearCodeAttempts,
  registerFailedAttempt,
  type AttemptKeys,
} from '@/server/auth/rate-limit';
import { classAccessCookieOptions, createClassAccessCookie } from '@/server/auth/class-access';

const bodySchema = z.strictObject({
  password: z.string({ required_error: 'Bitte das Klassen-Passwort eingeben.' }).min(1),
});

const CLASS_CODE_KEY = 'code:class';

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** A student types the class password; the reply sets the access cookie. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const body = await parseJsonBody(request, bodySchema);
    const keys: AttemptKeys = { codeKey: CLASS_CODE_KEY, ipKey: `ip:${clientIp(request)}` };
    await assertLoginAllowed(keys);

    if (!(await verifyClassPassword(body.password))) {
      await registerFailedAttempt(keys);
      throw HttpError.unauthenticated('Das Klassen-Passwort ist falsch.');
    }

    await clearCodeAttempts(keys.codeKey);
    const cookie = createClassAccessCookie();
    const response = NextResponse.json(
      { redirectTo: '/patients' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.cookies.set(CLASS_COOKIE_NAME, cookie.value, classAccessCookieOptions(cookie.maxAge));
    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}
