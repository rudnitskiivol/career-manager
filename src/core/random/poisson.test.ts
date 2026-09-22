import { describe, expect, it } from 'vitest';
import { createRng } from './rng.ts';
import { MAX_LAMBDA_100, MAX_POISSON_VALUE, samplePoisson } from './poisson.ts';

const sample = (lambda100: number, count: number, seed = 7): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => samplePoisson(rng, lambda100));
};

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const share = (values: readonly number[], value: number): number =>
  values.filter((item) => item === value).length / values.length;

describe('samplePoisson', () => {
  it('детерминирован по seed', () => {
    expect(sample(135, 50)).toEqual(sample(135, 50));
    expect(sample(135, 50)).not.toEqual(sample(135, 50, 8));
  });

  it('нулевая интенсивность даёт ноль', () => {
    expect(sample(0, 20)).toEqual(Array.from({ length: 20 }, () => 0));
  });

  it('среднее сходится к интенсивности', () => {
    for (const lambda100 of [50, 135, 270, 500]) {
      const values = sample(lambda100, 50_000);
      const expected = lambda100 / 100;
      expect(Math.abs(mean(values) - expected), `λ=${expected}`).toBeLessThan(expected * 0.04);
    }
  });

  it('доля нулей совпадает с e^-λ', () => {
    for (const lambda100 of [100, 150, 250]) {
      const values = sample(lambda100, 50_000);
      const expected = Math.exp(-lambda100 / 100);
      expect(Math.abs(share(values, 0) - expected), `λ=${lambda100 / 100}`).toBeLessThan(0.01);
    }
  });

  it('дисперсия близка к среднему', () => {
    const values = sample(135, 50_000);
    const average = mean(values);
    const variance = mean(values.map((value) => (value - average) * (value - average)));
    expect(Math.abs(variance - average)).toBeLessThan(average * 0.08);
  });

  it('не выходит за потолок и не отрицателен', () => {
    const values = sample(MAX_LAMBDA_100, 20_000);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(MAX_POISSON_VALUE);
  });

  it('отвергает некорректную интенсивность', () => {
    const rng = createRng(1);
    expect(() => samplePoisson(rng, -1)).toThrow(/неотрицательным/);
    expect(() => samplePoisson(rng, 1.5)).toThrow(/неотрицательным/);
    expect(() => samplePoisson(rng, MAX_LAMBDA_100 + 1)).toThrow(/не поддерживается/);
  });
});
