import { ageInYears } from '@/lib/date';

export interface PatientLabelInput {
  displayName: string;
  dateOfBirth: string | null;
}

/**
 * The name with room and age, e.g. "Frau Ebert (Zimmer 105) (57J)". The age is
 * left out when no date of birth is stored, so nothing becomes an invented age.
 */
export function patientLabel(patient: PatientLabelInput, today?: string): string {
  const age = patient.dateOfBirth ? ageInYears(patient.dateOfBirth, today) : null;
  return age === null ? patient.displayName : `${patient.displayName} (${age}J)`;
}
