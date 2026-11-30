import { describe, expect, it } from 'vitest';
import type { LocaleFiles } from './validate.ts';
import { checkLocale, isIncomplete, parseCatalogFile, requiredCategories } from './validate.ts';

const ok = (data: unknown) => ({ ok: true as const, data });

const RU: LocaleFiles = {
  menu: ok({
    title: 'Меню',
    hello: 'Привет, {name}',
    days: { one: '{count} день', few: '{count} дня', many: '{count} дней', other: '{count} дня' },
  }),
};

describe('проверка каталогов', () => {
  it('русский проходит сам с собой', () => {
    expect(checkLocale('ru', RU, RU)).toEqual([]);
  });

  it('категории множественного числа — по правилам языка', () => {
    expect(requiredCategories('en')).toEqual(['one', 'other']);
    expect(requiredCategories('ja')).toEqual(['other']);
    expect(requiredCategories('ar')).toEqual(['zero', 'one', 'two', 'few', 'many', 'other']);
  });

  it('находит недостающие и лишние ключи, плейсхолдеры, формы', () => {
    const de: LocaleFiles = {
      menu: ok({
        hello: 'Hallo, {nmae}',
        days: { one: '{count} Tag', few: '{count} Tage' },
        extra: 'x',
      }),
      stray: ok({}),
    };
    const kinds = checkLocale('de', RU, de).map((issue) => `${issue.kind}:${issue.key ?? issue.namespace}`);
    expect(kinds.sort()).toEqual(
      ['missing:title', 'placeholders:hello', 'plural:days', 'extra:extra', 'extra-file:stray'].sort(),
    );
  });

  it('форма множественного числа может не называть число, но не терять другие параметры', () => {
    const ru: LocaleFiles = {
      m: ok({ n: { one: '{count} гол {who}', few: '{count} гола {who}', many: '{count} голов {who}', other: '{count} гола {who}' } }),
    };
    const forms = (zero: string, other: string) => ({
      zero,
      one: 'o {who}',
      two: 't {who}',
      few: '{count} {who}',
      many: '{count} {who}',
      other,
    });
    expect(checkLocale('ar', ru, { m: ok({ n: forms('z {who}', '{count} {who}') }) })).toEqual([]);
    const bad = checkLocale('ar', ru, { m: ok({ n: forms('z', '{x} {who}') }) });
    expect(bad.map((issue) => issue.kind)).toEqual(['placeholders', 'placeholders']);
  });

  it('битый JSON, BOM, неизвестная папка, пустой перевод и неверный тип', () => {
    expect(parseCatalogFile('{"a":').ok).toBe(false);
    expect(parseCatalogFile('﻿{}').ok).toBe(false);
    expect(checkLocale('de', RU, { menu: parseCatalogFile('{') }).map((issue) => issue.kind)).toEqual(['json']);
    expect(checkLocale('xx', RU, {})[0]?.kind).toBe('unknown-locale');
    const wrong = checkLocale('en', RU, { menu: ok({ title: ' ', hello: { one: '{name}' }, days: { one: 'a', other: 'b' } }) });
    expect(wrong.map((issue) => issue.kind)).toEqual(['empty', 'type']);
  });

  it('недостающее — неполный перевод, остальное — ошибки', () => {
    expect(checkLocale('fr', RU, {}).every(isIncomplete)).toBe(true);
  });
});
