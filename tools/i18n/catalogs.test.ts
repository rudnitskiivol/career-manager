import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RU } from '../../src/ui/i18n/catalog.ts';
import { checkLocale, isIncomplete } from '../../src/ui/i18n/validate.ts';
import { LOCALES_DIR, presentLocales, readLocale } from './catalogs.ts';

describe('каталоги переводов', () => {
  const source = readLocale('ru');

  it('русский каталог подключён целиком: каждое пространство из папки есть в catalog.ts', () => {
    const files = readdirSync(join(LOCALES_DIR, 'ru'))
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length));
    expect(Object.keys(RU).sort()).toEqual(files.sort());
  });

  // Недостающие ключи — неполный перевод: игра возьмёт запасной язык. Битый
  // JSON, лишние ключи, чужие плейсхолдеры и неверные формы — ошибки.
  for (const locale of presentLocales()) {
    it(`${locale}: без ошибок формата`, () => {
      const issues = checkLocale(locale, source, readLocale(locale)).filter((issue) => !isIncomplete(issue));
      expect(issues).toEqual([]);
    });
  }

  // Английский — запасной для всех языков: пропуск в нём показал бы русский текст каждому.
  it('английский полон', () => {
    expect(checkLocale('en', source, readLocale('en'))).toEqual([]);
  });
});
