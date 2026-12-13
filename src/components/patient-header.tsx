import { PatientDetailsDialog } from '@/components/patient-details-dialog';
import { StudentPasswordDialog } from '@/components/student-password-dialog';
import { formatDe } from '@/lib/date';
import { patientLabel } from '@/lib/patients';
import type { PatientSummary } from '@/lib/types';

export interface PatientHeaderProps {
  patient: PatientSummary;
  canEdit: boolean;
  /** Only the teacher gets the student password control, so it stays optional. */
  studentPassword?: { hasPassword: boolean };
}

export function PatientHeader({ patient, canEdit, studentPassword }: PatientHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line bg-surface p-4 shadow-panel">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Fiktiver Patient
        </p>
        <h1 className="text-xl font-semibold text-ink">{patientLabel(patient)}</h1>
        <p className="text-xs text-ink-muted">
          {patient.dateOfBirth
            ? `Geburtsdatum: ${formatDe(patient.dateOfBirth)}`
            : 'Geburtsdatum nicht angegeben'}
        </p>
      </div>
      {canEdit ? (
        <div className="flex flex-col items-start gap-2">
          <PatientDetailsDialog patient={patient} />
          {studentPassword ? (
            <div>
              <StudentPasswordDialog
                patientId={patient.id}
                patientName={patient.displayName}
                hasPassword={studentPassword.hasPassword}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
