import { describe, expect, it } from 'vitest';
import { createTranslator } from './translator.ts';

const DAYS = { one: '{count} день', few: '{count} дня', many: '{count} дней', other: '{count} дня' };

describe('переводчик', () => {
  it('ищет сообщение по цепочке: язык → английский → русский, иначе показывает ключ', () => {
    const tr = createTranslator('de', {
      ru: { x: { a: 'А', b: 'Б', c: 'В' } },
      en: { x: { a: 'A', b: 'B' } },
      de: { x: { a: 'Ä' } },
    });
    expect(tr.t('x.a')).toBe('Ä');
    expect(tr.t('x.b')).toBe('B');
    expect(tr.t('x.c')).toBe('В');
    expect(tr.t('x.none')).toBe('x.none');
    expect(tr.has('x.c')).toBe(true);
    expect(tr.has('y.c')).toBe(false);
  });

  it('язык без каталогов работает на запасных', () => {
    const tr = createTranslator('ko', { ru: { x: { a: 'А' } } });
    expect(tr.t('x.a')).toBe('А');
    expect(tr.dir).toBe('ltr');
  });

  it('подставляет параметры, числа форматирует по языку, неизвестное оставляет', () => {
    const ru = createTranslator('ru', { ru: { x: { hi: '{name}: {n} из {total}, {lost}' } } });
    expect(ru.t('x.hi', { name: 'Ash', n: 12026, total: 2026 })).toBe('Ash: 12 026 из 2026, {lost}');
    const en = createTranslator('en', { en: { x: { hi: '{name}: {n} of {total}' } } });
    expect(en.t('x.hi', { name: 'Ash', n: 12026, total: 2026 })).toBe('Ash: 12,026 of 2026');
  });

  it('множественное число русского: one, few, many', () => {
    const tr = createTranslator('ru', { ru: { x: { days: DAYS } } });
    expect([1, 2, 5, 11, 21, 22, 111].map((count) => tr.t('x.days', { count }))).toEqual([
      '1 день',
      '2 дня',
      '5 дней',
      '11 дней',
      '21 день',
      '22 дня',
      '111 дней',
    ]);
  });

  it('множественное число английского: one, other', () => {
    const tr = createTranslator('en', { en: { x: { days: { one: '{count} day', other: '{count} days' } } } });
    expect([0, 1, 2].map((count) => tr.t('x.days', { count }))).toEqual(['0 days', '1 day', '2 days']);
  });

  it('множественное число арабского: шесть категорий, цифры латинские', () => {
    const forms = {
      zero: 'z{count}',
      one: 'o{count}',
      two: 't{count}',
      few: 'f{count}',
      many: 'm{count}',
      other: 'x{count}',
    };
    const tr = createTranslator('ar', { ar: { x: { n: forms } } });
    expect([0, 1, 2, 3, 11, 100].map((count) => tr.t('x.n', { count }))).toEqual([
      'z0',
      'o1',
      't2',
      'f3',
      'm11',
      'x100',
    ]);
    expect(tr.dir).toBe('rtl');
  });

  it('множественное число польского: one, few, many', () => {
    const forms = { one: '{count} mecz', few: '{count} mecze', many: '{count} meczów', other: '{count} meczu' };
    const tr = createTranslator('pl', { pl: { x: { n: forms } } });
    expect([1, 2, 5, 22, 25].map((count) => tr.t('x.n', { count }))).toEqual([
      '1 mecz',
      '2 mecze',
      '5 meczów',
      '22 mecze',
      '25 meczów',
    ]);
  });

  it('формы берутся по правилам языка, где сообщение найдено', () => {
    // Польского перевода нет: английские формы выбираются по английским правилам.
    const tr = createTranslator('pl', { en: { x: { n: { one: '{count} match', other: '{count} matches' } } } });
    expect(tr.t('x.n', { count: 5 })).toBe('5 matches');
  });

  it('режет сообщение по плейсхолдерам для React-узлов', () => {
    const tr = createTranslator('ru', { ru: { x: { a: 'Нажмите {key}, чтобы {what}' } } });
    expect(tr.parts('x.a', { key: 1, what: 2 })).toEqual(['Нажмите ', 1, ', чтобы ', 2]);
  });

  it('деньги и даты — через Intl', () => {
    const ru = createTranslator('ru', {});
    expect([12_500_000, 850_000, 4200, 850].map(ru.money)).toEqual([
      '12,5 млн €',
      '850 тыс. €',
      '4 тыс. €',
      '850 €',
    ]);
    // Точная сумма — для шагов мельче тысячи: 31 500 и 32 000 не сливаются в «32 тыс.».
    expect(ru.moneyExact(31_500).replace(/\s/g, ' ')).toBe('31 500 €');
    expect(ru.dayMonth(7)).toBe('8 августа');
    expect(ru.monthName(8)).toBe('Август');
    expect(ru.weekdayShort(0)).toBe('Пн');
    const en = createTranslator('en', {});
    expect(en.money(12_500_000)).toBe('€12.5M');
    expect(en.dayMonth(7)).toBe('8 August');
  });

  it('порядковые: формы своего языка, а без перевода — правила запасного', () => {
    const ruShell = { 'ordinal.other': '{value}-е' };
    const enShell = {
      'ordinal.one': '{value}st',
      'ordinal.two': '{value}nd',
      'ordinal.few': '{value}rd',
      'ordinal.other': '{value}th',
    };
    const catalogs = { ru: { shell: ruShell }, en: { shell: enShell } };
    const places = [1, 2, 3, 4, 11, 12, 13, 21, 22];
    const english = ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd'];
    expect(places.map(createTranslator('en', catalogs).ordinal)).toEqual(english);
    expect(places.map(createTranslator('de', catalogs).ordinal)).toEqual(english);
    expect(createTranslator('ru', catalogs).ordinal(3)).toBe('3-е');
  });
});
