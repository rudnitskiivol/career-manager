/**
 * Цвет рейтинга по порогам FC: 80+ — зелёный, 70-е — жёлто-зелёный, 60-е —
 * жёлтый, 50-е — оранжевый, ниже — красный. Одна функция на всю игру: OVR,
 * атрибуты, оценки скаутов и диапазоны («73–83» — цветом нижней границы).
 */

export type RatingTier = 'elite' | 'good' | 'fair' | 'poor' | 'bad';

/** Нижние границы ступеней, от высшей к низшей. */
export const RATING_TIERS: readonly (readonly [number, RatingTier])[] = [
  [80, 'elite'],
  [70, 'good'],
  [60, 'fair'],
  [50, 'poor'],
];

export function ratingTier(value: number): RatingTier {
  for (const [floor, tier] of RATING_TIERS) {
    if (value >= floor) {
      return tier;
    }
  }
  return 'bad';
}

/** CSS-переменная цвета ступени: сами цвета — в токенах темы. */
export function ratingColor(value: number): string {
  return `var(--rating-${ratingTier(value)})`;
}

/**
 * Оценка за матч хранится ×10 (6.4 → 64), поэтому те же пороги дают FC-цвета
 * оценок: 8.0+ — зелёная, 7.x — жёлто-зелёная, 6.x — жёлтая.
 */
export function matchRatingColor(rating10: number): string {
  return ratingColor(rating10);
}
