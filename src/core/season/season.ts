/**
 * Состояние сезона: календарь, номер следующего тура и состояние PRNG.
 * Функции чистые: каждый шаг возвращает новое состояние, вход не меняется.
 * Состояние PRNG хранится числом, поэтому сезон продолжается после загрузки сейва.
 */
import type { ClubId, Fixture, League } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { fixturesOfRound, generateSchedule, roundCount } from '../league/schedule.ts';
import type { TableRow } from '../league/table.ts';
import { computeTable } from '../league/table.ts';
import { simulateFixtures } from '../match/simulate.ts';

export interface SeasonState {
  readonly league: League;
  readonly fixtures: readonly Fixture[];
  /** Номер тура, который будет сыгран следующим; больше числа туров — сезон окончен. */
  readonly nextRound: number;
  readonly rngState: number;
}

/** Календарь от seed; результатов ещё нет. */
export function createSeason(league: League, seed: number): SeasonState {
  const rng = createRng(seed);
  const fixtures = generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
  );
  return { league, fixtures, nextRound: 1, rngState: rng.getState() };
}

/** Число туров в сезоне. */
export function seasonRoundCount(state: SeasonState): number {
  return roundCount(state.league.clubs.length);
}

export function isSeasonFinished(state: SeasonState): boolean {
  return state.nextRound > seasonRoundCount(state);
}

/** Играет следующий тур; законченный сезон возвращается без изменений. */
export function playRound(state: SeasonState): SeasonState {
  if (isSeasonFinished(state)) {
    return state;
  }
  const rng = createRng(state.rngState);
  const played = new Map(
    simulateFixtures(
      state.league.clubs,
      fixturesOfRound(state.fixtures, state.nextRound),
      rng,
    ).map((fixture) => [fixture.id, fixture]),
  );
  return {
    league: state.league,
    fixtures: state.fixtures.map((fixture) => played.get(fixture.id) ?? fixture),
    nextRound: state.nextRound + 1,
    rngState: rng.getState(),
  };
}

/** Играет все оставшиеся туры. */
export function playSeason(state: SeasonState): SeasonState {
  let current = state;
  while (!isSeasonFinished(current)) {
    current = playRound(current);
  }
  return current;
}

/** Таблица по сыгранным матчам. */
export function seasonTable(state: SeasonState): TableRow[] {
  return computeTable(state.league.clubs, state.fixtures);
}

/** Ближайший несыгранный матч клуба. */
export function nextFixtureFor(state: SeasonState, clubId: ClubId): Fixture | undefined {
  return state.fixtures.find(
    (fixture) =>
      fixture.result === undefined && (fixture.homeId === clubId || fixture.awayId === clubId),
  );
}

/** Последний сыгранный матч клуба. */
export function lastFixtureFor(state: SeasonState, clubId: ClubId): Fixture | undefined {
  for (let i = state.fixtures.length - 1; i >= 0; i -= 1) {
    const fixture = state.fixtures[i] as Fixture;
    if (fixture.result !== undefined && (fixture.homeId === clubId || fixture.awayId === clubId)) {
      return fixture;
    }
  }
  return undefined;
}

/** Все матчи клуба в порядке календаря. */
export function fixturesOfClub(state: SeasonState, clubId: ClubId): Fixture[] {
  return state.fixtures.filter(
    (fixture) => fixture.homeId === clubId || fixture.awayId === clubId,
  );
}
