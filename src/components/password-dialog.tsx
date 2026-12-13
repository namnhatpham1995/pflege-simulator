'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { STUDENT_PASSWORD_MAX, STUDENT_PASSWORD_MIN } from '@/lib/validation/student-access';

export interface PasswordDialogProps {
  /** The button next to the name, e.g. "Schüler-Passwort anlegen". */
  buttonLabel: string;
  title: string;
  description: string;
  submitLabel: string;
  /** POST with { password: "…" }; DELETE with no body. */
  endpoint: string;
  hasPassword: boolean;
  /** A set password can be removed when this is true. */
  removable?: boolean;
}

/**
 * One password of one patient or of the class: the teacher sets, replaces or
 * removes it. A saved password is never shown again.
 */
export function PasswordDialog({
  buttonLabel,
  title,
  description,
  submitLabel,
  endpoint,
  hasPassword,
  removable = false,
}: PasswordDialogProps) {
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
      const response = await fetch(endpoint, {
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

  async function remove() {
    if (pending) return;
    if (!window.confirm('Passwort entfernen?')) return;
    setPending(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch(endpoint, { method: 'DELETE' });

      if (!response.ok) {
        setError('Das Passwort konnte nicht entfernt werden.');
        return;
      }

      setOpen(false);
      setMessage('Passwort entfernt.');
      router.refresh();
    } catch {
      setError('Das Passwort konnte nicht entfernt werden.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button variant="secondary" size="sm" onClick={openDialog}>
        {buttonLabel}
      </Button>
      {message ? <p className="text-xs text-ink-muted">{message}</p> : null}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        footer={
          <>
            {removable ? (
              <Button variant="danger" onClick={() => void remove()} disabled={pending}>
                Passwort entfernen
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Abbrechen
            </Button>
            <Button type="submit" form="password-form" disabled={pending}>
              {pending ? 'Speichern…' : submitLabel}
            </Button>
          </>
        }
      >
        <form id="password-form" onSubmit={save} className="space-y-4">
          <p className="text-sm text-ink">{description}</p>
          <Field
            label={hasPassword ? 'Neues Passwort' : 'Passwort'}
            htmlFor="password-field"
            error={error ?? undefined}
            hint={`${STUDENT_PASSWORD_MIN} bis ${STUDENT_PASSWORD_MAX} Zeichen.`}
            required
          >
            <input
              id="password-field"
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
