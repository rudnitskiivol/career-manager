/**
 * Настройки интерфейса (тема, звук) лежат отдельно от сохранений: это не слот
 * сезона и в списке сейвов им не место. Ключи короткие, значения — строки.
 */
import type { IPreferences } from './types.ts';

const WEB_PREFIX = 'career.pref.';

/** Настройки в localStorage: переживают перезапуск игры. */
export function webPreferences(store: Storage): IPreferences {
  return {
    get: (key) => store.getItem(WEB_PREFIX + key),
    set: (key, value) => store.setItem(WEB_PREFIX + key, value),
  };
}

/** Настройки в памяти: запасной вариант, когда localStorage недоступен. */
export function memoryPreferences(): IPreferences {
  const data = new Map<string, string>();
  return {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
  };
}
