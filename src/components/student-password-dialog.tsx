'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { STUDENT_PASSWORD_MAX, STUDENT_PASSWORD_MIN } from '@/lib/validation/student-access';

export interface StudentPasswordDialogProps {
  patientId: string;
  patientName: string;
  hasPassword: boolean;
}

/** The teacher creates the student password of one patient, or replaces it. */
export function StudentPasswordDialog({
  patientId,
  patientName,
  hasPassword,
}: StudentPasswordDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function openDialog() {
    setPassword('');
    setError(null);
    setMessage(null);
    setOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch(`/api/patients/${patientId}/student-access`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string; fields?: Record<string, string> } }
          | null;
        setError(
          payload?.error?.fields?.password ??
            payload?.error?.message ??
            'Das Passwort konnte nicht gespeichert werden.',
        );
        return;
      }

      setPassword('');
      setOpen(false);
      setMessage('Passwort gespeichert.');
      router.refresh();
    } catch {
      setError('Das Passwort konnte nicht gespeichert werden.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button variant="secondary" size="sm" onClick={openDialog}>
        {hasPassword ? 'Schüler-Passwort ändern' : 'Schüler-Passwort anlegen'}
      </Button>
      {message ? <p className="text-xs text-ink-muted">{message}</p> : null}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={hasPassword ? 'Schüler-Passwort ändern' : 'Schüler-Passwort anlegen'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Abbrechen
            </Button>
            <Button type="submit" form="student-password-form" disabled={pending}>
              {pending ? 'Speichern…' : 'Speichern'}
            </Button>
          </>
        }
      >
        <form id="student-password-form" onSubmit={save} className="space-y-4">
          <p className="text-sm text-ink">
            {patientName}: Studierende melden sich auf der Anmeldeseite mit diesem Passwort an. Das
            Passwort wird gespeichert, aber nie wieder angezeigt.
          </p>
          <Field
            label={hasPassword ? 'Neues Passwort' : 'Passwort'}
            htmlFor="student-password"
            error={error ?? undefined}
            hint={`${STUDENT_PASSWORD_MIN} bis ${STUDENT_PASSWORD_MAX} Zeichen.`}
            required
          >
            <input
              id="student-password"
              type="password"
              value={password}
              autoComplete="new-password"
              onChange={(event) => setPassword(event.target.value)}
              className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink"
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
