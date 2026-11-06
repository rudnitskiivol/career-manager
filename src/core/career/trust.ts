/**
 * Доверие совета. За тур оно двигается мало и зависит от результата матча
 * и положения относительно задачи; за сезон — сразу на величину, пропорциональную
 * отклонению от требуемого места. Все дельты целые и ограничены, поэтому
 * доверие не уходит в крайности от одной серии.
 */
import type { ClubId, Fixture } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { objectiveMet } from './objective.ts';
import { TRUST_MAX, TRUST_MIN } from './types.ts';

export type RoundOutcome = 'win' | 'draw' | 'loss';

export const TRUST_WIN = 2;
export const TRUST_DRAW = 0;
export const TRUST_LOSS = -2;
/** Предел изменения доверия за один тур. */
export const TRUST_ROUND_MAX = 3;

/** Плюс-минус за сезонную задачу сверх отклонения по местам. */
export const TRUST_OBJECTIVE_BONUS = 10;
/** Доверие за каждое место отклонения от задачи. */
export const TRUST_PER_PLACE = 3;
/** Плюс-минус за задачу в еврокубке. */
export const TRUST_EUROPE = 5;
/** Предел изменения доверия за сезон. */
export const TRUST_SEASON_MAX = 30;

/** Исход матча для клуба; undefined — матч не сыгран или клуб в нём не участвует. */
export function matchOutcome(fixture: Fixture, clubId: ClubId): RoundOutcome | undefined {
  const result = fixture.result;
  if (result === undefined || (fixture.homeId !== clubId && fixture.awayId !== clubId)) {
    return undefined;
  }
  const home = fixture.homeId === clubId;
  const own = home ? result.homeGoals : result.awayGoals;
  const other = home ? result.awayGoals : result.homeGoals;
  if (own > other) {
    return 'win';
  }
  return own === other ? 'draw' : 'loss';
}

const OUTCOME_TRUST: Record<RoundOutcome, number> = {
  win: TRUST_WIN,
  draw: TRUST_DRAW,
  loss: TRUST_LOSS,
};

/** Дельта доверия за тур: результат матча плюс место относительно задачи. */
export function roundTrustDelta(
  outcome: RoundOutcome,
  place: number,
  targetPlaceValue: number,
): number {
  const standing = objectiveMet(targetPlaceValue, place) ? 1 : -1;
  return clampInt(OUTCOME_TRUST[outcome] + standing, -TRUST_ROUND_MAX, TRUST_ROUND_MAX);
}

/** Дельта доверия за сезон: выполнена задача или нет и насколько. */
export function seasonTrustDelta(place: number, targetPlaceValue: number): number {
  const gap = targetPlaceValue - place;
  const bonus = gap >= 0 ? TRUST_OBJECTIVE_BONUS : -TRUST_OBJECTIVE_BONUS;
  return clampInt(bonus + gap * TRUST_PER_PLACE, -TRUST_SEASON_MAX, TRUST_SEASON_MAX);
}

/** Доверие после изменения, зажатое в границы шкалы. */
export function withTrust(trust: number, delta: number): number {
  return clampInt(trust + delta, TRUST_MIN, TRUST_MAX);
}
