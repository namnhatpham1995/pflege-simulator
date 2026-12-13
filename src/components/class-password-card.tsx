import { PasswordDialog } from '@/components/password-dialog';

export interface ClassPasswordCardProps {
  isSet: boolean;
}

/** The one password that students type when they choose Start. */
export function ClassPasswordCard({ isSet }: ClassPasswordCardProps) {
  const label = isSet ? 'Klassen-Passwort ändern' : 'Klassen-Passwort anlegen';

  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-panel">
      <h2 className="text-sm font-semibold text-ink">Klassen-Passwort</h2>
      <p className="mb-2 text-xs text-ink-muted">
        Studierende geben dieses eine Passwort ein, wenn sie auf der Startseite <strong>Start</strong>{' '}
        wählen. {isSet ? 'Ein Klassen-Passwort ist gesetzt.' : 'Zurzeit ist keines gesetzt, Start ist offen.'}
      </p>
      <PasswordDialog
        buttonLabel={label}
        title={label}
        description="Dieses Passwort gilt für die ganze Klasse. Daneben kann jeder Patient ein eigenes Passwort bekommen. Das Passwort wird gespeichert, aber nie wieder angezeigt."
        submitLabel="Speichern"
        endpoint="/api/class-access"
        hasPassword={isSet}
        removable={isSet}
      />
    </div>
  );
}
