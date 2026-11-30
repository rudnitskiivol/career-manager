/**
 * Русский каталог — источник истины: подключается статически (он же последний
 * запасной язык), и из его типа выводятся ключи. Ключ, которого нет в русском
 * каталоге, не проходит `npm run typecheck`. Новое пространство добавляется
 * сюда отдельным импортом; тест сверяет список с файлами папки `locales/ru`.
 */
import common from './locales/ru/common.json';
// @imports

export const RU = {
  common,
  // @namespaces
} as const;

type Ru = typeof RU;

type KeysOf<N extends keyof Ru, Want> = {
  [K in keyof Ru[N] & string]: Ru[N][K] extends Want ? `${N}.${K}` : never;
}[keyof Ru[N] & string];

type AllKeys<Want> = { [N in keyof Ru & string]: KeysOf<N, Want> }[keyof Ru & string];

/** Ключ обычного сообщения. */
export type MessageKey = AllKeys<string>;

/** Ключ сообщения с формами множественного числа: ему нужен параметр `count`. */
export type PluralKey = AllKeys<{ readonly other: string }>;

export type Key = MessageKey | PluralKey;

export type NamespaceId = keyof Ru & string;
