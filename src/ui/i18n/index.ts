/**
 * Локализация интерфейса: текущий язык, `t()` для модулей без React и хук
 * `useI18n()` — смена языка перерисовывает подписанные компоненты сразу.
 * До `initI18n()` действует русский: тесты форматтеров не требуют настройки.
 */
import { createElement, Fragment, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { platform } from '@platform/index';
import type { Key, MessageKey, PluralKey } from './catalog.ts';
import { RU } from './catalog.ts';
import { loadLocale } from './load.ts';
import type { Locale } from './locales.ts';
import { DEFAULT_LOCALE, detectLocale, isLocale, SOURCE_LOCALE } from './locales.ts';
import type { Catalogs, LocaleData, Params, Translator } from './translator.ts';
import { createTranslator } from './translator.ts';

export type { Key, MessageKey, PluralKey } from './catalog.ts';
export type { Locale, LocaleInfo } from './locales.ts';
export { LOCALES, localeInfo } from './locales.ts';

export interface TFunction {
  (key: MessageKey, params?: Params): string;
  (key: PluralKey, params: Params & { readonly count: number }): string;
}

export interface I18n extends Omit<Translator, 't' | 'parts'> {
  readonly t: TFunction;
  /** Сообщение с React-узлами на месте плейсхолдеров — вместо HTML в строках. */
  readonly rich: (key: Key, nodes: Readonly<Record<string, ReactNode>>, count?: number) => ReactNode;
}

/** Ключ настройки языка в IPreferences. */
export const LOCALE_PREF = 'locale';

const RU_DATA = RU as unknown as LocaleData;

function wrap(translator: Translator): I18n {
  return {
    ...translator,
    t: translator.t as TFunction,
    rich: (key, nodes, count) =>
      translator
        .parts<ReactNode>(key, nodes, count)
        .map((part, index) => createElement(Fragment, { key: index }, part)),
  };
}

let current: I18n = wrap(createTranslator(SOURCE_LOCALE, { ru: RU_DATA }));
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): I18n {
  return current;
}

/** Текущий переводчик — для модулей без React. */
export function i18n(): I18n {
  return current;
}

/** Сообщение текущего языка. */
export const t: TFunction = ((key: string, params?: Params) => current.t(key as MessageKey, params)) as TFunction;

/** Переводчик в компоненте: компонент перерисуется при смене языка. */
export function useI18n(): I18n {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

function applyDocument(translator: I18n): void {
  const root = globalThis.document?.documentElement;
  if (root !== undefined) {
    root.lang = translator.locale;
    root.dir = translator.dir;
  }
}

/** Делает переводчик текущим: тесты подставляют свои каталоги через него. */
export function activate(translator: Translator): I18n {
  current = wrap(translator);
  applyDocument(current);
  for (const listener of listeners) {
    listener();
  }
  return current;
}

/** Переводчик языка с запасными: язык → английский → русский. */
export async function translatorFor(locale: Locale): Promise<Translator> {
  const catalogs: Partial<Record<Locale, LocaleData>> = { ru: RU_DATA };
  // Русский полон и в бандле: запасной английский нужен только остальным языкам.
  const extra = locale === SOURCE_LOCALE ? [] : [...new Set([locale, DEFAULT_LOCALE])];
  const loaded = await Promise.all(extra.map(async (code) => [code, await loadLocale(code)] as const));
  for (const [code, data] of loaded) {
    catalogs[code] = data;
  }
  return createTranslator(locale, catalogs as Catalogs);
}

/** Язык из настроек, а без выбора — по языку системы. */
export function preferredLocale(): Locale {
  const stored = platform().preferences.get(LOCALE_PREF);
  if (isLocale(stored)) {
    return stored;
  }
  const nav = globalThis.navigator;
  return detectLocale(nav === undefined ? [] : [...(nav.languages ?? []), nav.language].filter(Boolean));
}

/** Загрузка активного языка до первой отрисовки; сбой — остаётся русский. */
export async function initI18n(): Promise<void> {
  try {
    activate(await translatorFor(preferredLocale()));
  } catch {
    applyDocument(current);
  }
}

let requested = 0;

/** Выбор языка игроком: сохраняется и применяется без перезапуска; побеждает последний выбор. */
export async function setLocale(locale: Locale): Promise<void> {
  platform().preferences.set(LOCALE_PREF, locale);
  const ticket = ++requested;
  const translator = await translatorFor(locale);
  if (ticket === requested) {
    activate(translator);
  }
}

export type DataKind = 'world' | 'country' | 'division' | 'nation' | 'europe';

/**
 * Название из данных лиги. Встроенный мир переводится по id, но только если
 * название совпадает с русским в каталоге: у пакетов с теми же id свои
 * названия, и они показываются как есть.
 */
export function dataName(kind: DataKind, id: string, name: string): string {
  const key = `${kind}.${id}`;
  return RU_DATA.data?.[key] === name ? current.t(`data.${key}` as MessageKey) : name;
}
