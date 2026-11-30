/**
 * Проверка каталога перевода против русского: набор ключей, плейсхолдеры,
 * формы множественного числа по правилам CLDR языка. Чистые функции без
 * файлов и алиасов — их зовут и `npm run i18n:check`, и тест каталогов.
 */
import { isLocale, localeInfo } from './locales.ts';
import type { PluralCategory } from './message.ts';
import { isPluralMessage, placeholders, PLURAL_CATEGORIES } from './message.ts';

export type IssueKind =
  | 'unknown-locale'
  | 'json'
  | 'missing-file'
  | 'extra-file'
  | 'missing'
  | 'extra'
  | 'type'
  | 'empty'
  | 'placeholders'
  | 'plural';

export interface Issue {
  readonly locale: string;
  readonly namespace: string;
  readonly key?: string;
  readonly kind: IssueKind;
  readonly detail: string;
}

/** Разобранный файл каталога или ошибка разбора JSON. */
export type ParsedFile = { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string };

/** Каталог языка: пространство → разобранный файл. */
export type LocaleFiles = Readonly<Record<string, ParsedFile>>;

/** Категории множественного числа, которых требует язык. */
export function requiredCategories(locale: string): PluralCategory[] {
  const intl = isLocale(locale) ? localeInfo(locale).intl : locale;
  const found = new Intl.PluralRules(intl).resolvedOptions().pluralCategories as string[];
  return PLURAL_CATEGORIES.filter((category) => found.includes(category));
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((item) => right.has(item));
}

function list(items: Iterable<string>): string {
  const all = [...items];
  return all.length === 0 ? '—' : all.map((item) => `{${item}}`).join(', ');
}

/** Плейсхолдеры исходного сообщения: у множественного — объединение всех форм. */
function sourcePlaceholders(message: unknown): string[] {
  if (typeof message === 'string') {
    return placeholders(message);
  }
  return [...new Set(Object.values(message as Record<string, string>).flatMap((form) => placeholders(form)))];
}

function checkMessage(
  locale: string,
  namespace: string,
  key: string,
  source: unknown,
  target: unknown,
): Issue[] {
  const issue = (kind: IssueKind, detail: string): Issue => ({ locale, namespace, key, kind, detail });
  const expected = sourcePlaceholders(source);
  if (typeof source === 'string') {
    if (typeof target !== 'string') {
      return [issue('type', 'ожидается строка / expected a string')];
    }
    if (target.trim() === '') {
      return [issue('empty', 'пустой перевод / empty translation')];
    }
    const found = placeholders(target);
    return sameSet(expected, found)
      ? []
      : [issue('placeholders', `ожидаются / expected ${list(expected)}, найдены / found ${list(new Set(found))}`)];
  }
  if (!isPluralMessage(target)) {
    return [issue('type', 'ожидается объект форм множественного числа / expected a plural object')];
  }
  const issues: Issue[] = [];
  const required = requiredCategories(locale);
  const present = Object.keys(target);
  if (!sameSet(required, present)) {
    issues.push(
      issue(
        'plural',
        `нужны ровно категории / exactly these categories are required: ${required.join(', ')}; ` +
          `есть / present: ${present.join(', ') || '—'}`,
      ),
    );
  }
  // Форма может не называть число («два дня» в арабском — одним словом), но
  // остальные параметры обязаны быть в каждой форме, а чужих быть не должно.
  const others = expected.filter((name) => name !== 'count');
  for (const [category, form] of Object.entries(target)) {
    if (typeof form !== 'string' || form.trim() === '') {
      issues.push(issue('empty', `форма ${category} пустая или не строка / form ${category} is empty or not a string`));
      continue;
    }
    const found = placeholders(form);
    const stray = found.filter((name) => !expected.includes(name));
    const lost = others.filter((name) => !found.includes(name));
    if (stray.length > 0 || lost.length > 0) {
      issues.push(
        issue(
          'placeholders',
          `форма ${category}: ожидаются / form ${category}: expected ${list(expected)}, найдены / found ${list(new Set(found))}`,
        ),
      );
    }
  }
  return issues;
}

function asMessages(file: ParsedFile | undefined): Record<string, unknown> | undefined {
  if (file === undefined || !file.ok) {
    return undefined;
  }
  const data = file.data;
  return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : undefined;
}

/**
 * Проверка одного языка. Для русского сверяются только формы множественного
 * числа и типы — ключи и плейсхолдеры задаёт он сам.
 */
export function checkLocale(locale: string, source: LocaleFiles, target: LocaleFiles): Issue[] {
  const issues: Issue[] = [];
  if (!isLocale(locale)) {
    issues.push({ locale, namespace: '', kind: 'unknown-locale', detail: 'папка не из списка языков / folder is not a supported locale code' });
    return issues;
  }
  for (const [namespace, file] of Object.entries(target)) {
    if (!file.ok) {
      issues.push({ locale, namespace, kind: 'json', detail: file.error });
    } else if (asMessages(file) === undefined) {
      issues.push({ locale, namespace, kind: 'json', detail: 'файл должен быть объектом / file must be a JSON object' });
    } else if (!(namespace in source)) {
      issues.push({ locale, namespace, kind: 'extra-file', detail: 'такого файла нет в ru / no such file in ru' });
    }
  }
  for (const [namespace, sourceFile] of Object.entries(source)) {
    const sourceMessages = asMessages(sourceFile) ?? {};
    const targetFile = target[namespace];
    if (targetFile === undefined) {
      issues.push({
        locale,
        namespace,
        kind: 'missing-file',
        detail: `нет файла, ключей: ${Object.keys(sourceMessages).length} / file missing`,
      });
      continue;
    }
    const messages = asMessages(targetFile);
    if (messages === undefined) {
      continue;
    }
    for (const [key, message] of Object.entries(sourceMessages)) {
      if (!(key in messages)) {
        issues.push({ locale, namespace, key, kind: 'missing', detail: 'нет перевода / not translated' });
        continue;
      }
      issues.push(...checkMessage(locale, namespace, key, message, messages[key]));
    }
    for (const key of Object.keys(messages)) {
      if (!(key in sourceMessages)) {
        issues.push({ locale, namespace, key, kind: 'extra', detail: 'ключа нет в ru / key not in ru' });
      }
    }
  }
  return issues;
}

/** Недостающее — неполный, но рабочий перевод: игра возьмёт запасной язык. */
export function isIncomplete(issue: Issue): boolean {
  return issue.kind === 'missing' || issue.kind === 'missing-file';
}

/** Разбор текста файла каталога. */
export function parseCatalogFile(text: string): ParsedFile {
  try {
    // BOM — ошибка: Vite не разберёт такой JSON.
    return { ok: true, data: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
