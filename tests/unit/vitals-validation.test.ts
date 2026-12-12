import { describe, expect, it } from 'vitest';
import { categoryValueErrors, entryCreateSchema, pulseDetailErrors } from '@/lib/validation/vitals';

function parse(category: string, values: Record<string, string | number>, time = '09:15') {
  return entryCreateSchema.safeParse({ category, values, date: '2026-11-12', time });
}

describe('entryCreateSchema', () => {
  it('accepts each category with its own values and German decimals', () => {
    const cases: Array<[string, Record<string, string>]> = [
      ['blutdruck', { systolic: '120', diastolic: '80' }],
      ['puls', { pulse: '72' }],
      ['temperatur', { temperature: '36,8' }],
      ['gewicht', { weight: '74,5' }],
      ['groesse', { height: '178' }],
      ['schmerzen', { pain: '0' }],
      ['blutzucker', { glucose: '110' }],
    ];

    for (const [category, values] of cases) {
      const result = parse(category, values);
      expect(result.success, category).toBe(true);
    }
  });

  it('parses a comma decimal into the same number', () => {
    const result = parse('temperatur', { temperature: '36,8' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.values.temperature).toBe(36.8);
  });

  it('keeps pain 0 as a recorded value', () => {
    const result = parse('schmerzen', { pain: 0 });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.values.pain).toBe(0);
      expect(categoryValueErrors('schmerzen', result.data.values)).toEqual({});
    }
  });

  it('treats a blank input as a missing required value', () => {
    const result = parse('schmerzen', { pain: '' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(categoryValueErrors('schmerzen', result.data.values)).toEqual({
        pain: 'Bitte einen Wert eingeben.',
      });
    }
  });

  it('rejects an unknown field inside values', () => {
    expect(parse('puls', { pulse: '72', spo2: '98' }).success).toBe(false);
  });

  it('rejects a top-level shift key', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '72' },
      date: '2026-11-12',
      time: '09:15',
      shift: 'frueh',
    });
    expect(result.success).toBe(false);
  });

  it('rejects 24:00 and 12:60', () => {
    expect(parse('puls', { pulse: '72' }, '24:00').success).toBe(false);
    expect(parse('puls', { pulse: '72' }, '12:60').success).toBe(false);
  });

  it('rejects an impossible date', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '72' },
      date: '2027-02-29',
      time: '09:15',
    });
    expect(result.success).toBe(false);
  });

  it('accepts 02:30 on the spring clock-change day', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '72' },
      date: '2027-03-28',
      time: '02:30',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an out-of-range pulse', () => {
    expect(parse('puls', { pulse: '900' }).success).toBe(false);
  });

  it('trims the Handzeichen, treats a blank one as none and caps its length', () => {
    const base = {
      category: 'temperatur',
      values: { temperature: '36,8' },
      date: '2026-11-12',
      time: '09:15',
    };

    const withName = entryCreateSchema.safeParse({ ...base, handzeichen: '  Anna Muster  ' });
    expect(withName.success).toBe(true);
    if (withName.success) expect(withName.data.handzeichen).toBe('Anna Muster');

    const blank = entryCreateSchema.safeParse({ ...base, handzeichen: '   ' });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.handzeichen).toBeNull();

    expect(entryCreateSchema.safeParse({ ...base, handzeichen: 'x'.repeat(81) }).success).toBe(false);
  });
});

describe('pulse details', () => {
  it('accepts a pulse with rhythm and measurement site', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '88' },
      date: '2026-11-12',
      time: '09:15',
      pulseRhythm: 'arrhythmisch',
      pulseSite: 'karotis',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(
        pulseDetailErrors('puls', {
          rhythm: result.data.pulseRhythm,
          site: result.data.pulseSite,
          siteDetail: result.data.pulseSiteDetail,
        }),
      ).toEqual({});
    }
  });

  it('requires the rhythm and the measurement site for every pulse', () => {
    expect(pulseDetailErrors('puls', { rhythm: 'rhythmisch' })).toEqual({
      pulseSite: 'Bitte einen Messort wählen.',
    });
    expect(pulseDetailErrors('puls', { site: 'radialis' })).toEqual({
      pulseRhythm: 'Bitte den Pulsrhythmus wählen.',
    });
    expect(pulseDetailErrors('puls', {})).toEqual({
      pulseRhythm: 'Bitte den Pulsrhythmus wählen.',
      pulseSite: 'Bitte einen Messort wählen.',
    });
  });

  it('requires the typed site once sonstige is chosen', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '88' },
      date: '2026-11-12',
      time: '09:15',
      pulseRhythm: 'rhythmisch',
      pulseSite: 'sonstige',
      pulseSiteDetail: '   ',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.pulseSiteDetail).toBeNull();
      expect(
        pulseDetailErrors('puls', {
          rhythm: result.data.pulseRhythm,
          site: result.data.pulseSite,
          siteDetail: result.data.pulseSiteDetail,
        }),
      ).toEqual({ pulseSiteDetail: 'Bitte den Messort eingeben.' });
    }
  });

  it('keeps a typed site for sonstige', () => {
    const result = entryCreateSchema.safeParse({
      category: 'puls',
      values: { pulse: '88' },
      date: '2026-11-12',
      time: '09:15',
      pulseSite: 'sonstige',
      pulseSiteDetail: '  A. femoralis  ',
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.pulseSiteDetail).toBe('A. femoralis');
  });

  it('rejects an unknown rhythm or site', () => {
    expect(
      entryCreateSchema.safeParse({
        category: 'puls',
        values: { pulse: '72' },
        date: '2026-11-12',
        time: '09:15',
        pulseRhythm: 'unregelmäßig',
      }).success,
    ).toBe(false);
    expect(
      entryCreateSchema.safeParse({
        category: 'puls',
        values: { pulse: '72' },
        date: '2026-11-12',
        time: '09:15',
        pulseSite: 'aorta',
      }).success,
    ).toBe(false);
  });

  it('refuses pulse details in another category', () => {
    expect(
      pulseDetailErrors('temperatur', { rhythm: 'rhythmisch', site: 'radialis' }),
    ).toEqual({ pulseSite: 'Pulsangaben gehören nur zur Kategorie Puls.' });
    expect(pulseDetailErrors('temperatur', {})).toEqual({});
  });
});

describe('categoryValueErrors', () => {
  it('requires both blood-pressure values', () => {
    expect(categoryValueErrors('blutdruck', { systolic: 120 })).toEqual({
      diastolic: 'Bitte einen Wert eingeben.',
    });
  });

  it('rejects diastolic not below systolic', () => {
    expect(categoryValueErrors('blutdruck', { systolic: 120, diastolic: 120 })).toEqual({
      diastolic: 'Der diastolische Wert muss kleiner als der systolische Wert sein.',
    });
  });

  it('rejects a value from another category', () => {
    expect(categoryValueErrors('puls', { pulse: 72, weight: 70 })).toEqual({
      weight: 'Dieser Wert gehört nicht zur gewählten Kategorie.',
    });
  });
});
