// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VitalwertePanel } from '@/components/vitalwerte-panel';
import type { EntryGroup, RecentEntries } from '@/lib/types';
import { emptyRecentEntries } from '@/lib/vitals';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}));

function recentWith(category: keyof RecentEntries, groups: EntryGroup[]): RecentEntries {
  const recent = emptyRecentEntries();
  recent[category] = groups;
  return recent;
}

const bloodPressureGroup: EntryGroup = {
  submissionId: 'bp-1',
  category: 'blutdruck',
  observedDate: '2026-11-12',
  observedTime: '08:00',
  values: { systolic: 120, diastolic: 80 },
  createdAt: '2026-11-12T08:00:00.000Z',
};

const pulseGroup: EntryGroup = {
  submissionId: 'pulse-1',
  category: 'puls',
  observedDate: '2026-11-12',
  observedTime: '09:15',
  values: { pulse: 82 },
  createdAt: '2026-11-12T09:15:00.000Z',
};

beforeEach(() => {
  refresh.mockReset();
  vi.unstubAllGlobals();
});

describe('VitalwertePanel', () => {
  it('offers pulse rhythm and measurement site only in the Puls form', async () => {
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    expect(screen.queryByRole('radio', { name: 'Rhythmisch' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Puls' }));

    expect(screen.getByRole('radio', { name: 'Rhythmisch' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Arrhythmisch' })).toBeInTheDocument();
    for (const site of [
      'A. radialis (Handgelenk)',
      'A. carotis (Hals)',
      'A. brachialis (Ellenbeuge)',
      'A. dorsalis pedis (Fußrücken)',
      'A. femoralis (Leiste)',
    ]) {
      expect(screen.getByRole('radio', { name: site })).toBeInTheDocument();
    }
    expect(screen.getByRole('checkbox', { name: /manuelle Eingabe/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Messort (manuell)')).not.toBeInTheDocument();
  });

  it('sends the chosen rhythm and site with the pulse save', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ entries: [], groups: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    await user.type(document.querySelector('#entry-pulse') as HTMLInputElement, '88');
    await user.click(screen.getByRole('radio', { name: 'Arrhythmisch' }));
    await user.click(screen.getByRole('radio', { name: 'A. carotis (Hals)' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toMatchObject({
      category: 'puls',
      values: { pulse: '88' },
      pulseRhythm: 'arrhythmisch',
      pulseSite: 'karotis',
    });
    expect(screen.getByRole('radio', { name: 'Arrhythmisch' })).not.toBeChecked();
  });

  it('stores a typed measurement site when the manual option is ticked', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ entries: [], groups: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    await user.type(document.querySelector('#entry-pulse') as HTMLInputElement, '88');
    await user.click(screen.getByRole('radio', { name: 'Arrhythmisch' }));
    await user.click(screen.getByRole('checkbox', { name: /manuelle Eingabe/ }));
    await user.type(screen.getByLabelText('Messort (manuell)'), 'A. femoralis');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toMatchObject({
      category: 'puls',
      pulseRhythm: 'arrhythmisch',
      pulseSite: 'sonstige',
      pulseSiteDetail: 'A. femoralis',
    });
    expect(screen.getByRole('checkbox', { name: /manuelle Eingabe/ })).not.toBeChecked();
    expect(screen.queryByLabelText('Messort (manuell)')).not.toBeInTheDocument();
  });

  it('shows the documented rhythm and site on a saved pulse entry', async () => {
    const user = userEvent.setup();
    const documented: EntryGroup = {
      ...pulseGroup,
      pulseRhythm: 'arrhythmisch',
      pulseSite: 'sonstige',
      pulseSiteDetail: 'A. femoralis',
      handzeichen: 'Anna Muster',
    };
    render(<VitalwertePanel patientId="p-1" recent={recentWith('puls', [documented])} />);

    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    expect(
      screen.getByText('Puls: 82 Schläge/min · Arrhythmisch · Anderer Messort: A. femoralis'),
    ).toBeInTheDocument();
    expect(screen.getByText('Handzeichen: Anna Muster')).toBeInTheDocument();
  });

  it('sends the typed Handzeichen with the save and clears it afterwards', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ entries: [], groups: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    await user.click(screen.getByRole('tab', { name: 'Gewicht' }));
    await user.type(document.querySelector('#entry-weight') as HTMLInputElement, '74,5');
    const handzeichen = screen.getByLabelText(/Handzeichen/);
    await user.type(handzeichen, '  Anna Muster  ');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toMatchObject({
      category: 'gewicht',
      handzeichen: 'Anna Muster',
    });
    expect(handzeichen).toHaveValue('');
  });

  it('shows the server error for a missing pulse rhythm', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({
          error: {
            message: 'Die Eingaben sind ungültig.',
            fields: { pulseRhythm: 'Bitte den Pulsrhythmus wählen.' },
          },
        }),
      }),
    );
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    await user.type(document.querySelector('#entry-pulse') as HTMLInputElement, '88');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Bitte den Pulsrhythmus wählen.')).toBeInTheDocument();
  });

  it('shows only the seven category tabs until a category is chosen', async () => {
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Blutdruck',
      'Puls',
      'Temperatur',
      'Gewicht',
      'Größe',
      'Schmerzen',
      'Blutzucker',
    ]);
    for (const tab of tabs) expect(tab).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('button', { name: 'Speichern' })).not.toBeInTheDocument();
    expect(document.querySelector('#entry-systolic')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Blutdruck' }));

    expect(screen.getByRole('tab', { name: 'Blutdruck' })).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('#entry-systolic')).toBeInTheDocument();
    expect(document.querySelector('#entry-diastolic')).toBeInTheDocument();
    expect(document.querySelector('#entry-pulse')).not.toBeInTheDocument();
  });

  it('shows exactly one value input for a single-value category', async () => {
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);
    await user.click(screen.getByRole('tab', { name: 'Gewicht' }));

    expect(document.querySelector('#entry-weight')).toBeInTheDocument();
    expect(
      document.querySelectorAll(
        'form input[id^="entry-"]:not(#entry-time):not(#entry-handzeichen)',
      ),
    ).toHaveLength(1);
  });

  it('defaults day and time to the current Berlin moment', async () => {
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);
    await user.click(screen.getByRole('tab', { name: 'Blutdruck' }));
    const tag = screen.getByLabelText('Tag', { exact: true, selector: 'input' }) as HTMLInputElement;
    const month = screen.getByLabelText('Monat', { exact: true, selector: 'input' }) as HTMLInputElement;
    const year = screen.getByLabelText('Jahr', { exact: true, selector: 'input' }) as HTMLInputElement;
    const time = screen.getByLabelText(/Uhrzeit/) as HTMLInputElement;

    expect(tag.value).toMatch(/^\d{2}$/);
    expect(month.value).toMatch(/^\d{2}$/);
    expect(year.value).toMatch(/^\d{4}$/);
    expect(time.value).toMatch(/^\d{2}:\d{2}$/);
  });

  it('stores nothing while typing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);
    await user.click(screen.getByRole('tab', { name: 'Blutdruck' }));

    await user.type(document.querySelector('#entry-systolic') as HTMLInputElement, '120');
    await user.tab();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the typed values and shows field errors when the save fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({
          error: { message: 'Die Eingaben sind ungültig.', fields: { diastolic: 'Bitte einen Wert eingeben.' } },
        }),
      }),
    );
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);
    await user.click(screen.getByRole('tab', { name: 'Blutdruck' }));

    await user.type(document.querySelector('#entry-systolic') as HTMLInputElement, '120');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Bitte einen Wert eingeben.')).toBeInTheDocument();
    expect((document.querySelector('#entry-systolic') as HTMLInputElement).value).toBe('120');
  });

  it('shows a server-confirmed entry, clears the values and resets the defaults', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ entries: [], groups: [pulseGroup] }),
      }),
    );
    const user = userEvent.setup();
    render(<VitalwertePanel patientId="p-1" recent={emptyRecentEntries()} />);

    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    const input = document.querySelector('#entry-pulse') as HTMLInputElement;
    await user.type(input, '82');
    await user.click(screen.getByRole('radio', { name: 'A. radialis (Handgelenk)' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument();
    expect(screen.getByText(/Puls: 82 Schläge\/min/)).toBeInTheDocument();
    expect(input.value).toBe('');
    expect(refresh).toHaveBeenCalled();
  });

  it('lists recent entries newest first and deletes only after confirmation', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ deleted: 1 }) });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(
      <VitalwertePanel patientId="p-1" recent={recentWith('puls', [pulseGroup])} />,
    );
    await user.click(screen.getByRole('tab', { name: 'Puls' }));

    await user.click(screen.getByRole('button', { name: /Eintrag vom 12\.11\.2026 09:15 löschen/ }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(screen.getByText(/Puls: 82 Schläge\/min/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Eintrag vom 12\.11\.2026 09:15 löschen/ }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    await waitFor(() => {
      expect(screen.queryByText(/Puls: 82 Schläge\/min/)).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/patients/p-1/vitals/pulse-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('offers no edit control for a saved entry', async () => {
    const user = userEvent.setup();
    render(
      <VitalwertePanel patientId="p-1" recent={recentWith('blutdruck', [bloodPressureGroup])} />,
    );
    await user.click(screen.getByRole('tab', { name: 'Blutdruck' }));
    expect(screen.queryByRole('button', { name: /Bearbeiten/ })).not.toBeInTheDocument();
  });

  it('does not fire a request when the dialog is dismissed by its close button', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <VitalwertePanel patientId="p-1" recent={recentWith('puls', [pulseGroup])} />,
    );
    await user.click(screen.getByRole('tab', { name: 'Puls' }));
    fireEvent.click(screen.getByRole('button', { name: /Eintrag vom 12\.11\.2026 09:15 löschen/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Schließen' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
