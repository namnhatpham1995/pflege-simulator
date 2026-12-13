'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';

/** The class password on the Start page; a correct password admits the browser. */
export function ClassAccessForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password || pending) return;

    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/class-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { redirectTo?: string; error?: { message?: string } }
        | null;

      if (!response.ok) {
        setError(payload?.error?.message ?? 'Das Klassen-Passwort ist falsch.');
        return;
      }

      router.replace(payload?.redirectTo ?? '/patients');
      router.refresh();
    } catch {
      setError('Die Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <Field
        label="Klassen-Passwort"
        htmlFor="class-password"
        hint="Die Lehrkraft gibt das Passwort an die Klasse weiter."
        required
      >
        <input
          id="class-password"
          name="password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
          className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink"
        />
      </Field>

      {error ? (
        <p role="alert" className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={pending || !password} className="w-full">
        {pending ? 'Wird geprüft…' : 'Start'}
      </Button>
    </form>
  );
}
