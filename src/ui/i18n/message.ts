/**
 * Формат сообщения каталога без зависимостей: `{имя}` — подстановка,
 * объект с категориями CLDR — множественное число. Модуль без алиасов и
 * React: его импортирует и интерфейс, и консольная проверка каталогов.
 */

export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;

export type PluralCategory = (typeof PLURAL_CATEGORIES)[number];

/** Сообщение с формами множественного числа: категория выбирается по `count`. */
export type PluralMessage = Readonly<Partial<Record<PluralCategory, string>>>;

export type Message = string | PluralMessage;

const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;

/** Имена плейсхолдеров строки по порядку. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] as string);
}

export function isPluralMessage(message: unknown): message is PluralMessage {
  return typeof message === 'object' && message !== null && !Array.isArray(message);
}

/**
 * Строка, разрезанная по плейсхолдерам: текст и значения параметров по порядку.
 * Неизвестный параметр остаётся как есть — так пропуск виден, но не роняет экран.
 */
export function splitMessage<T>(text: string, values: Readonly<Record<string, T>>): (string | T)[] {
  const parts: (string | T)[] = [];
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const name = match[1] as string;
    const start = match.index;
    if (start > last) {
      parts.push(text.slice(last, start));
    }
    parts.push(Object.hasOwn(values, name) ? (values[name] as T) : match[0]);
    last = start + match[0].length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}
