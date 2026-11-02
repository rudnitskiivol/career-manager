/**
 * Этап лиги еврокубка: 4 корзины по силе, у клуба 8 разных соперников — по
 * два из каждой корзины, один дома и один в гостях, — и одна общая таблица.
 *
 * Жеребьёвка идёт парами корзин. Внутри своей корзины клубы встают в кольцо в
 * случайном порядке: каждый принимает следующего и едет к предыдущему. Между
 * двумя корзинами — два непересекающихся паросочетания: в первом хозяева из
 * верхней корзины, во втором — из нижней. Клубы одной страны не встречаются;
 * если корзины не дают так их развести, для этой пары корзин допускается
 * наименьшее возможное число пар соотечественников. Затем матчи раскладываются по 8 турам так, чтобы клуб играл в туре
 * ровно один раз; если раскладка не находится, жеребьёвка повторяется.
 */
import type { ClubId, CompetitionId, Fixture } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import type { TableEntrant, TableRow } from '../league/table.ts';
import { computeTable } from '../league/table.ts';

export const LEAGUE_PHASE_POTS = 4;
export const LEAGUE_PHASE_MATCHDAYS = 8;
/** Меньше клубов — этап лиги не проводится, турнир идёт только на выбывание. */
export const LEAGUE_PHASE_MIN = 16;
export const LEAGUE_PHASE_MAX = 36;

/** Клуб этапа лиги: страна нужна для запрета пар соотечественников. */
export interface EuroEntrant {
  readonly clubId: ClubId;
  readonly countryId: string;
}

/** Сколько раз жеребьёвка повторяется, если матчи не раскладываются по турам. */
const DRAW_ATTEMPTS = 20;
/** Предел шагов перебора: на нём поиск сдаётся и пробует иначе. */
const SEARCH_STEPS = 20_000;
const SCHEDULE_STEPS = 200_000;

/** Корзины по порядку участников: первым идёт сильнейший. */
export function leaguePhasePots(entrants: readonly EuroEntrant[]): EuroEntrant[][] {
  const size = entrants.length;
  if (size < LEAGUE_PHASE_MIN || size > LEAGUE_PHASE_MAX || size % LEAGUE_PHASE_POTS !== 0) {
    throw new Error(
      `Этап лиги: нужно от ${LEAGUE_PHASE_MIN} до ${LEAGUE_PHASE_MAX} клубов, кратно ${LEAGUE_PHASE_POTS}, а их ${size}`,
    );
  }
  const pot = size / LEAGUE_PHASE_POTS;
  return Array.from({ length: LEAGUE_PHASE_POTS }, (_, index) => entrants.slice(index * pot, (index + 1) * pot));
}

interface Pairing {
  readonly homeId: ClubId;
  readonly awayId: ClubId;
}

const key = (a: ClubId, b: ClubId): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const clash = (a: EuroEntrant, b: EuroEntrant): number => (a.countryId === b.countryId ? 1 : 0);

/**
 * Первое решение с наименьшим числом пар соотечественников: поиск с
 * допуском 0, затем 1, 2… Поиск получает допуск и возвращает undefined, если
 * в него не уложился.
 */
function leastClashes<T>(limit: number, search: (allowance: number) => T | undefined): T | undefined {
  for (let allowance = 0; allowance <= limit; allowance += 1) {
    const found = search(allowance);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** Кольцо корзины, где соседей-соотечественников не больше `allowance`. */
function ring(pot: readonly EuroEntrant[], rng: Rng, allowance: number): EuroEntrant[] | undefined {
  const order = shuffle(rng, pot);
  const used = new Array<boolean>(order.length).fill(false);
  const path: EuroEntrant[] = [];
  let steps = 0;
  const extend = (clashes: number): boolean => {
    steps += 1;
    if (steps > SEARCH_STEPS) {
      return false;
    }
    if (path.length === order.length) {
      return clashes + clash(path[path.length - 1] as EuroEntrant, path[0] as EuroEntrant) <= allowance;
    }
    const last = path[path.length - 1];
    for (let index = 0; index < order.length; index += 1) {
      const next = order[index] as EuroEntrant;
      const added = last === undefined ? 0 : clash(last, next);
      if (used[index] || clashes + added > allowance) {
        continue;
      }
      used[index] = true;
      path.push(next);
      if (extend(clashes + added)) {
        return true;
      }
      path.pop();
      used[index] = false;
    }
    return false;
  };
  return extend(0) ? path : undefined;
}

/**
 * Паросочетание клубов `from` с клубами `to`: каждый получает ровно одного
 * соперника, уже занятые пары (`taken`) не повторяются.
 */
function matching(
  from: readonly EuroEntrant[],
  to: readonly EuroEntrant[],
  taken: ReadonlySet<string>,
  rng: Rng,
  allowance: number,
): EuroEntrant[] | undefined {
  const order = shuffle(rng, to);
  const used = new Array<boolean>(order.length).fill(false);
  const chosen: EuroEntrant[] = [];
  let steps = 0;
  const extend = (clashes: number): boolean => {
    steps += 1;
    if (steps > SEARCH_STEPS) {
      return false;
    }
    const club = from[chosen.length];
    if (club === undefined) {
      return true;
    }
    for (let index = 0; index < order.length; index += 1) {
      const rival = order[index] as EuroEntrant;
      const added = clash(club, rival);
      if (used[index] || taken.has(key(club.clubId, rival.clubId)) || clashes + added > allowance) {
        continue;
      }
      used[index] = true;
      chosen.push(rival);
      if (extend(clashes + added)) {
        return true;
      }
      chosen.pop();
      used[index] = false;
    }
    return false;
  };
  return extend(0) ? chosen : undefined;
}

/** Пары этапа лиги без туров: по две на каждую пару корзин у каждого клуба. */
function drawPairings(pots: readonly EuroEntrant[][], rng: Rng): Pairing[] {
  const pairings: Pairing[] = [];
  for (let upper = 0; upper < pots.length; upper += 1) {
    const own = pots[upper] as EuroEntrant[];
    const circle = leastClashes(own.length, (allowance) => ring(own, rng, allowance));
    if (circle === undefined) {
      throw new Error('Этап лиги: корзина не встаёт в кольцо');
    }
    circle.forEach((club, index) => {
      const next = circle[(index + 1) % circle.length] as EuroEntrant;
      pairings.push({ homeId: club.clubId, awayId: next.clubId });
    });
    for (let lower = upper + 1; lower < pots.length; lower += 1) {
      const other = pots[lower] as EuroEntrant[];
      const first = leastClashes(own.length, (allowance) => matching(own, other, new Set(), rng, allowance));
      const taken = new Set(own.map((club, index) => key(club.clubId, (first?.[index] as EuroEntrant).clubId)));
      const second =
        first === undefined
          ? undefined
          : leastClashes(own.length, (allowance) => matching(own, other, taken, rng, allowance));
      const found = first === undefined || second === undefined ? undefined : { first, second };
      if (found === undefined) {
        throw new Error('Этап лиги: корзины не разводятся по соперникам');
      }
      own.forEach((club, index) => {
        pairings.push({ homeId: club.clubId, awayId: (found.first[index] as EuroEntrant).clubId });
        pairings.push({ homeId: (found.second[index] as EuroEntrant).clubId, awayId: club.clubId });
      });
    }
  }
  return pairings;
}

function bitCount(value: number): number {
  let count = 0;
  for (let rest = value; rest !== 0; rest &= rest - 1) {
    count += 1;
  }
  return count;
}

/**
 * Тур каждой пары: клуб играет в туре ровно один раз. Перебор с отсечением —
 * следующей берётся пара с наименьшим числом свободных туров.
 */
function matchdays(pairings: readonly Pairing[], rng: Rng): number[] | undefined {
  const index = new Map<ClubId, number>();
  for (const pairing of pairings) {
    for (const id of [pairing.homeId, pairing.awayId]) {
      if (!index.has(id)) {
        index.set(id, index.size);
      }
    }
  }
  const edges = pairings.map((pairing) => [index.get(pairing.homeId) as number, index.get(pairing.awayId) as number] as const);
  const busy = new Array<number>(index.size).fill(0);
  const day = new Array<number>(edges.length).fill(-1);
  const all = (1 << LEAGUE_PHASE_MATCHDAYS) - 1;
  const order = shuffle(
    rng,
    Array.from({ length: LEAGUE_PHASE_MATCHDAYS }, (_, value) => value),
  );
  let steps = 0;
  const place = (left: number): boolean => {
    if (left === 0) {
      return true;
    }
    steps += 1;
    if (steps > SCHEDULE_STEPS) {
      return false;
    }
    let best = -1;
    let bestFree = 0;
    let bestCount = LEAGUE_PHASE_MATCHDAYS + 1;
    for (let edge = 0; edge < edges.length; edge += 1) {
      if (day[edge] !== -1) {
        continue;
      }
      const [home, away] = edges[edge] as readonly [number, number];
      const free = all & ~((busy[home] as number) | (busy[away] as number));
      const count = bitCount(free);
      if (count < bestCount) {
        best = edge;
        bestFree = free;
        bestCount = count;
        if (count <= 1) {
          break;
        }
      }
    }
    if (bestCount === 0) {
      return false;
    }
    const [home, away] = edges[best] as readonly [number, number];
    for (const value of order) {
      const bit = 1 << value;
      if ((bestFree & bit) === 0) {
        continue;
      }
      day[best] = value;
      busy[home] = (busy[home] as number) | bit;
      busy[away] = (busy[away] as number) | bit;
      if (place(left - 1)) {
        return true;
      }
      busy[home] = (busy[home] as number) & ~bit;
      busy[away] = (busy[away] as number) & ~bit;
      day[best] = -1;
    }
    return false;
  };
  return place(edges.length) ? day : undefined;
}

/**
 * Жеребьёвка и календарь этапа лиги. `dates` — дни восьми туров по порядку;
 * матчи возвращаются по турам.
 */
export function drawLeaguePhase(
  entrants: readonly EuroEntrant[],
  rng: Rng,
  competitionId: CompetitionId,
  dates: readonly number[],
): Fixture[] {
  if (dates.length !== LEAGUE_PHASE_MATCHDAYS) {
    throw new Error(`Этапу лиги нужно ${LEAGUE_PHASE_MATCHDAYS} дат туров, а их ${dates.length}`);
  }
  const pots = leaguePhasePots(entrants);
  for (let attempt = 0; attempt < DRAW_ATTEMPTS; attempt += 1) {
    const pairings = drawPairings(pots, rng);
    const days = matchdays(pairings, rng);
    if (days === undefined) {
      continue;
    }
    return pairings
      .map((pairing, index) => {
        const round = (days[index] as number) + 1;
        return {
          id: `${competitionId}-${round}-${pairing.homeId}-${pairing.awayId}`,
          competitionId,
          round,
          date: dates[round - 1] as number,
          homeId: pairing.homeId,
          awayId: pairing.awayId,
        };
      })
      .sort((a, b) => a.round - b.round);
  }
  throw new Error('Этап лиги: матчи не раскладываются по турам');
}

/** Общая таблица этапа лиги: те же тай-брейки, что и в чемпионате. */
export function leaguePhaseTable(clubs: readonly TableEntrant[], fixtures: readonly Fixture[]): TableRow[] {
  return computeTable(clubs, fixtures);
}
