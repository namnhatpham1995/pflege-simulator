import { NextResponse } from 'next/server';
import { HttpError, toErrorResponse } from '@/lib/api-error';
import { assertSameOrigin, requirePatientAccess, requireTeacher } from '@/server/services/access';
import { setStudentPassword } from '@/server/services/student-access';

interface RouteContext {
  params: Promise<{ patientId: string }>;
}

/** Teacher-only: create or replace the student password of this patient. */
export async function POST(request: Request, { params }: RouteContext): Promise<Response> {
  try {
    const { patientId } = await params;
    assertSameOrigin(request);
    await requirePatientAccess(patientId, request);
    const actor = await requireTeacher(request);
    const body = await request.json().catch(() => {
      throw HttpError.validation({ _: 'Der Anfragekörper ist kein gültiges JSON.' });
    });

    const studentAccess = await setStudentPassword(actor, patientId, body);
    return NextResponse.json({ studentAccess }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
