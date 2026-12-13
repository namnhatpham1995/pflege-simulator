import { NextResponse } from 'next/server';
import { HttpError, toErrorResponse } from '@/lib/api-error';
import { assertSameOrigin, requireTeacher } from '@/server/services/access';
import { clearClassPassword, setClassPassword } from '@/server/services/class-access';

/** Teacher-only: set or replace the class password that Start asks for. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const actor = await requireTeacher(request);
    const body = await request.json().catch(() => {
      throw HttpError.validation({ _: 'Der Anfragekörper ist kein gültiges JSON.' });
    });

    await setClassPassword(actor, body);
    return NextResponse.json({ isSet: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Teacher-only: remove the class password, so Start asks for nothing again. */
export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const actor = await requireTeacher(request);
    await clearClassPassword(actor);
    return NextResponse.json({ isSet: false }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
