/**
 * Календарь сезона всех турниров страны так, чтобы клуб не играл дважды в
 * один день и в соседние дни: туры лиги — по субботам, кубок страны — по
 * средам, кубок лиги — по вторникам, лишние туры больших дивизионов — по
 * вторникам вдали от кубков, плей-офф — в две последние субботы.
 */
import type { ClubId, Fixture, World } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { generateSchedule } from '../league/schedule.ts';
import { lastSaturdays } from '../league/dates.ts';
import { allDivisions } from '../world/world.ts';
import type { CupState } from './cup.ts';
import { cupRoundDates, cupRounds, drawCup } from './cup.ts';

/** Сколько последних суббот сезона занимает плей-офф: полуфиналы и финал. */
export const PLAYOFF_SATURDAYS = 2;

/** Клубы двух верхних дивизионов стран, где дивизионов хотя бы два. */
export function leagueCupEntrants(world: World): ClubId[] {
  return world.countries.flatMap((country) =>
    country.divisions.length < 2
      ? []
      : country.divisions.slice(0, 2).flatMap((division) => division.clubIds),
  );
}

/** Дни кубков и соседние с ними: туры лиги на них не ставятся. */
export function cupBlockedDays(world: World, seasonNo: number): Set<number> {
  const entrants = leagueCupEntrants(world).length;
  const days = [
    ...cupRoundDates(cupRounds(world.clubs.length), seasonNo, 'cup'),
    ...(entrants < 2 ? [] : cupRoundDates(cupRounds(entrants), seasonNo, 'league-cup')),
  ];
  return new Set(days.flatMap((day) => [day - 1, day, day + 1]));
}

/** Даты плей-офф сезона: полуфиналы и финал. */
export function playoffDates(seasonNo: number): { readonly semi: number; readonly final: number } {
  const [semi, final] = lastSaturdays(seasonNo, PLAYOFF_SATURDAYS) as [number, number];
  return { semi, final };
}

export interface SeasonFixtures {
  readonly fixtures: Fixture[];
  readonly cup: CupState;
  /** Отсутствует, если ни в одной стране нет двух дивизионов. */
  readonly leagueCup?: CupState;
}

/**
 * Календари дивизионов по порядку пирамиды и жребии кубков. Порядок расхода
 * PRNG фиксирован, а мир из одного дивизиона расходует его как раньше: кубка
 * лиги у него нет, лишних туров и плей-офф тоже.
 */
export function scheduleSeason(world: World, rng: Rng, seasonNo: number): SeasonFixtures {
  const blocked = cupBlockedDays(world, seasonNo);
  const fixtures = allDivisions(world).flatMap((division) =>
    generateSchedule(division.clubIds, rng, seasonNo, division.id, {
      blocked,
      reserveSaturdays: division.playoff ? PLAYOFF_SATURDAYS : 0,
    }),
  );
  const cup = drawCup(
    world.clubs.map((club) => club.id),
    rng,
    seasonNo,
  );
  const entrants = leagueCupEntrants(world);
  return entrants.length < 2
    ? { fixtures, cup }
    : { fixtures, cup, leagueCup: drawCup(entrants, rng, seasonNo, 'league-cup') };
}
