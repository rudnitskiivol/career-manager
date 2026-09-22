import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { fixturesOfRound, generateSchedule } from '../league/schedule.ts';
import { simulateFixtureReports } from '../match/minutes.ts';
import { createRng } from '../random/rng.ts';
import type { Club } from '../model/types.ts';
import {
  createSeason,
  fixturesOfClub,
  isSeasonFinished,
  lastFixtureFor,
  nextFixtureFor,
  playRound,
  playSeason,
  seasonRoundCount,
  seasonTable,
} from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);
const finished = playSeason(fresh);

describe('createSeason', () => {
  it('детерминирован по seed', () => {
    expect(createSeason(league, 5)).toEqual(createSeason(league, 5));
  });

  it('календарь без результатов, следующий тур первый', () => {
    expect(fresh.fixtures).toHaveLength(380);
    expect(fresh.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);
    expect(fresh.nextRound).toBe(1);
    expect(seasonRoundCount(fresh)).toBe(38);
    expect(isSeasonFinished(fresh)).toBe(false);
  });

  it('не меняет переданное состояние', () => {
    const copy = createSeason(league, 2026);
    playRound(copy);
    expect(copy).toEqual(fresh);
  });
});

describe('playRound', () => {
  it('проставляет результаты только текущего тура', () => {
    const after = playRound(fresh);
    expect(fixturesOfRound(after.fixtures, 1).every((f) => f.result !== undefined)).toBe(true);
    expect(fixturesOfRound(after.fixtures, 2).every((f) => f.result === undefined)).toBe(true);
    expect(after.nextRound).toBe(2);
  });

  it('пошаговая симуляция совпадает с разовой по всему календарю', () => {
    const rng = createRng(2026);
    const schedule = generateSchedule(
      league.clubs.map((club) => club.id),
      rng,
    );
    const atOnce = simulateFixtureReports(league.clubs, schedule, rng).map((one) => one.fixture);
    expect(finished.fixtures).toEqual(atOnce);
  });

  it('законченный сезон возвращается без изменений', () => {
    expect(isSeasonFinished(finished)).toBe(true);
    expect(playRound(finished)).toBe(finished);
  });
});

describe('playSeason', () => {
  it('все матчи сыграны, у каждого клуба 38 игр', () => {
    expect(finished.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
    for (const row of seasonTable(finished)) {
      expect(row.played).toBe(38);
    }
  });

  it('детерминирован по seed', () => {
    expect(playSeason(createSeason(league, 9))).toEqual(playSeason(createSeason(league, 9)));
  });

  it('статистика игроков накапливается по турам', () => {
    expect(fresh.playerStats).toHaveLength(0);
    const afterOne = playRound(fresh);
    expect(afterOne.playerStats).toHaveLength(220);
    expect(afterOne.playerStats.every((row) => row.matches === 1)).toBe(true);

    const leagueGoals = finished.fixtures.reduce(
      (sum, fixture) => sum + (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0),
      0,
    );
    const playerGoals = finished.playerStats.reduce((sum, row) => sum + row.goals, 0);
    expect(playerGoals).toBe(leagueGoals);
  });
});

describe('выборки по клубу', () => {
  const club = league.clubs[0] as Club;

  it('ближайший матч есть до старта и исчезает в конце', () => {
    expect(nextFixtureFor(fresh, club.id)?.round).toBe(
      fixturesOfClub(fresh, club.id)[0]?.round,
    );
    expect(nextFixtureFor(finished, club.id)).toBeUndefined();
  });

  it('последний сыгранный матч появляется после первого тура', () => {
    expect(lastFixtureFor(fresh, club.id)).toBeUndefined();
    const played = lastFixtureFor(playRound(fresh), club.id);
    expect(played?.round).toBe(1);
    expect(played?.result).toBeDefined();
  });

  it('у клуба 38 матчей в порядке туров', () => {
    const own = fixturesOfClub(fresh, club.id);
    expect(own.map((fixture) => fixture.round)).toEqual(
      [...own.map((fixture) => fixture.round)].sort((a, b) => a - b),
    );
    expect(own).toHaveLength(38);
  });
});
