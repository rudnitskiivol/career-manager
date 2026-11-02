/**
 * Ожидаемые голы матча: сила линий → xG. Величина хранится в фиксированной точке
 * (xG × 100) и служит калибровочной базой для поминутной симуляции (minutes.ts).
 */
import { MAX_LAMBDA_100 } from '../random/poisson.ts';
import { clampInt } from '../model/rating.ts';
import type { TeamStrength } from './strength.ts';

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

/** База на нейтральном поле: преимущество поля делится поровну. */
export const BASE_XG_NEUTRAL_100 = Math.trunc((BASE_XG_HOME_100 + BASE_XG_AWAY_100) / 2);

/** Ожидаемые голы обеих сторон; на нейтральном поле у хозяев нет преимущества. */
export function expectedGoals(home: TeamStrength, away: TeamStrength, neutral = false): ExpectedGoals {
  return {
    home100: sideXg(neutral ? BASE_XG_NEUTRAL_100 : BASE_XG_HOME_100, home, away),
    away100: sideXg(neutral ? BASE_XG_NEUTRAL_100 : BASE_XG_AWAY_100, away, home),
  };
}
