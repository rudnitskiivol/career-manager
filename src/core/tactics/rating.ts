/**
 * Эффективный рейтинг игрока в слоте состава: позиционный штраф, форма и фитнес.
 * Сила игрока на чужой позиции считается по её весам атрибутов, поэтому вратарь
 * в атаке проваливается сам по себе, а штраф лишь добавляет к этому разницу опыта.
 */
import type { Player, Position } from '../model/types.ts';
import { clampInt, computeOverall } from '../model/rating.ts';

/** Знакомая, но не основная позиция. */
export const ALT_POSITION_PENALTY = 2;
/** Чужая позиция: штраф сверх пересчёта overall по её весам. */
export const OFF_POSITION_PENALTY = 6;
/** Нулевой фитнес снимает столько пунктов рейтинга. */
export const FITNESS_PENALTY_MAX = 20;
/** Единица формы (−5..+5) меняет рейтинг на столько пунктов. */
export const FORM_WEIGHT = 1;

/** Сила игрока на позиции без учёта состояния. */
export function positionRating(player: Player, position: Position): number {
  if (player.position === position) {
    return player.overall;
  }
  const raw = computeOverall(player.attributes, position);
  const penalty = player.altPositions.includes(position)
    ? ALT_POSITION_PENALTY
    : OFF_POSITION_PENALTY;
  return clampInt(raw - penalty, 1, 99);
}

/** Рейтинг с произвольным фитнесом: нужен внутри матча, где фитнес падает по минутам. */
export function ratingWithFitness(player: Player, position: Position, fitness: number): number {
  const tired = Math.trunc(((100 - clampInt(fitness, 0, 100)) * FITNESS_PENALTY_MAX) / 100);
  return clampInt(positionRating(player, position) + player.form * FORM_WEIGHT - tired, 1, 99);
}

/** Рейтинг игрока в слоте с учётом его текущего состояния. */
export function effectiveRating(player: Player, position: Position): number {
  return ratingWithFitness(player, position, player.fitness);
}
