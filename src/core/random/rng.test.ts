import { describe, expect, it } from 'vitest';
import { createRng, pick, seedFromString, shuffle } from './rng.ts';

const take = (seed: number, count: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng.nextUint32());
};

describe('createRng', () => {
  it('воспроизводит одну и ту же последовательность для одного seed', () => {
    expect(take(42, 10)).toEqual(take(42, 10));
  });

  it('даёт разные последовательности для разных seed', () => {
    expect(take(42, 10)).not.toEqual(take(43, 10));
  });

  it('фиксирует эталонную последовательность (golden master)', () => {
    expect(take(1, 5)).toEqual([2693262067, 11749833, 2265367787, 4213581821, 4159151403]);
  });

  it('возвращает беззнаковые 32-битные целые', () => {
    const rng = createRng(seedFromString('career'));
    for (let i = 0; i < 1000; i += 1) {
      const value = rng.nextUint32();
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(0xffffffff);
    }
  });

  it('позволяет продолжить последовательность из сохранённого состояния', () => {
    const original = createRng(7);
    original.nextUint32();
    original.nextUint32();
    const restored = createRng(original.getState());
    expect([restored.nextUint32(), restored.nextUint32()]).toEqual([
      original.nextUint32(),
      original.nextUint32(),
    ]);
  });
});

describe('nextInt', () => {
  it('держится в заданных границах', () => {
    const rng = createRng(123);
    for (let i = 0; i < 5000; i += 1) {
      const value = rng.nextInt(3, 9);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(9);
    }
  });

  it('покрывает все значения диапазона', () => {
    const rng = createRng(2024);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i += 1) {
      seen.add(rng.nextInt(0, 5));
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('распределён примерно равномерно', () => {
    const rng = createRng(555);
    const counts = new Array<number>(10).fill(0);
    const total = 100_000;
    for (let i = 0; i < total; i += 1) {
      const index = rng.nextInt(0, 9);
      counts[index] = (counts[index] as number) + 1;
    }
    for (const count of counts) {
      expect(count).toBeGreaterThan(total / 10 - 500);
      expect(count).toBeLessThan(total / 10 + 500);
    }
  });

  it('возвращает единственное значение для вырожденного диапазона', () => {
    const rng = createRng(1);
    expect(rng.nextInt(4, 4)).toBe(4);
  });

  it('отвергает некорректные границы', () => {
    const rng = createRng(1);
    expect(() => rng.nextInt(5, 1)).toThrow();
    expect(() => rng.nextInt(0.5, 3)).toThrow();
  });
});

describe('seedFromString', () => {
  it('детерминирован и различает строки', () => {
    expect(seedFromString('Мой клуб')).toBe(seedFromString('Мой клуб'));
    expect(seedFromString('Мой клуб')).not.toBe(seedFromString('Мой клубb'));
  });
});

describe('pick и shuffle', () => {
  it('pick выбирает элемент из списка', () => {
    const rng = createRng(9);
    const items = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 100; i += 1) {
      expect(items).toContain(pick(rng, items));
    }
  });

  it('pick падает на пустом списке', () => {
    expect(() => pick(createRng(1), [])).toThrow();
  });

  it('shuffle сохраняет состав и не мутирует источник', () => {
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    const result = shuffle(createRng(77), source);
    expect(source).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...result].sort((a, b) => a - b)).toEqual(source);
    expect(result).not.toEqual(source);
  });

  it('shuffle детерминирован по seed', () => {
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(shuffle(createRng(77), source)).toEqual(shuffle(createRng(77), source));
  });
});
