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

interface DbEntry {
  readonly id: string;
  readonly updatedAtIso: string;
  readonly contents: string;
}

function request<T>(make: () => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const pending = make();
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error ?? new Error('Ошибка IndexedDB'));
  });
}

/**
 * Хранилище в IndexedDB: для крупных текстов вроде пакетов лиг с эмблемами,
 * которые не помещаются в квоту localStorage.
 */
/** Хранилище, в которое можно перенести запись вместе с её прежним временем. */
export interface RestorableStorage extends IStorage {
  restore(id: string, contents: string, updatedAtIso: string): Promise<void>;
}

export function indexedDbStorage(
  factory: IDBFactory,
  database: string,
  now: () => Date = () => new Date(),
): RestorableStorage {
  const STORE = 'entries';
  let opened: Promise<IDBDatabase> | undefined;
  const db = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const open = factory.open(database, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' });
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error('IndexedDB недоступна'));
    });
    return opened;
  };
  // Запрос выдаётся в том же такте, что и транзакция: иначе она закроется пустой.
  const run = async <T>(
    mode: IDBTransactionMode,
    make: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const opened = await db();
    const store = opened.transaction(STORE, mode).objectStore(STORE);
    return request(() => make(store));
  };

  return {
    list: async () => {
      const entries = (await run('readonly', (store) => store.getAll())) as DbEntry[];
      return entries
        .map((entry) => ({
          id: entry.id,
          updatedAtIso: entry.updatedAtIso,
          sizeBytes: byteLength(entry.contents),
        }))
        .sort((left, right) => left.id.localeCompare(right.id));
    },
    read: (id) =>
      withId(id, async (safe) => {
        const found = (await run('readonly', (store) => store.get(safe))) as DbEntry | undefined;
        return found?.contents ?? null;
      }),
    write: (id, contents) =>
      withId(id, async (safe) => {
        const entry: DbEntry = { id: safe, updatedAtIso: now().toISOString(), contents };
        await run('readwrite', (store) => store.put(entry));
      }),
    remove: (id) =>
      withId(id, async (safe) => {
        await run('readwrite', (store) => store.delete(safe));
      }),
    restore: (id, contents, updatedAtIso) =>
      withId(id, async (safe) => {
        const entry: DbEntry = { id: safe, updatedAtIso, contents };
        await run('readwrite', (store) => store.put(entry));
      }),
  };
}

/**
 * Сейвы в IndexedDB с однократным переносом из localStorage: старые слоты
 * переезжают со своим временем записи и освобождают квоту localStorage.
 * Слот, который уже есть в IndexedDB, не перезаписывается — он новее.
 * Если перенос слота не удался, он остаётся в localStorage до следующего раза.
 */
export function migratingStorage(source: Storage, target: RestorableStorage): IStorage {
  let migrated: Promise<void> | undefined;
  const migrate = () => {
    migrated ??= (async () => {
      const keys: string[] = [];
      for (let index = 0; index < source.length; index += 1) {
        const key = source.key(index);
        if (key !== null && key.startsWith(WEB_PREFIX)) {
          keys.push(key);
        }
      }
      for (const key of keys) {
        const id = key.slice(WEB_PREFIX.length);
        const raw = source.getItem(key);
        try {
          const entry = JSON.parse(raw ?? '') as WebEntry;
          if ((await target.read(id)) === null) {
            await target.restore(id, entry.contents, entry.updatedAtIso);
          }
          source.removeItem(key);
        } catch {
          // Битую или неперенесённую запись не трогаем: данные игрока не теряются молча.
        }
      }
    })();
    return migrated;
  };
  const after = <T>(use: () => Promise<T>) => migrate().then(use);
  return {
    list: () => after(() => target.list()),
    read: (id) => after(() => target.read(id)),
    write: (id, contents) => after(() => target.write(id, contents)),
    remove: (id) => after(() => target.remove(id)),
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
