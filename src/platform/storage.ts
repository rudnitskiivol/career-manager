/**
 * Реализации хранилища сохранений. Формат файла задаёт ядро (src/core/save),
 * здесь решается только где лежит текст: файл через мост Electron, localStorage
 * в браузере или память, когда недоступно ни то, ни другое.
 */
import type { IStorage, SaveSlotInfo } from './types.ts';

/** Мост, который preload выкладывает в window.platform.storage. */
export interface StorageBridge {
  list(): Promise<SaveSlotInfo[]>;
  read(id: string): Promise<string | null>;
  write(id: string, contents: string): Promise<void>;
  remove(id: string): Promise<void>;
}

const WEB_PREFIX = 'career.save.';

interface WebEntry {
  readonly updatedAtIso: string;
  readonly contents: string;
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Имя слота попадает в путь файла, поэтому разрешены только простые символы. */
function withId<T>(id: string, use: (id: string) => Promise<T>): Promise<T> {
  if (!/^[a-z0-9_-]{1,32}$/i.test(id)) {
    return Promise.reject(new Error(`Недопустимое имя слота: ${id}`));
  }
  return use(id);
}

export function bridgeStorage(bridge: StorageBridge): IStorage {
  return {
    list: () => bridge.list(),
    read: (id) => withId(id, (safe) => bridge.read(safe)),
    write: (id, contents) => withId(id, (safe) => bridge.write(safe, contents)),
    remove: (id) => withId(id, (safe) => bridge.remove(safe)),
  };
}

/** Хранилище в localStorage: слот лежит вместе с временем записи. */
export function webStorage(store: Storage, now: () => Date = () => new Date()): IStorage {
  const entry = (id: string): WebEntry | null => {
    const raw = store.getItem(WEB_PREFIX + id);
    if (raw === null) {
      return null;
    }
    try {
      return JSON.parse(raw) as WebEntry;
    } catch {
      return null;
    }
  };
  return {
    list: () => {
      const slots: SaveSlotInfo[] = [];
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (key === null || !key.startsWith(WEB_PREFIX)) {
          continue;
        }
        const id = key.slice(WEB_PREFIX.length);
        const found = entry(id);
        if (found === null) {
          continue;
        }
        slots.push({
          id,
          updatedAtIso: found.updatedAtIso,
          sizeBytes: byteLength(found.contents),
        });
      }
      slots.sort((left, right) => left.id.localeCompare(right.id));
      return Promise.resolve(slots);
    },
    read: (id) => withId(id, (safe) => Promise.resolve(entry(safe)?.contents ?? null)),
    write: (id, contents) =>
      withId(id, (safe) => {
        const value: WebEntry = { updatedAtIso: now().toISOString(), contents };
        store.setItem(WEB_PREFIX + safe, JSON.stringify(value));
        return Promise.resolve();
      }),
    remove: (id) =>
      withId(id, (safe) => {
        store.removeItem(WEB_PREFIX + safe);
        return Promise.resolve();
      }),
  };
}

/** Хранилище в памяти: запасной вариант и опора для тестов. */
export function memoryStorage(now: () => Date = () => new Date()): IStorage {
  const slots = new Map<string, WebEntry>();
  return {
    list: () =>
      Promise.resolve(
        [...slots.entries()]
          .map(([id, found]) => ({
            id,
            updatedAtIso: found.updatedAtIso,
            sizeBytes: byteLength(found.contents),
          }))
          .sort((left, right) => left.id.localeCompare(right.id)),
      ),
    read: (id) => withId(id, (safe) => Promise.resolve(slots.get(safe)?.contents ?? null)),
    write: (id, contents) =>
      withId(id, (safe) => {
        slots.set(safe, { updatedAtIso: now().toISOString(), contents });
        return Promise.resolve();
      }),
    remove: (id) =>
      withId(id, (safe) => {
        slots.delete(safe);
        return Promise.resolve();
      }),
  };
}
