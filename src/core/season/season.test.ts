import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { fixturesOfRound, generateSchedule } from '../league/schedule.ts';
import { simulateFixtureReports } from '../match/minutes.ts';
import { createRng } from '../random/rng.ts';
import type { Club } from '../model/types.ts';
import { runMarketRound } from '../transfer/ai.ts';
import { EMPTY_TRANSFER_STATE } from '../transfer/types.ts';
import {
  clubOf,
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

  // Со второго тура составы выходят с накопленной усталостью, поэтому сравнивать
  // с разовой симуляцией всего календаря можно только первый тур. Шаг рынка идёт
  // до матчей и тоже тянет из PRNG, поэтому здесь он воспроизводится вручную.
  it('первый тур совпадает с разовой симуляцией', () => {
    const rng = createRng(2026);
    const schedule = generateSchedule(
      league.clubs.map((club) => club.id),
      rng,
    );
    const market = runMarketRound(
      league,
      EMPTY_TRANSFER_STATE,
      1,
      rng,
      fresh.managedClubId,
    );
    const atOnce = simulateFixtureReports(
      market.league.clubs,
      fixturesOfRound(schedule, 1),
      rng,
    ).map((one) => one.fixture);
    expect(fixturesOfRound(playRound(fresh).fixtures, 1)).toEqual(atOnce);
  });

  it('фитнес падает у игравших и держится у не выходивших', () => {
    const after = playRound(fresh);
    const before = clubOf(fresh, (league.clubs[0] as Club).id) as Club;
    const now = clubOf(after, before.id) as Club;
    const involved = new Set([...before.tactics.lineup, ...before.tactics.bench]);
    const lowest = Math.min(...now.squad.map((player) => player.fitness));
    expect(lowest).toBeLessThan(100);
    for (const player of now.squad) {
      if (!involved.has(player.id)) {
        expect(player.fitness, player.id).toBe(100);
      }
    }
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

  // Равновесие восстановления: игрок основы за 38 туров не должен уйти в ноль,
  // иначе к концу сезона все составы играли бы на голом характере.
  it('к концу сезона фитнес не обрушивается', () => {
    for (const club of finished.league.clubs) {
      const fit = club.squad.filter((player) => player.fitness >= 60).length;
      expect(fit, club.id).toBeGreaterThanOrEqual(11);
      for (const player of club.squad) {
        expect(player.fitness, `${club.id}/${player.id}`).toBeGreaterThan(40);
      }
    }
  });

  it('статистика игроков накапливается по турам', () => {
    expect(fresh.playerStats).toHaveLength(0);
    const afterOne = playRound(fresh);
    expect(afterOne.playerStats.length).toBeGreaterThanOrEqual(220);
    expect(afterOne.playerStats.every((row) => row.matches === 1)).toBe(true);
    const minutes = afterOne.playerStats.reduce((sum, row) => sum + row.minutes, 0);
    expect(minutes).toBe(20 * 11 * 90);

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
