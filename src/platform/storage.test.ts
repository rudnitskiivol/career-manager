import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { IStorage } from './types.ts';
import { bridgeStorage, indexedDbStorage, memoryStorage, migratingStorage, webStorage } from './storage.ts';

/** Подобие localStorage: того же интерфейса достаточно для проверки слотов. */
function fakeStore(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  } as Storage;
}

const clock = () => new Date('2026-08-01T12:00:00.000Z');

const variants: readonly [string, () => IStorage][] = [
  ['память', () => memoryStorage(clock)],
  ['localStorage', () => webStorage(fakeStore(), clock)],
  ['IndexedDB', () => indexedDbStorage(new IDBFactory(), 'test', clock)],
  ['IndexedDB с переносом из localStorage', () => migratingStorage(fakeStore(), indexedDbStorage(new IDBFactory(), 'test', clock))],
];

for (const [name, make] of variants) {
  describe(`хранилище: ${name}`, () => {
    it('записанный слот читается как есть', async () => {
      const storage = make();
      await storage.write('slot1', '{"a":1}');
      expect(await storage.read('slot1')).toBe('{"a":1}');
    });

    it('незнакомый слот даёт null', async () => {
      expect(await make().read('slot9')).toBeNull();
    });

    it('перезапись заменяет содержимое', async () => {
      const storage = make();
      await storage.write('slot1', 'первое');
      await storage.write('slot1', 'второе');
      expect(await storage.read('slot1')).toBe('второе');
      expect(await storage.list()).toHaveLength(1);
    });

    it('список отсортирован и знает время и размер', async () => {
      const storage = make();
      await storage.write('b', 'аб');
      await storage.write('a', 'x');
      expect(await storage.list()).toEqual([
        { id: 'a', updatedAtIso: '2026-08-01T12:00:00.000Z', sizeBytes: 1 },
        { id: 'b', updatedAtIso: '2026-08-01T12:00:00.000Z', sizeBytes: 4 },
      ]);
    });

    it('удаление убирает слот из списка', async () => {
      const storage = make();
      await storage.write('slot1', 'текст');
      await storage.remove('slot1');
      expect(await storage.read('slot1')).toBeNull();
      expect(await storage.list()).toEqual([]);
    });

    it('имя слота с путём отвергается', async () => {
      await expect(make().write('../побег', 'x')).rejects.toThrow(/Недопустимое имя слота/);
    });
  });
}

describe('bridgeStorage', () => {
  it('вызовы уходят в мост, имя слота проверяется до этого', async () => {
    const calls: string[] = [];
    const storage = bridgeStorage({
      list: () => {
        calls.push('list');
        return Promise.resolve([]);
      },
      read: (id) => {
        calls.push(`read:${id}`);
        return Promise.resolve(null);
      },
      write: (id, contents) => {
        calls.push(`write:${id}:${contents}`);
        return Promise.resolve();
      },
      remove: (id) => {
        calls.push(`remove:${id}`);
        return Promise.resolve();
      },
    });

    await storage.list();
    await storage.read('slot1');
    await storage.write('slot1', 'текст');
    await storage.remove('slot1');
    await expect(storage.read('../побег')).rejects.toThrow(/Недопустимое имя слота/);

    expect(calls).toEqual(['list', 'read:slot1', 'write:slot1:текст', 'remove:slot1']);
  });
});

describe('перенос сейвов из localStorage в IndexedDB', () => {
  const old = (contents: string, updatedAtIso: string) => JSON.stringify({ contents, updatedAtIso });

  it('старые слоты переезжают со своим временем и уходят из localStorage, настройки остаются', async () => {
    const local = fakeStore();
    local.setItem('career.save.autosave', old('сейв-1', '2026-05-01T10:00:00.000Z'));
    local.setItem('career.save.slot1', old('сейв-2', '2026-06-01T10:00:00.000Z'));
    local.setItem('career.pref.theme', 'dark');
    const saves = migratingStorage(local, indexedDbStorage(new IDBFactory(), 'saves', clock));

    expect(await saves.list()).toEqual([
      { id: 'autosave', updatedAtIso: '2026-05-01T10:00:00.000Z', sizeBytes: 'сейв-1'.length * 2 - 2 },
      { id: 'slot1', updatedAtIso: '2026-06-01T10:00:00.000Z', sizeBytes: 'сейв-2'.length * 2 - 2 },
    ]);
    expect(await saves.read('slot1')).toBe('сейв-2');
    expect(local.getItem('career.save.autosave')).toBeNull();
    expect(local.getItem('career.pref.theme')).toBe('dark');
  });

  it('слот, который уже есть в IndexedDB, не перезаписывается старым', async () => {
    const factory = new IDBFactory();
    await indexedDbStorage(factory, 'saves', clock).write('slot1', 'новый');
    const local = fakeStore();
    local.setItem('career.save.slot1', old('старый', '2026-01-01T00:00:00.000Z'));
    const saves = migratingStorage(local, indexedDbStorage(factory, 'saves', clock));
    expect(await saves.read('slot1')).toBe('новый');
    expect(local.getItem('career.save.slot1')).toBeNull();
  });

  it('битая запись остаётся в localStorage, остальные переносятся', async () => {
    const local = fakeStore();
    local.setItem('career.save.slot1', 'не json');
    local.setItem('career.save.slot2', old('целый', '2026-02-01T00:00:00.000Z'));
    const saves = migratingStorage(local, indexedDbStorage(new IDBFactory(), 'saves', clock));
    expect(await saves.read('slot2')).toBe('целый');
    expect(local.getItem('career.save.slot1')).toBe('не json');
  });
});
