/**
 * Распределение Пуассона на целых числах. Интенсивность передаётся в фиксированной
 * точке (λ × 100), вероятности считаются в масштабе SCALE, экспонента — рядом Тейлора
 * без Math.exp: результат обязан совпадать на x86 и ARM.
 */
import type { Rng } from './rng.ts';

const SCALE = 1_000_000;

/** Потолок числа голов: обрывает хвост распределения, чтобы цикл всегда завершался. */
export const MAX_POISSON_VALUE = 12;

/** Максимальная интенсивность: выше сумма ряда теряет точность в фиксированной точке. */
export const MAX_LAMBDA_100 = 600;

/** e^(lambda100 / 100) в масштабе SCALE. */
function expScaled(lambda100: number): number {
  let term = SCALE;
  let sum = SCALE;
  for (let k = 1; k <= 40; k += 1) {
    term = Math.trunc((term * lambda100) / (100 * k));
    if (term === 0) {
      break;
    }
    sum += term;
  }
  return sum;
}

/**
 * Одна выборка из Пуассона методом обратной функции: вероятности идут по
 * рекуррентной формуле p(k+1) = p(k) · λ / (k+1), сравнение — с одним броском PRNG.
 */
export function samplePoisson(rng: Rng, lambda100: number): number {
  if (!Number.isInteger(lambda100) || lambda100 < 0) {
    throw new Error('Интенсивность задаётся неотрицательным целым (λ × 100)');
  }
  if (lambda100 > MAX_LAMBDA_100) {
    throw new Error(`Интенсивность выше ${MAX_LAMBDA_100} (λ × 100) не поддерживается`);
  }
  if (lambda100 === 0) {
    return 0;
  }

  let probability = Math.trunc((SCALE * SCALE) / expScaled(lambda100));
  let cumulative = probability;
  const roll = rng.nextInt(0, SCALE - 1);
  let value = 0;
  while (roll >= cumulative && value < MAX_POISSON_VALUE) {
    value += 1;
    probability = Math.trunc((probability * lambda100) / (100 * value));
    cumulative += probability;
  }
  return value;
}
