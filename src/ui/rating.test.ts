import { describe, expect, it } from 'vitest';
import { matchRatingColor, ratingColor, ratingTier } from './rating.ts';

describe('цвет рейтинга', () => {
  it('пороги FC: 80+, 70-е, 60-е, 50-е, ниже', () => {
    expect(ratingTier(99)).toBe('elite');
    expect(ratingTier(80)).toBe('elite');
    expect(ratingTier(79)).toBe('good');
    expect(ratingTier(70)).toBe('good');
    expect(ratingTier(69)).toBe('fair');
    expect(ratingTier(60)).toBe('fair');
    expect(ratingTier(59)).toBe('poor');
    expect(ratingTier(50)).toBe('poor');
    expect(ratingTier(49)).toBe('bad');
    expect(ratingTier(1)).toBe('bad');
  });

  it('цвет — переменная темы ступени', () => {
    expect(ratingColor(82)).toBe('var(--rating-elite)');
    expect(ratingColor(45)).toBe('var(--rating-bad)');
  });

  it('оценка за матч ×10 красится по тем же порогам', () => {
    expect(matchRatingColor(84)).toBe('var(--rating-elite)');
    expect(matchRatingColor(71)).toBe('var(--rating-good)');
    expect(matchRatingColor(64)).toBe('var(--rating-fair)');
  });
});
