import { NextResponse } from 'next/server';
import { HttpError, toErrorResponse } from '@/lib/api-error';
import { assertSameOrigin, requirePatientAccess } from '@/server/services/access';
import { updateEntries } from '@/server/services/vitals';

interface RouteContext {
  params: Promise<{ patientId: string; submissionId: string }>;
}

/**
 * Corrects one saved submission. Nothing is ever deleted: every correction
 * keeps the earlier version and records who changed it.
 */
export async function PATCH(request: Request, { params }: RouteContext): Promise<Response> {
  try {
    const { patientId, submissionId } = await params;
    assertSameOrigin(request);
    const access = await requirePatientAccess(patientId, request);
    const body = await request.json().catch(() => {
      throw HttpError.validation({ _: 'Der Anfragekörper ist kein gültiges JSON.' });
    });

    const result = await updateEntries(access.actor, patientId, submissionId, body);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
