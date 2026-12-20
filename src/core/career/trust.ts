/**
 * Доверие совета. По ходу сезона это настроение: после первых туров оно тянется
 * к уровню «идём по задаче» (не ниже доверия на начало сезона) или «отстаём»
 * (не выше его), результат матча лишь качает его. Так шапка говорит то же,
 * что таблица, а не копит случайное блуждание. Итог сезона считается от
 * доверия на его начало (`seasonBaseTrust`): выполненная задача оставляет
 * совет довольным, проваленная доверия не прибавляет. Все дельты целые.
 */
import type { ClubId, Fixture } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { objectiveMet } from './objective.ts';
import type { CareerState } from './types.ts';
import { TRUST_MAX, TRUST_MIN, TRUST_START } from './types.ts';

export type RoundOutcome = 'win' | 'draw' | 'loss';

export const TRUST_WIN = 1;
export const TRUST_DRAW = 0;
export const TRUST_LOSS = -1;
/** Предел изменения доверия за один тур. */
export const TRUST_ROUND_MAX = 3;
/** До этого тура таблица — шум: совет не судит по первым матчам. */
export const TRUST_JUDGE_ROUND = 6;
/** Куда тянется доверие, пока клуб идёт по задаче (если на начало сезона было ниже). */
export const TRUST_ON_TRACK = 65;
/** Куда опускается доверие, пока клуб отстаёт от задачи (если на начало сезона было выше). */
export const TRUST_OFF_TRACK = 40;
/** Насколько за тур доверие подтягивается к своему уровню. */
export const TRUST_PULL = 2;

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

/**
 * Дельта доверия за тур `round`: подтяжка к уровню плюс результат матча.
 * Уровень зависит от доверия на начало сезона `base`: идущему по задаче — не
 * ниже `TRUST_ON_TRACK` (довольный совет не остывает, пока всё по плану),
 * отстающему — не выше `TRUST_OFF_TRACK` (предупреждённый тренер не теряет
 * больше, чем уже потерял, до итога сезона).
 */
export function roundTrustDelta(
  trust: number,
  base: number,
  outcome: RoundOutcome,
  place: number,
  targetPlaceValue: number,
  round: number,
): number {
  if (round < TRUST_JUDGE_ROUND) {
    return 0;
  }
  const level = objectiveMet(targetPlaceValue, place)
    ? Math.max(base, TRUST_ON_TRACK)
    : Math.min(base, TRUST_OFF_TRACK);
  const pull = clampInt(level - trust, -TRUST_PULL, TRUST_PULL);
  return clampInt(OUTCOME_TRUST[outcome] + pull, -TRUST_ROUND_MAX, TRUST_ROUND_MAX);
}

/**
 * Доверие на начало сезона — от него считается итог: настроение по ходу
 * сезона не копится в оценку. Берётся из последнего события карьеры
 * (назначение, итог прошлого сезона), поэтому в сейве ничего не добавлено.
 */
export function seasonBaseTrust(career: CareerState): number {
  return career.events.at(-1)?.trust ?? career.trust;
}

/**
 * Доверие после итога сезона: выполненная задача оставляет совет довольным, как
 * бы ни шёл сезон; проваленная (хотя бы в еврокубке) доверия не прибавляет.
 */
export function verdictTrust(base: number, delta: number, met: boolean): number {
  const trust = withTrust(base, delta);
  return met ? Math.max(trust, TRUST_START) : Math.min(trust, base);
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
