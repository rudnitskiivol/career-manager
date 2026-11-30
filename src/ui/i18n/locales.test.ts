import { describe, expect, it } from 'vitest';
import { detectLocale, fallbackChain, LOCALES, localeInfo, matchLocale } from './locales.ts';

describe('языки', () => {
  it('21 язык EA FC 26 с самоназваниями, арабский справа налево', () => {
    expect(LOCALES).toHaveLength(21);
    expect(new Set(LOCALES.map((code) => localeInfo(code).endonym)).size).toBe(21);
    expect(LOCALES.filter((code) => localeInfo(code).dir === 'rtl')).toEqual(['ar']);
  });

  it('теги системы сводятся к языкам игры', () => {
    const cases: [string, string | undefined][] = [
      ['ru', 'ru'],
      ['ru-RU', 'ru'],
      ['en-GB', 'en'],
      ['de-AT', 'de'],
      ['fr_CA', 'fr'],
      ['es', 'es'],
      ['es-ES', 'es'],
      ['es-MX', 'es-419'],
      ['es-419', 'es-419'],
      ['es-US', 'es-419'],
      ['pt', 'pt-BR'],
      ['pt-BR', 'pt-BR'],
      ['pt-PT', 'pt-PT'],
      ['pt-AO', 'pt-PT'],
      ['zh', 'zh-Hans'],
      ['zh-CN', 'zh-Hans'],
      ['zh-SG', 'zh-Hans'],
      ['zh-TW', 'zh-Hant'],
      ['zh-HK', 'zh-Hant'],
      ['zh-Hant', 'zh-Hant'],
      ['zh-Hans-HK', 'zh-Hans'],
      ['no', 'nb'],
      ['nb-NO', 'nb'],
      ['nn-NO', 'nb'],
      ['ar-EG', 'ar'],
      ['ja-JP', 'ja'],
      ['ko-KR', 'ko'],
      ['sv-FI', 'sv'],
      ['fi', undefined],
      ['', undefined],
    ];
    for (const [tag, locale] of cases) {
      expect(matchLocale(tag), tag).toBe(locale);
    }
  });

  it('первый подходящий язык системы, иначе английский', () => {
    expect(detectLocale(['fi-FI', 'sv-SE', 'en-US'])).toBe('sv');
    expect(detectLocale(['fi-FI'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });

  it('цепочка запасных: язык, английский, русский', () => {
    expect(fallbackChain('de')).toEqual(['de', 'en', 'ru']);
    expect(fallbackChain('en')).toEqual(['en', 'ru']);
    expect(fallbackChain('ru')).toEqual(['ru', 'en']);
  });
});
