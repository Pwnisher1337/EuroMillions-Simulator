import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LOCALES,
  getAllLocaleKeys,
  getLocaleDictionary,
  setLocale,
  t,
} from '../src/i18n/locales';

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('i18n dictionaries', () => {
  it('defines non-empty strings and matching placeholders for all keys in every locale', () => {
    const keys = getAllLocaleKeys();
    const enDict = getLocaleDictionary('en');

    expect(keys.length).toBeGreaterThan(150);

    for (const loc of SUPPORTED_LOCALES) {
      const dict = getLocaleDictionary(loc);
      for (const key of keys) {
        const val = dict[key];
        expect(typeof val, `${loc}.${key} type`).toBe('string');
        expect(val.trim().length, `${loc}.${key} non-empty`).toBeGreaterThan(0);

        const expectedTokens = extractPlaceholders(enDict[key]);
        const actualTokens = extractPlaceholders(val);
        expect(actualTokens, `${loc}.${key} placeholders`).toEqual(expectedTokens);
      }
    }
  });

  it('interpolates parameters cleanly via t()', () => {
    setLocale('de');
    expect(t('ticketCardTitle', { n: 3 })).toBe('Tipp #3');
    setLocale('fr');
    expect(t('simpleLatestEmDrawNum', { n: '104' })).toBe('Dernier tirage EuroMillions (#104)');
    setLocale('en');
  });
});
