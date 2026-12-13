import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PatientHeader } from '@/components/patient-header';
import { SectionTabs } from '@/components/section-tabs';
import { HttpError } from '@/lib/api-error';
import { requirePatientAccess } from '@/server/services/access';
import { hasStudentPassword } from '@/server/services/student-access';

export default async function PatientLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;

  let access;
  try {
    access = await requirePatientAccess(patientId);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }

  const isTeacher = access.actor.type === 'teacher';
  const passwordSet = isTeacher ? await hasStudentPassword(patientId) : false;

  return (
    <div className="space-y-4">
      <Link
        href="/patients"
        className="inline-flex items-center text-sm text-ink-muted hover:text-ink"
      >
        ← Zur Patientenliste
      </Link>
      <PatientHeader
        patient={access.patient}
        canEdit={isTeacher}
        studentPassword={isTeacher ? { hasPassword: passwordSet } : undefined}
      />
      <SectionTabs patientId={patientId} />
      {children}
    </div>
  );
}
