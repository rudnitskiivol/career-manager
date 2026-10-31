/**
 * Форма игрока (−5..+5) по оценкам за матчи. Форма сыгравшего сдвигается к
 * оценке: новая = округлённое (2·старая + вклад) / 3, где вклад — отклонение
 * оценки от средней, по пункту за FORM_STEP десятых. Не игравшие форму не
 * меняют. Арифметика целочисленная: результат одинаков на любой платформе.
 */
import type { Club, League, PlayerId, PlayerRating } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';

export const FORM_MIN = -5;
export const FORM_MAX = 5;
/** Оценка, при которой форма тянется к нулю. */
export const FORM_NEUTRAL_RATING = 65;
/** Сколько десятых оценки дают пункт вклада в форму. */
export const FORM_STEP = 4;

/** Деление на 3 с округлением половины от нуля; ноль — всегда +0, иначе сейв не совпадёт. */
function roundThird(value: number): number {
  const magnitude = Math.trunc((Math.abs(value) * 2 + 3) / 6);
  return value < 0 && magnitude > 0 ? -magnitude : magnitude;
}

export function nextForm(form: number, rating: number): number {
  const impulse = clampInt(
    Math.trunc((rating - FORM_NEUTRAL_RATING) / FORM_STEP),
    FORM_MIN,
    FORM_MAX,
  );
  return clampInt(roundThird(form * 2 + impulse), FORM_MIN, FORM_MAX);
}

/** Лига с формой сыгравших по оценкам тура; вход не меняется. */
export function applyMatchForm<T extends League>(league: T, ratings: readonly PlayerRating[]): T {
  const byPlayer = new Map<PlayerId, number>(ratings.map((one) => [one.playerId, one.rating]));
  const clubs: Club[] = league.clubs.map((club) => {
    let changed = false;
    const squad = club.squad.map((player) => {
      const rating = byPlayer.get(player.id);
      if (rating === undefined) {
        return player;
      }
      const form = nextForm(player.form, rating);
      if (form === player.form) {
        return player;
      }
      changed = true;
      return { ...player, form };
    });
    return changed ? { ...club, squad } : club;
  });
  return { ...league, clubs };
}
