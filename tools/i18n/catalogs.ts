/** Чтение каталогов переводов с диска — для консольной проверки и теста. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { LocaleFiles } from '../../src/ui/i18n/validate.ts';
import { parseCatalogFile } from '../../src/ui/i18n/validate.ts';

export const LOCALES_DIR = join(import.meta.dirname, '../../src/ui/i18n/locales');

/** Папки языков, которые есть на диске. */
export function presentLocales(dir: string = LOCALES_DIR): string[] {
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort();
}

/** Файлы каталога языка: пространство → разобранный JSON или ошибка. */
export function readLocale(locale: string, dir: string = LOCALES_DIR): LocaleFiles {
  const folder = join(dir, locale);
  if (!existsSync(folder)) {
    return {};
  }
  const files: Record<string, ReturnType<typeof parseCatalogFile>> = {};
  for (const name of readdirSync(folder).sort()) {
    if (name.endsWith('.json')) {
      files[name.slice(0, -'.json'.length)] = parseCatalogFile(readFileSync(join(folder, name), 'utf8'));
    }
  }
  return files;
}
