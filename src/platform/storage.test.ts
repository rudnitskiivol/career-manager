import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import type { IStorage } from './types.ts';
import { bridgeStorage, indexedDbStorage, memoryStorage, webStorage } from './storage.ts';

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
