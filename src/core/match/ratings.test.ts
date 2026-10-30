import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateSchedule } from '../league/schedule.ts';
import { generateLeague } from '../model/generate.ts';
import { createRng } from '../random/rng.ts';
import type { Position } from '../model/types.ts';
import type { MatchReport } from './minutes.ts';
import { simulateFixtureReports } from './minutes.ts';
import type { PlayerRating } from './ratings.ts';
import { matchRatings, playerOfMatch, positionsOf, RATING_BASE, RATING_MAX, RATING_MIN } from './ratings.ts';

const dataset = parseLeagueDataset(datasetJson);

/** Оценки всех матчей сезона лиги по seed. */
function seasonRatings(seed: number): { report: MatchReport; homeId: string; ratings: PlayerRating[] }[] {
  const league = generateLeague(dataset, seed);
  const rng = createRng(seed);
  const schedule = generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
    1,
  );
  const positions = positionsOf(league.clubs.map((club) => club.squad));
  return simulateFixtureReports(league.clubs, schedule, rng).map(({ fixture, report }) => ({
    report,
    homeId: fixture.homeId,
    ratings: matchRatings(report, fixture.homeId, (id) => positions.get(id)),
  }));
}

const season = seasonRatings(2026);
const all = season.flatMap((one) => one.ratings);
const mean = (list: readonly PlayerRating[]) =>
  list.reduce((sum, one) => sum + one.rating, 0) / Math.max(list.length, 1);

function report(overrides: Partial<MatchReport>): MatchReport {
  return {
    result: { homeGoals: 0, awayGoals: 0 },
    events: [],
    players: [],
    homeShots: 0,
    awayShots: 0,
    homePossession: 50,
    ...overrides,
  };
}

const row = (playerId: string, clubId: string, extra: Partial<MatchReport['players'][number]> = {}) => ({
  playerId,
  clubId,
  minutes: 90,
  shots: 0,
  goals: 0,
  assists: 0,
  ...extra,
});

describe('оценки за матч', () => {
  it('детерминированы по seed', () => {
    expect(seasonRatings(7)).toEqual(seasonRatings(7));
  });

  it('у каждого сыгравшего оценка в пределах шкалы', () => {
    for (const one of season) {
      expect(one.ratings).toHaveLength(one.report.players.length);
    }
    for (const one of all) {
      expect(Number.isInteger(one.rating)).toBe(true);
      expect(one.rating).toBeGreaterThanOrEqual(RATING_MIN);
      expect(one.rating).toBeLessThanOrEqual(RATING_MAX);
    }
  });

  it('калибровка: средняя оценка лиги 6,2–7,0, разброс не вырожден', () => {
    for (const seed of [1, 2, 3]) {
      const ratings = seasonRatings(seed).flatMap((one) => one.ratings);
      const average = mean(ratings);
      expect(average, `seed ${seed}`).toBeGreaterThanOrEqual(62);
      expect(average, `seed ${seed}`).toBeLessThanOrEqual(70);
      const high = ratings.filter((one) => one.rating >= 80).length / ratings.length;
      const low = ratings.filter((one) => one.rating < 55).length / ratings.length;
      expect(high, `seed ${seed}: доля 8,0+`).toBeGreaterThan(0.02);
      expect(high, `seed ${seed}: доля 8,0+`).toBeLessThan(0.2);
      expect(low, `seed ${seed}: доля ниже 5,5`).toBeGreaterThan(0.02);
      expect(low, `seed ${seed}: доля ниже 5,5`).toBeLessThan(0.3);
    }
  });

  it('победители оцениваются выше проигравших, авторы голов — выше остальных', () => {
    const winners: PlayerRating[] = [];
    const losers: PlayerRating[] = [];
    for (const one of season) {
      const { homeGoals, awayGoals } = one.report.result;
      if (homeGoals === awayGoals) continue;
      const winnerId = homeGoals > awayGoals ? one.homeId : null;
      for (const rating of one.ratings) {
        const won = winnerId === null ? rating.clubId !== one.homeId : rating.clubId === winnerId;
        (won ? winners : losers).push(rating);
      }
    }
    expect(mean(winners)).toBeGreaterThan(mean(losers) + 5);
    expect(mean(all.filter((one) => one.goals > 0))).toBeGreaterThan(
      mean(all.filter((one) => one.goals === 0)) + 8,
    );
  });

  it('«сухой» матч поднимает вратаря, разгром — опускает', () => {
    const positions = (id: string): Position => (id.startsWith('gk') ? 'GK' : 'ST');
    const clean = matchRatings(
      report({ result: { homeGoals: 1, awayGoals: 0 }, players: [row('gk-h', 'h'), row('gk-a', 'a')] }),
      'h',
      positions,
    );
    expect(clean[0]?.rating).toBe(RATING_BASE + 5 + 10);
    expect(clean[1]?.rating).toBe(RATING_BASE - 5);
    const rout = matchRatings(
      report({ result: { homeGoals: 0, awayGoals: 5 }, players: [row('gk-h', 'h')] }),
      'h',
      positions,
    );
    expect(rout[0]?.rating).toBe(RATING_BASE - 5 - 3 * 4);
  });

  it('удаление стоит дороже гола, короткий выход тянет к базе', () => {
    const ratings = matchRatings(
      report({
        result: { homeGoals: 1, awayGoals: 1 },
        players: [row('p1', 'h', { goals: 1 }), row('p2', 'h', { minutes: 15, goals: 1 })],
        events: [{ minute: 80, kind: 'red-card', clubId: 'h', playerId: 'p1', homeGoals: 1, awayGoals: 1 }],
      }),
      'h',
      () => 'ST',
    );
    expect(ratings[0]?.rating).toBe(RATING_BASE + 10 - 20);
    expect(ratings[1]?.rating).toBe(RATING_BASE + 5);
  });
});

describe('игрок матча', () => {
  it('есть у каждого матча и это лучшая оценка', () => {
    for (const one of season) {
      const best = playerOfMatch(one.ratings);
      expect(best).toBeDefined();
      expect(best?.rating).toBe(Math.max(...one.ratings.map((rating) => rating.rating)));
    }
  });

  it('при равной оценке решают голы, потом передачи', () => {
    const ratings: PlayerRating[] = [
      { playerId: 'a', clubId: 'h', minutes: 90, goals: 0, assists: 2, rating: 75 },
      { playerId: 'b', clubId: 'h', minutes: 90, goals: 1, assists: 0, rating: 75 },
      { playerId: 'c', clubId: 'h', minutes: 90, goals: 1, assists: 1, rating: 75 },
    ];
    expect(playerOfMatch(ratings)?.playerId).toBe('c');
    expect(playerOfMatch([])).toBeUndefined();
  });

  it('чаще всего — из победившей команды', () => {
    let fromWinner = 0;
    let decided = 0;
    for (const one of season) {
      const { homeGoals, awayGoals } = one.report.result;
      if (homeGoals === awayGoals) continue;
      decided += 1;
      const winnerHome = homeGoals > awayGoals;
      const best = playerOfMatch(one.ratings);
      if ((best?.clubId === one.homeId) === winnerHome) fromWinner += 1;
    }
    expect(fromWinner / decided).toBeGreaterThan(0.8);
  });
});
