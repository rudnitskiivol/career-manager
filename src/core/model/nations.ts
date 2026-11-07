/**
 * Национальности игроков: нация клуба по стране, пулы имён нации и выбор
 * нации нового игрока. Нация берётся из отдельного потока PRNG, поэтому её
 * появление не сдвигает остальную генерацию.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import type { Rng } from '../random/rng.ts';
import { createRng, pick } from '../random/rng.ts';

/** Доля игроков нации своего клуба, проценты: остальные — из других наций. */
export const HOME_NATION_PCT = 60;

/** Соль потока наций: тот же seed, но другая последовательность. */
const NATION_SALT = 0x4e41544e;

/** Поток PRNG для наций игроков, производный от seed. */
export function nationStream(seed: number): Rng {
  return createRng((seed ^ NATION_SALT) >>> 0);
}

/** Нация нового игрока: своя с вероятностью HOME_NATION_PCT, иначе любая другая. */
export function pickNationality(rng: Rng, home: string, nations: readonly string[]): string {
  const others = nations.filter((nation) => nation !== home);
  if (others.length === 0 || rng.nextInt(1, 100) <= HOME_NATION_PCT) {
    return home;
  }
  return pick(rng, others);
}

/** Нация по умолчанию для клубов каждой страны: id страны → id нации. */
function countryNations(dataset: LeagueDataset): Map<string, string> {
  if (dataset.countries === undefined) {
    // Одна страна с id датасета: её нация — первая из списка или сама страна.
    return new Map([[dataset.id, dataset.nations?.[0]?.id ?? dataset.id]]);
  }
  return new Map(dataset.countries.map((country) => [country.id, country.nation ?? country.id]));
}

/** Нация по умолчанию каждого клуба: shortName в нижнем регистре → id нации. */
export function clubHomeNations(dataset: LeagueDataset): Map<string, string> {
  const nations = countryNations(dataset);
  const result = new Map<string, string>();
  if (dataset.countries === undefined) {
    const home = nations.get(dataset.id) as string;
    for (const club of dataset.clubs) {
      result.set(club.shortName.toLowerCase(), home);
    }
    return result;
  }
  for (const country of dataset.countries) {
    const home = nations.get(country.id) as string;
    for (const division of country.divisions) {
      for (const shortName of division.clubShortNames) {
        result.set(shortName.toLowerCase(), home);
      }
    }
  }
  return result;
}

/** Нации, из которых бывают игроки: из списка наций, без него — нации стран. */
export function nationIds(dataset: LeagueDataset): string[] {
  if (dataset.nations !== undefined) {
    return dataset.nations.map((nation) => nation.id);
  }
  return [...new Set(countryNations(dataset).values())];
}

/** Пулы имён нации; у нации без своих пулов — общие пулы датасета. */
export function namePools(
  dataset: LeagueDataset,
  nationId: string,
): { readonly firstNames: readonly string[]; readonly lastNames: readonly string[] } {
  const nation = dataset.nations?.find((one) => one.id === nationId);
  return nation?.firstNames !== undefined && nation.lastNames !== undefined
    ? { firstNames: nation.firstNames, lastNames: nation.lastNames }
    : { firstNames: dataset.firstNames, lastNames: dataset.lastNames };
}
