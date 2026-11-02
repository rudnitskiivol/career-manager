/**
 * Календарь сезона всех турниров каждой страны так, чтобы клуб не играл
 * дважды в один день и в соседние дни: туры лиги — по субботам, кубок
 * страны — по средам, кубок лиги — по вторникам, лишние туры больших
 * дивизионов — по вторникам вдали от кубков, плей-офф — в две последние
 * субботы. У каждой страны свои кубки и свои даты их раундов.
 */
import type { ClubId, Country, Fixture, World } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { generateSchedule } from '../league/schedule.ts';
import { lastSaturdays } from '../league/dates.ts';
import { countryClubIds } from '../world/world.ts';
import { domesticAvoid } from '../europe/calendar.ts';
import type { CupState } from './cup.ts';
import { cupRoundDates, cupRounds, drawCup } from './cup.ts';

/** Сколько последних суббот сезона занимает плей-офф: полуфиналы и финал. */
export const PLAYOFF_SATURDAYS = 2;

/** Клубы двух верхних дивизионов страны; у страны из одного дивизиона кубка лиги нет. */
export function leagueCupEntrants(country: Country): ClubId[] {
  return country.divisions.length < 2
    ? []
    : country.divisions.slice(0, 2).flatMap((division) => division.clubIds);
}

/**
 * Дни кубков страны и еврокубков и соседние с ними: туры её дивизионов на
 * них не ставятся.
 */
export function cupBlockedDays(world: World, country: Country, seasonNo: number): Set<number> {
  const avoid = domesticAvoid(world, seasonNo);
  const entrants = leagueCupEntrants(country).length;
  const days = [
    ...cupRoundDates(cupRounds(countryClubIds(world, country).length), seasonNo, 'cup', avoid),
    ...(entrants < 2 ? [] : cupRoundDates(cupRounds(entrants), seasonNo, 'league-cup', avoid)),
  ];
  return new Set([...days.flatMap((day) => [day - 1, day, day + 1]), ...avoid]);
}

/** Даты плей-офф сезона: полуфиналы и финал. */
export function playoffDates(seasonNo: number): { readonly semi: number; readonly final: number } {
  const [semi, final] = lastSaturdays(seasonNo, PLAYOFF_SATURDAYS) as [number, number];
  return { semi, final };
}

export interface SeasonFixtures {
  readonly fixtures: Fixture[];
  /** Кубки по странам: кубок страны, затем кубок лиги, если в стране два дивизиона. */
  readonly cups: CupState[];
}

/**
 * Календари дивизионов по порядку стран и пирамид, затем жребии кубков по
 * странам. Порядок расхода PRNG фиксирован, а мир из одной страны расходует
 * его как раньше.
 */
export function scheduleSeason(world: World, rng: Rng, seasonNo: number): SeasonFixtures {
  const fixtures = world.countries.flatMap((country) => {
    const blocked = cupBlockedDays(world, country, seasonNo);
    return country.divisions.flatMap((division) =>
      generateSchedule(division.clubIds, rng, seasonNo, division.id, {
        blocked,
        reserveSaturdays: division.playoff ? PLAYOFF_SATURDAYS : 0,
      }),
    );
  });
  const avoid = domesticAvoid(world, seasonNo);
  const cups = world.countries.flatMap((country) => {
    const cup = drawCup(countryClubIds(world, country), rng, seasonNo, 'cup', country.id, avoid);
    const entrants = leagueCupEntrants(country);
    return entrants.length < 2
      ? [cup]
      : [cup, drawCup(entrants, rng, seasonNo, 'league-cup', country.id, avoid)];
  });
  return { fixtures, cups };
}
