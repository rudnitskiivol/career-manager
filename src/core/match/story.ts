/**
 * Рассказ о матче: чем кончился каждый удар, кто владел мячом и давил. На счёт и
 * поток PRNG матча это не влияет — всё выводится из ключа матча, минуты и
 * игрока, поэтому сохранённый матч после загрузки рассказывается теми же словами.
 */
import type { ClubId, MatchStats, PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { createRng, seedFromString } from '../random/rng.ts';
import type { MatchReport, MatchShot, RunningMatch } from './minutes.ts';
import { MINUTES_PER_MATCH } from './minutes.ts';

export const SHOT_OUTCOMES = ['goal', 'saved', 'blocked', 'wide', 'post'] as const;

export type ShotOutcome = (typeof SHOT_OUTCOMES)[number];

export interface StoryShot {
  readonly minute: number;
  readonly clubId: ClubId;
  readonly playerId: PlayerId;
  readonly outcome: ShotOutcome;
}

/** Что нужно рассказу от матча — идущего или уже сыгранного. */
export interface StoryMatch {
  readonly homeId: ClubId;
  /** Сыгранных минут. */
  readonly minute: number;
  readonly shots: readonly MatchShot[];
  /** Доля полузащиты хозяев, проценты. */
  readonly midfieldPct: number;
}

export function runningStory(match: RunningMatch): StoryMatch {
  const { kickoffHome, kickoffAway } = match;
  return {
    homeId: match.home.clubId,
    minute: match.minute,
    shots: match.shots,
    midfieldPct: Math.trunc((kickoffHome.midfield * 100) / (kickoffHome.midfield + kickoffAway.midfield)),
  };
}

/** Рассказ о сыгранном матче; у быстрой симуляции ударов по минутам нет — undefined. */
export function reportStory(homeId: ClubId, report: MatchReport): StoryMatch | undefined {
  return report.shots === undefined
    ? undefined
    : { homeId, minute: MINUTES_PER_MATCH, shots: report.shots, midfieldPct: report.homePossession };
}

/** Доли исходов удара без гола, в процентах; остаток — мимо. */
const SAVED_PCT = 28;
const BLOCKED_PCT = 26;
const POST_PCT = 3;

/** С каким весом владение тянется к соотношению полузащит: в первые минуты иначе было бы 100/0. */
const POSSESSION_PRIOR = 30;

/** Предел давления за минуту в условных единицах. */
export const MAX_PRESSURE = 100;
const BASE_PRESSURE = 30;
const SHOT_PRESSURE = 55;
/** Вес соседних минут при сглаживании: сама минута, соседняя, через одну. */
const SMOOTHING: readonly number[] = [3, 2, 1];

function roll(key: string): number {
  return createRng(seedFromString(key)).nextInt(1, 100);
}

function outcomeOf(matchKey: string, shot: MatchShot): ShotOutcome {
  if (shot.goal) {
    return 'goal';
  }
  const value = roll(`${matchKey}:shot:${shot.minute}:${shot.playerId}`);
  if (value <= SAVED_PCT) {
    return 'saved';
  }
  if (value <= SAVED_PCT + BLOCKED_PCT) {
    return 'blocked';
  }
  return value <= SAVED_PCT + BLOCKED_PCT + POST_PCT ? 'post' : 'wide';
}

export function matchStory(matchKey: string, match: StoryMatch): StoryShot[] {
  return match.shots.map((shot) => ({
    minute: shot.minute,
    clubId: shot.clubId,
    playerId: shot.playerId,
    outcome: outcomeOf(matchKey, shot),
  }));
}

/**
 * Кто владел мячом на минуте: единственный бивший, иначе — жребий по силе
 * полузащит. Если били обе команды, минута у той, что забила.
 */
export function minuteAttack(matchKey: string, match: StoryMatch, minute: number): 'home' | 'away' {
  const shots = match.shots.filter((shot) => shot.minute === minute);
  const main = shots.find((shot) => shot.goal) ?? (shots.length === 1 ? shots[0] : undefined);
  if (main !== undefined) {
    return main.clubId === match.homeId ? 'home' : 'away';
  }
  return roll(`${matchKey}:ball:${minute}`) <= match.midfieldPct ? 'home' : 'away';
}

/** Владение хозяев в процентах на сыгранные минуты. */
export function matchPossession(matchKey: string, match: StoryMatch): number {
  let home = 0;
  for (let minute = 1; minute <= match.minute; minute += 1) {
    home += minuteAttack(matchKey, match, minute) === 'home' ? 1 : 0;
  }
  return Math.trunc((home * 100 + match.midfieldPct * POSSESSION_PRIOR) / (match.minute + POSSESSION_PRIOR));
}

/** Удары, удары в створ и владение — одни и те же в живом матче и в его итогах. */
export function matchStats(matchKey: string, match: StoryMatch): MatchStats {
  const shots = matchStory(matchKey, match);
  const count = (home: boolean, onTarget: boolean) =>
    shots.filter(
      (shot) =>
        (shot.clubId === match.homeId) === home &&
        (!onTarget || shot.outcome === 'goal' || shot.outcome === 'saved'),
    ).length;
  return {
    homeShots: count(true, false),
    awayShots: count(false, false),
    homeOnTarget: count(true, true),
    awayOnTarget: count(false, true),
    homePossession: matchPossession(matchKey, match),
  };
}

/** Давление по сыгранным минутам, −100..100: плюс — хозяева, минус — гости. */
export function matchPressure(matchKey: string, match: StoryMatch): number[] {
  const raw: number[] = [];
  for (let minute = 1; minute <= match.minute; minute += 1) {
    let value = minuteAttack(matchKey, match, minute) === 'home' ? BASE_PRESSURE : -BASE_PRESSURE;
    for (const shot of match.shots) {
      if (shot.minute === minute) {
        value += shot.clubId === match.homeId ? SHOT_PRESSURE : -SHOT_PRESSURE;
      }
    }
    raw.push(value);
  }
  return raw.map((_, index) => {
    let sum = 0;
    let weight = 0;
    for (let step = 1 - SMOOTHING.length; step < SMOOTHING.length; step += 1) {
      const value = raw[index + step];
      if (value !== undefined) {
        const share = SMOOTHING[Math.abs(step)] as number;
        sum += value * share;
        weight += share;
      }
    }
    return clampInt(Math.trunc((sum * 3) / (weight * 2)), -MAX_PRESSURE, MAX_PRESSURE);
  });
}
