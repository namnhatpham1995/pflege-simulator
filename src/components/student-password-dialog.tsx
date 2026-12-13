import { PasswordDialog } from '@/components/password-dialog';

export interface StudentPasswordDialogProps {
  patientId: string;
  patientName: string;
  hasPassword: boolean;
}

/** The teacher sets, replaces or removes the optional password of one patient. */
export function StudentPasswordDialog({
  patientId,
  patientName,
  hasPassword,
}: StudentPasswordDialogProps) {
  const label = hasPassword ? 'Schüler-Passwort ändern' : 'Schüler-Passwort anlegen';

  return (
    <PasswordDialog
      buttonLabel={label}
      title={label}
      description={`${patientName}: Mit diesem Passwort öffnet eine Studentin oder ein Student genau diesen Patienten. Ohne Passwort bleibt der Patient für alle offen. Das Passwort wird gespeichert, aber nie wieder angezeigt.`}
      submitLabel="Speichern"
      endpoint={`/api/patients/${patientId}/student-access`}
      hasPassword={hasPassword}
      removable={hasPassword}
    />
  );
}
