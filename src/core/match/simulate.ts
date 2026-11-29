/**
 * Ожидаемые голы матча: сила линий → xG. Величина хранится в фиксированной точке
 * (xG × 100) и служит калибровочной базой для поминутной симуляции (minutes.ts).
 */
import { MAX_LAMBDA_100 } from '../random/poisson.ts';
import { clampInt } from '../model/rating.ts';
import type { TeamStrength } from './strength.ts';

/** База ожидаемых голов при равных командах (xG × 100); разница — преимущество поля. */
export const BASE_XG_HOME_100 = 151;
export const BASE_XG_AWAY_100 = 113;

/**
 * Пункт превосходства в классе (атака над обороной соперника против его атаки
 * над своей обороной, пополам) даёт столько процентов xG одной стороне и
 * отнимает у другой. Разница нулевая по сумме: сколько голов в матче, она не меняет.
 */
const QUALITY_EDGE_PCT = 5;
/**
 * Открытость матча — средний перевес атак обеих команд над обороной соперника —
 * поднимает или опускает xG обеих сторон. Вес меньше, чем у класса: мир может
 * со временем сдвинуться к обороне (итерация 38), и результативность не должна
 * уплывать вместе с ним.
 */
const OPENNESS_EDGE_PCT = 2;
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
  const own = side.attack - opponent.defence;
  const their = opponent.attack - side.defence;
  // Удвоенные величины: класс и открытость — полусуммы, считаются в целых.
  const quality2 = own - their;
  const openness2 = own + their + 2 * LINE_GAP;
  const edge = clampInt(
    Math.trunc((quality2 * QUALITY_EDGE_PCT + openness2 * OPENNESS_EDGE_PCT) / 2) +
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
