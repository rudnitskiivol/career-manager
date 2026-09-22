/**
 * Симуляция матча, шаг A: сила линий → ожидаемые голы → Пуассон → счёт.
 * Ожидаемые голы хранятся в фиксированной точке (xG × 100).
 */
import type { Rng } from '../random/rng.ts';
import { MAX_LAMBDA_100, samplePoisson } from '../random/poisson.ts';
import type { Club, ClubId, Fixture, MatchResult } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { TeamStrength } from './strength.ts';
import { teamStrength } from './strength.ts';

/** База ожидаемых голов при равных командах (xG × 100); разница — преимущество поля. */
export const BASE_XG_HOME_100 = 147;
export const BASE_XG_AWAY_100 = 117;

/** Один пункт превосходства в атаке над обороной соперника даёт столько процентов xG. */
const ATTACK_EDGE_PCT = 3;
/** Центр поля влияет слабее: он решает, кто чаще владеет мячом. */
const MIDFIELD_EDGE_PCT = 1;
/** Ограничитель: без него разрыв топ-клуба и новичка даёт неправдоподобный счёт. */
const MAX_EDGE_PCT = 60;
const MIN_XG_100 = 20;
/**
 * Оборона по составу в среднем на пару пунктов выше атаки: в её вес входит вратарь,
 * а в атаку — полузащита. Без поправки средний матч терял бы примерно 0.2 гола.
 */
const LINE_GAP = 2;

export interface ExpectedGoals {
  /** xG × 100 хозяев. */
  readonly home100: number;
  /** xG × 100 гостей. */
  readonly away100: number;
}

function sideXg(base100: number, side: TeamStrength, opponent: TeamStrength): number {
  const edge = clampInt(
    (side.attack + LINE_GAP - opponent.defence) * ATTACK_EDGE_PCT +
      (side.midfield - opponent.midfield) * MIDFIELD_EDGE_PCT,
    -MAX_EDGE_PCT,
    MAX_EDGE_PCT,
  );
  return clampInt(Math.trunc((base100 * (100 + edge)) / 100), MIN_XG_100, MAX_LAMBDA_100);
}

/** Ожидаемые голы обеих сторон. */
export function expectedGoals(home: TeamStrength, away: TeamStrength): ExpectedGoals {
  return {
    home100: sideXg(BASE_XG_HOME_100, home, away),
    away100: sideXg(BASE_XG_AWAY_100, away, home),
  };
}

/** Счёт по силе линий: два независимых розыгрыша Пуассона. */
export function simulateMatchFromStrength(
  home: TeamStrength,
  away: TeamStrength,
  rng: Rng,
): MatchResult {
  const xg = expectedGoals(home, away);
  return {
    homeGoals: samplePoisson(rng, xg.home100),
    awayGoals: samplePoisson(rng, xg.away100),
  };
}

/** Счёт матча двух клубов. */
export function simulateMatch(home: Club, away: Club, rng: Rng): MatchResult {
  return simulateMatchFromStrength(teamStrength(home), teamStrength(away), rng);
}

/**
 * Проставляет результаты всем матчам календаря в порядке следования.
 * Сила состава считается один раз на клуб: состав в пределах вызова не меняется.
 */
export function simulateFixtures(
  clubs: readonly Club[],
  fixtures: readonly Fixture[],
  rng: Rng,
): Fixture[] {
  const strengths = new Map<ClubId, TeamStrength>(
    clubs.map((club) => [club.id, teamStrength(club)]),
  );
  return fixtures.map((fixture) => {
    const home = strengths.get(fixture.homeId);
    const away = strengths.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне лиги`);
    }
    return { ...fixture, result: simulateMatchFromStrength(home, away, rng) };
  });
}
