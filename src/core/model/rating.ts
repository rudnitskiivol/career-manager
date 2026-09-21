import type { AttributeKey, Attributes, Position } from './types.ts';
import { POSITIONS } from './types.ts';

/**
 * Веса атрибутов по позициям в процентах; сумма каждой позиции — ровно 100,
 * поэтому overall считается целочисленно и одинаково на любой платформе.
 */
export const POSITION_WEIGHTS: Readonly<Record<Position, Readonly<Record<AttributeKey, number>>>> = {
  GK: { pace: 5, shooting: 0, passing: 5, dribbling: 0, defending: 0, physical: 10, goalkeeping: 80 },
  CB: { pace: 12, shooting: 8, passing: 10, dribbling: 5, defending: 40, physical: 25, goalkeeping: 0 },
  LB: { pace: 25, shooting: 3, passing: 17, dribbling: 12, defending: 30, physical: 13, goalkeeping: 0 },
  RB: { pace: 25, shooting: 3, passing: 17, dribbling: 12, defending: 30, physical: 13, goalkeeping: 0 },
  DM: { pace: 10, shooting: 5, passing: 25, dribbling: 10, defending: 30, physical: 20, goalkeeping: 0 },
  CM: { pace: 11, shooting: 12, passing: 30, dribbling: 18, defending: 15, physical: 14, goalkeeping: 0 },
  AM: { pace: 16, shooting: 20, passing: 26, dribbling: 26, defending: 6, physical: 6, goalkeeping: 0 },
  LW: { pace: 28, shooting: 18, passing: 16, dribbling: 28, defending: 4, physical: 6, goalkeeping: 0 },
  RW: { pace: 28, shooting: 18, passing: 16, dribbling: 28, defending: 4, physical: 6, goalkeeping: 0 },
  ST: { pace: 22, shooting: 35, passing: 8, dribbling: 18, defending: 2, physical: 15, goalkeeping: 0 },
};

/** Ограничивает целое значение отрезком. */
export function clampInt(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  return value > max ? max : value;
}

/** Сила игрока на указанной позиции, 1..99. */
export function computeOverall(attributes: Attributes, position: Position): number {
  const weights = POSITION_WEIGHTS[position];
  let total = 0;
  for (const key of Object.keys(weights) as AttributeKey[]) {
    total += weights[key] * attributes[key];
  }
  // Деление с округлением к ближайшему целому, без float.
  return clampInt(Math.trunc((total + 50) / 100), 1, 99);
}

/** Позиции, на которых игрок с такими атрибутами сильнее всего. */
export function bestPositions(attributes: Attributes, count: number): Position[] {
  const ranked = POSITIONS.map((position) => ({
    position,
    overall: computeOverall(attributes, position),
  }));
  ranked.sort((a, b) =>
    b.overall === a.overall
      ? POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position)
      : b.overall - a.overall,
  );
  return ranked.slice(0, count).map((entry) => entry.position);
}
