import { NextResponse } from 'next/server';
import { toErrorResponse } from '@/lib/api-error';
import { requirePatientAccess } from '@/server/services/access';
import { listEntryRevisions } from '@/server/services/vitals';

interface RouteContext {
  params: Promise<{ patientId: string; submissionId: string }>;
}

/** The saved versions of one measurement, oldest first. */
export async function GET(request: Request, { params }: RouteContext): Promise<Response> {
  try {
    const { patientId, submissionId } = await params;
    await requirePatientAccess(patientId, request);

    const revisions = await listEntryRevisions(patientId, submissionId);
    return NextResponse.json({ revisions }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
