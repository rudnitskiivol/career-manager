/**
 * Коэффициенты стран и путёвки в еврокубки.
 *
 * Коэффициент страны — сумма её очков за последние 5 сезонов. Очки сезона —
 * средние очки её клубов в еврокубках: победа 2, ничья 1, каждая стадия
 * сетки и титул — ещё по 1. Всё хранится в тысячных долях, чтобы деление на
 * число клубов оставалось целочисленным.
 *
 * Путёвки по рейтингу стран: каждый еврокубок рассчитан на 36 клубов, их
 * делят поровну, затем верхняя треть стран получает по путёвке у нижней.
 * Страна отдаёт в главный кубок не больше 35% высшего дивизиона, в оба — не
 * больше 60%; свободные путёвки уходят следующим по рейтингу. Число
 * участников подгоняется под формат: от 16 — кратно 4, меньше — как есть.
 */
import type { ClubId, Country, Fixture, World } from '../model/types.ts';
import { countryOf, divisionClubs } from '../world/world.ts';
import type { EuroCup } from './knockout.ts';
import { stageOf } from './knockout.ts';
import type { EuroEntrant } from './leaguePhase.ts';
import { LEAGUE_PHASE_MAX, LEAGUE_PHASE_MIN, LEAGUE_PHASE_POTS } from './leaguePhase.ts';

export const COEFFICIENT_SEASONS = 5;
/** Очки в тысячных: победа, ничья, выход в стадию сетки и титул. */
export const COEFFICIENT_WIN = 2000;
export const COEFFICIENT_DRAW = 1000;
export const COEFFICIENT_STAGE = 1000;

export const MAIN_SHARE_PCT = 35;
export const TOTAL_SHARE_PCT = 60;

export interface CountryCoefficient {
  readonly countryId: string;
  /** Очки последних сезонов в тысячных, старые — первыми; не больше пяти. */
  readonly seasons: readonly number[];
}

export function coefficientTotal(coefficient: CountryCoefficient | undefined): number {
  return (coefficient?.seasons ?? []).reduce((sum, points) => sum + points, 0);
}

function topReputation(world: World, country: Country): number {
  const top = country.divisions[0];
  if (top === undefined || top.clubIds.length === 0) {
    return 0;
  }
  const clubs = divisionClubs(world, top);
  return Math.trunc(clubs.reduce((sum, club) => sum + club.reputation, 0) / clubs.length);
}

/**
 * Страны по коэффициенту; при равенстве (первые сезоны без истории) — по
 * средней репутации высшего дивизиона, затем по id.
 */
export function countryRanking(world: World, coefficients: readonly CountryCoefficient[]): Country[] {
  const total = new Map(coefficients.map((one) => [one.countryId, coefficientTotal(one)]));
  return [...world.countries].sort((a, b) => {
    const points = (total.get(b.id) ?? 0) - (total.get(a.id) ?? 0);
    if (points !== 0) {
      return points;
    }
    const reputation = topReputation(world, b) - topReputation(world, a);
    return reputation !== 0 ? reputation : a.id < b.id ? -1 : 1;
  });
}

/** Ровная раздача `size` путёвок с перекосом к верхней трети рейтинга. */
function spread(size: number, count: number): number[] {
  const quotas = Array.from({ length: count }, (_, index) => Math.trunc(size / count) + (index < size % count ? 1 : 0));
  for (let index = 0; index < Math.trunc(count / 3); index += 1) {
    const bottom = count - 1 - index;
    if ((quotas[bottom] as number) > 1) {
      quotas[index] = (quotas[index] as number) + 1;
      quotas[bottom] = (quotas[bottom] as number) - 1;
    }
  }
  return quotas;
}

/** Путёвки под потолки стран; свободные — следующим по рейтингу, где есть место. */
function capped(target: readonly number[], caps: readonly number[], size: number): number[] {
  const quotas = target.map((quota, index) => Math.min(quota, caps[index] as number));
  let left = size - quotas.reduce((sum, quota) => sum + quota, 0);
  while (left > 0) {
    const index = quotas.findIndex((quota, at) => quota < (caps[at] as number));
    if (index < 0) {
      break;
    }
    quotas[index] = (quotas[index] as number) + 1;
    left -= 1;
  }
  return quotas;
}

/** Число участников под формат: этап лиги — кратно 4; лишние снимаются с конца рейтинга. */
function fitted(quotas: readonly number[]): number[] {
  const result = [...quotas];
  const total = result.reduce((sum, quota) => sum + quota, 0);
  let excess = total >= LEAGUE_PHASE_MIN ? total % LEAGUE_PHASE_POTS : total < 2 ? total : 0;
  for (let index = result.length - 1; excess > 0 && index >= 0; index -= 1) {
    while (excess > 0 && (result[index] as number) > 0) {
      result[index] = (result[index] as number) - 1;
      excess -= 1;
    }
  }
  return result;
}

export interface EuroQuotas {
  /** По странам в порядке рейтинга. */
  readonly main: readonly number[];
  readonly second: readonly number[];
}

/** Путёвки стран рейтинга по размерам их высших дивизионов. */
export function euroQuotas(topSizes: readonly number[]): EuroQuotas {
  const count = topSizes.length;
  const mainCaps = topSizes.map((size) => Math.trunc((size * MAIN_SHARE_PCT) / 100));
  const main = fitted(capped(spread(LEAGUE_PHASE_MAX, count), mainCaps, LEAGUE_PHASE_MAX));
  const secondCaps = topSizes.map((size, index) => Math.trunc((size * TOTAL_SHARE_PCT) / 100) - (main[index] as number));
  const second = fitted(capped(spread(LEAGUE_PHASE_MAX, count), secondCaps, LEAGUE_PHASE_MAX));
  return { main, second };
}

export interface EuroEntrants {
  readonly main: EuroEntrant[];
  readonly second: EuroEntrant[];
}

/**
 * Участники обоих еврокубков. `standings` — клубы высшего дивизиона страны
 * по местам прошлого сезона. Обладатель главного кубка играет в нём снова:
 * если места по таблице у него нет, он занимает последнюю путёвку страны
 * с конца рейтинга, а её клуб уходит во второй кубок.
 */
export function euroEntrants(
  world: World,
  ranking: readonly Country[],
  quotas: EuroQuotas,
  standings: ReadonlyMap<string, readonly ClubId[]>,
  holderId?: ClubId,
): EuroEntrants {
  const pick = (cup: readonly number[], skip: (country: number) => number) =>
    ranking.map((country, index) =>
      (standings.get(country.id) ?? []).slice(skip(index), skip(index) + (cup[index] as number)),
    );
  const main = pick(quotas.main, () => 0);
  const second = pick(quotas.second, (index) => quotas.main[index] as number);
  if (holderId !== undefined && !main.flat().includes(holderId)) {
    const holderCountry = ranking.findIndex((country) => country.id === countryOf(world, holderId).id);
    const wasSecond = (second[holderCountry] ?? []).includes(holderId);
    if (wasSecond) {
      second[holderCountry] = (second[holderCountry] as ClubId[]).filter((id) => id !== holderId);
    }
    for (let index = main.length - 1; index >= 0; index -= 1) {
      const bumped = (main[index] as ClubId[]).pop();
      if (bumped !== undefined) {
        second[index] = [bumped, ...(second[index] as ClubId[])];
        break;
      }
    }
    main[holderCountry] = [holderId, ...(main[holderCountry] as ClubId[])];
    if (!wasSecond) {
      for (let index = second.length - 1; index >= 0; index -= 1) {
        if ((second[index] as ClubId[]).pop() !== undefined) {
          break;
        }
      }
    }
  }
  const reputation = new Map(world.clubs.map((club) => [club.id, club.reputation]));
  const name = new Map(world.clubs.map((club) => [club.id, club.name]));
  // Корзины — по силе: обладатель первым, остальные по репутации.
  const ordered = (lists: readonly ClubId[][]): EuroEntrant[] =>
    lists
      .flat()
      .sort((a, b) => {
        if (a === holderId || b === holderId) {
          return a === holderId ? -1 : 1;
        }
        const diff = (reputation.get(b) ?? 0) - (reputation.get(a) ?? 0);
        return diff !== 0 ? diff : (name.get(a) ?? a) < (name.get(b) ?? b) ? -1 : 1;
      })
      .map((clubId) => ({ clubId, countryId: countryOf(world, clubId).id }));
  return { main: ordered(main), second: ordered(second) };
}

const MATCH_POINTS = (fixture: Fixture, clubId: ClubId): number => {
  const result = fixture.result;
  if (result === undefined) {
    return 0;
  }
  const own = fixture.homeId === clubId ? result.homeGoals : result.awayGoals;
  const other = fixture.homeId === clubId ? result.awayGoals : result.homeGoals;
  return own > other ? COEFFICIENT_WIN : own === other ? COEFFICIENT_DRAW : 0;
};

/** Очки клубов турнира за сезон: матчи, стадии сетки и титул. */
export function clubEuroPoints(cup: EuroCup): Map<ClubId, number> {
  const points = new Map<ClubId, number>(cup.entrants.map((entrant) => [entrant.clubId, 0]));
  const add = (id: ClubId, value: number) => points.set(id, (points.get(id) ?? 0) + value);
  const reached = new Set<string>();
  for (const fixture of cup.fixtures) {
    add(fixture.homeId, MATCH_POINTS(fixture, fixture.homeId));
    add(fixture.awayId, MATCH_POINTS(fixture, fixture.awayId));
    const stage = stageOf(cup, fixture);
    if (stage !== undefined && stage !== 'playoff') {
      for (const id of [fixture.homeId, fixture.awayId]) {
        if (!reached.has(`${stage}|${id}`)) {
          reached.add(`${stage}|${id}`);
          add(id, COEFFICIENT_STAGE);
        }
      }
    }
  }
  if (cup.winnerId !== undefined) {
    add(cup.winnerId, COEFFICIENT_STAGE);
  }
  return points;
}

/**
 * Коэффициенты после сезона: очки страны — сумма очков её клубов в обоих
 * кубках на число её участников. Страна без участников получает 0.
 */
export function nextCoefficients(
  world: World,
  previous: readonly CountryCoefficient[],
  cups: readonly EuroCup[],
): CountryCoefficient[] {
  const sum = new Map<string, number>();
  const clubs = new Map<string, number>();
  for (const cup of cups) {
    const country = new Map(cup.entrants.map((entrant) => [entrant.clubId, entrant.countryId]));
    for (const [clubId, points] of clubEuroPoints(cup)) {
      const id = country.get(clubId) as string;
      sum.set(id, (sum.get(id) ?? 0) + points);
      clubs.set(id, (clubs.get(id) ?? 0) + 1);
    }
  }
  const before = new Map(previous.map((one) => [one.countryId, one.seasons]));
  return world.countries.map((country) => {
    const entered = clubs.get(country.id) ?? 0;
    const points = entered === 0 ? 0 : Math.trunc((sum.get(country.id) ?? 0) / entered);
    return {
      countryId: country.id,
      seasons: [...(before.get(country.id) ?? []), points].slice(-COEFFICIENT_SEASONS),
    };
  });
}
