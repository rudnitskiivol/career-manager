/**
 * Ленивая загрузка каталогов: каждый язык, кроме русского, — отдельные чанки
 * сборки, и в бандл попадает только то, что выбрано. Языка без папки просто
 * нет в списке модулей — он загружается пустым.
 */
import type { Locale } from './locales.ts';
import { SOURCE_LOCALE } from './locales.ts';
import type { LocaleData, NamespaceData } from './translator.ts';
import { RU } from './catalog.ts';

const MODULES = import.meta.glob<NamespaceData>(['./locales/*/*.json', '!./locales/ru/*.json'], {
  import: 'default',
});

/** Пути модулей вида ./locales/<язык>/<пространство>.json по языкам. */
function modulesOf(locale: Locale): [string, () => Promise<NamespaceData>][] {
  const prefix = `./locales/${locale}/`;
  return Object.entries(MODULES)
    .filter(([file]) => file.startsWith(prefix))
    .map(([file, load]) => [file.slice(prefix.length, -'.json'.length), load]);
}

/** Языки, у которых есть хоть один файл каталога. */
export function availableLocales(): Locale[] {
  const found = new Set<string>([SOURCE_LOCALE]);
  for (const file of Object.keys(MODULES)) {
    found.add(file.split('/')[2] ?? '');
  }
  return [...found] as Locale[];
}

/** Каталог языка; битый или отсутствующий файл не мешает остальным. */
export async function loadLocale(locale: Locale): Promise<LocaleData> {
  if (locale === SOURCE_LOCALE) {
    return RU as unknown as LocaleData;
  }
  const entries = await Promise.all(
    modulesOf(locale).map(async ([namespace, load]) => {
      try {
        return [namespace, await load()] as const;
      } catch {
        return [namespace, undefined] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}
