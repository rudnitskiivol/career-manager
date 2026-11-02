/**
 * Пирамида для тестов: 20 / 20 / 24 клуба, по три места вниз и вверх (два
 * напрямую и победитель плей-офф), репутации дивизионов перекрываются.
 * Так же устроена встроенная страна по плану итерации 22.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Division, World } from '../model/types.ts';

export const PYRAMID_SIZES = [20, 20, 24] as const;
const TOP_REPUTATION = [85, 70, 55] as const;

export const PYRAMID_RULES: readonly Pick<Division, 'promote' | 'relegate' | 'playoff'>[] = [
  { promote: 0, relegate: 3, playoff: false },
  { promote: 2, relegate: 3, playoff: true },
  { promote: 2, relegate: 0, playoff: true },
];

/** Свои пулы имён: ядро запускается через node, а JSON-импорт ему нужен с атрибутом. */
const FIRST_NAMES = 'Adam Boris Carl Dan Emil Felix Gus Hugo Ivo Jan Karl Leo Max Nils Olaf Paul Rene Sam Tim Ugo Vic Walt'.split(' ');
const LAST_NAMES = 'Ahl Berg Cole Dahl Eck Falk Gray Holm Ito Juhl Kern Lind Mohr Nord Ost Pahl Rask Sund Thal Ulm Vogt Wahl'.split(' ');

export const pyramidDataset: LeagueDataset = parseLeagueDataset({
  id: 'pyramid',
  name: 'Пирамида',
  firstNames: FIRST_NAMES,
  lastNames: LAST_NAMES,
  clubs: PYRAMID_SIZES.flatMap((size, tier) =>
    Array.from({ length: size }, (_, index) => ({
      name: `Club ${tier + 1}-${index + 1}`,
      shortName: `T${tier + 1}C${index + 1}`,
      reputation: (TOP_REPUTATION[tier] as number) - index,
      stadiumCapacity: 20_000,
    })),
  ),
});

export function pyramidWorld(seed: number, rules = PYRAMID_RULES): World {
  const league = generateLeague(pyramidDataset, seed);
  let offset = 0;
  const divisions: Division[] = PYRAMID_SIZES.map((size, tier) => {
    const clubIds = league.clubs.slice(offset, offset + size).map((club) => club.id);
    offset += size;
    return {
      id: `d${tier + 1}`,
      name: `Дивизион ${tier + 1}`,
      tier: tier + 1,
      clubIds,
      ...(rules[tier] as (typeof PYRAMID_RULES)[number]),
    };
  });
  return { ...league, countries: [{ id: 'land', name: 'Страна', divisions }] };
}

/** Клуб второго дивизиона: ему достижимы и повышение, и плей-офф. */
export function secondTierClub(world: World): string {
  return world.countries[0]!.divisions[1]!.clubIds[0] as string;
}

/** Вторая страна мира из двух стран: два дивизиона по 12 клубов, по два места вверх и вниз. */
export const ABROAD_SIZES = [12, 12] as const;

export const twoCountryDataset: LeagueDataset = parseLeagueDataset({
  id: 'two-countries',
  name: 'Две страны',
  firstNames: FIRST_NAMES,
  lastNames: LAST_NAMES,
  clubs: [
    ...pyramidDataset.clubs,
    ...ABROAD_SIZES.flatMap((size, tier) =>
      Array.from({ length: size }, (_, index) => ({
        name: `Abroad ${tier + 1}-${index + 1}`,
        shortName: `A${tier + 1}C${index + 1}`,
        reputation: 80 - tier * 15 - index,
        stadiumCapacity: 20_000,
      })),
    ),
  ],
});

/** Пирамида `pyramidWorld` и вторая страна из двух дивизионов. */
export function twoCountryWorld(seed: number): World {
  const league = generateLeague(twoCountryDataset, seed);
  const home = pyramidWorld(seed);
  const homeIds = new Set(home.countries[0]!.divisions.flatMap((division) => division.clubIds));
  const abroadIds = league.clubs.filter((club) => !homeIds.has(club.id)).map((club) => club.id);
  const divisions: Division[] = ABROAD_SIZES.map((size, tier) => ({
    id: `a${tier + 1}`,
    name: `Заграница ${tier + 1}`,
    tier: tier + 1,
    clubIds: abroadIds.slice(tier * 12, tier * 12 + size),
    promote: tier === 0 ? 0 : 2,
    relegate: tier === 0 ? 2 : 0,
    playoff: false,
  }));
  return { ...league, countries: [...home.countries, { id: 'abroad', name: 'Заграница', divisions }] };
}
