/**
 * Детерминированный PRNG для ядра. Единственный источник случайности:
 * состояние хранится в сейве, поэтому один и тот же seed всегда даёт
 * одну и ту же последовательность на любой платформе.
 */
export interface Rng {
  /** Целое в [0, 2^32). */
  nextUint32(): number;
  /** Целое в [minInclusive, maxInclusive]. */
  nextInt(minInclusive: number, maxInclusive: number): number;
  /** Текущее состояние для сериализации. */
  getState(): number;
}

const MASK_32 = 0xffffffff;

/** Хеширует произвольную строку в 32-битный seed (FNV-1a). */
export function seedFromString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * mulberry32: целочисленная арифметика, никаких float-операций,
 * поэтому результат идентичен на x86 и ARM.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1) >>> 0;
    z = (z ^ (z + (Math.imul(z ^ (z >>> 7), z | 61) >>> 0))) >>> 0;
    return ((z ^ (z >>> 14)) & MASK_32) >>> 0;
  };

  return {
    nextUint32,
    nextInt(minInclusive: number, maxInclusive: number): number {
      if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
        throw new Error('nextInt принимает только целые границы');
      }
      if (maxInclusive < minInclusive) {
        throw new Error('Верхняя граница меньше нижней');
      }
      const range = maxInclusive - minInclusive + 1;
      // Отбрасываем хвост, чтобы распределение осталось равномерным.
      const limit = MASK_32 + 1 - ((MASK_32 + 1) % range);
      let value = nextUint32();
      while (value >= limit) {
        value = nextUint32();
      }
      return minInclusive + (value % range);
    },
    getState(): number {
      return state;
    },
  };
}

/** Выбирает элемент списка. */
export function pick<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) {
    throw new Error('Нельзя выбрать элемент из пустого списка');
  }
  return items[rng.nextInt(0, items.length - 1)] as T;
}

/** Перемешивание Фишера — Йетса, возвращает новый массив. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = rng.nextInt(0, i);
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}
