import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { generateSchedule } from '../league/schedule.ts';
import { computeTable } from '../league/table.ts';
import type { Club, Fixture, League, MatchEvent } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { mergePlayerStats, topScorers } from '../season/stats.ts';
import type { MatchReport } from './minutes.ts';
import {
  MAX_SUBS,
  MINUTES_PER_MATCH,
  simulateClubMatch,
  simulateFixtureReports,
} from './minutes.ts';
import { teamStrength } from './strength.ts';

const dataset = parseLeagueDataset(datasetJson);

interface Season {
  readonly league: League;
  readonly fixtures: readonly Fixture[];
  readonly reports: readonly MatchReport[];
}

function playSeason(seed: number): Season {
  const league = generateLeague(dataset, seed);
  const rng = createRng(seed);
  const schedule = generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
  );
  const played = simulateFixtureReports(league.clubs, schedule, rng);
  return {
    league,
    fixtures: played.map((one) => one.fixture),
    reports: played.map((one) => one.report),
  };
}

const SEEDS = [1, 7, 42, 1234, 20_260_101];
const seasons = SEEDS.map(playSeason);
const allFixtures = seasons.flatMap((season) => season.fixtures);
const allReports = seasons.flatMap((season) => season.reports);
const goals = (fixture: Fixture): number =>
  (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0);

describe('simulateMatchMinutes', () => {
  it('детерминирован по seed', () => {
    const league = generateLeague(dataset, 5);
    const [home, away] = league.clubs as readonly Club[];
    const play = (): MatchReport => simulateClubMatch(home as Club, away as Club, createRng(99));
    expect(play()).toEqual(play());
  });

  it('счёт неотрицательный и целый', () => {
    for (const fixture of allFixtures) {
      expect(Number.isInteger(fixture.result?.homeGoals)).toBe(true);
      expect(fixture.result?.homeGoals).toBeGreaterThanOrEqual(0);
      expect(fixture.result?.awayGoals).toBeGreaterThanOrEqual(0);
    }
  });

  it('лента совпадает со счётом и идёт по возрастанию минут', () => {
    for (const fixture of allFixtures) {
      const events = fixture.events as readonly MatchEvent[];
      const scored = events.filter((event) => event.kind === 'goal');
      const home = scored.filter((event) => event.clubId === fixture.homeId).length;
      expect(home).toBe(fixture.result?.homeGoals);
      expect(scored.length - home).toBe(fixture.result?.awayGoals);
      let previous = 0;
      for (const event of events) {
        expect(event.minute).toBeGreaterThanOrEqual(previous);
        expect(event.minute).toBeLessThanOrEqual(MINUTES_PER_MATCH);
        previous = event.minute;
      }
      const last = scored[scored.length - 1];
      if (last !== undefined) {
        expect(last.homeGoals).toBe(fixture.result?.homeGoals);
        expect(last.awayGoals).toBe(fixture.result?.awayGoals);
      }
    }
  });

  it('автор гола и автор передачи — разные игроки одного клуба', () => {
    for (const report of allReports) {
      const byClub = new Map(report.players.map((row) => [row.playerId, row.clubId]));
      for (const event of report.events) {
        expect(byClub.get(event.playerId)).toBe(event.clubId);
        if (event.assistId !== undefined) {
          expect(event.assistId).not.toBe(event.playerId);
          expect(byClub.get(event.assistId)).toBe(event.clubId);
        }
        if (event.replacedId !== undefined) {
          expect(byClub.get(event.replacedId)).toBe(event.clubId);
        }
      }
    }
  });

  it('голы игроков сходятся со счётом, ударов не меньше голов', () => {
    for (const report of allReports) {
      const sum = (key: 'goals' | 'shots'): number =>
        report.players.reduce((total, row) => total + row[key], 0);
      expect(sum('goals')).toBe(report.result.homeGoals + report.result.awayGoals);
      expect(sum('shots')).toBe(report.homeShots + report.awayShots);
      expect(sum('shots')).toBeGreaterThanOrEqual(sum('goals'));
      const subs = report.events.filter((event) => event.kind === 'substitution').length;
      expect(report.players).toHaveLength(22 + subs);
    }
  });

  it('минут на клуб ровно 11 × 90', () => {
    for (const report of allReports) {
      const byClub = new Map<string, number>();
      for (const row of report.players) {
        byClub.set(row.clubId, (byClub.get(row.clubId) ?? 0) + row.minutes);
      }
      for (const minutes of byClub.values()) {
        expect(minutes).toBe(11 * MINUTES_PER_MATCH);
      }
    }
  });

  it('замен не больше лимита на клуб', () => {
    for (const report of allReports) {
      const byClub = new Map<string, number>();
      for (const event of report.events) {
        if (event.kind === 'substitution') {
          byClub.set(event.clubId, (byClub.get(event.clubId) ?? 0) + 1);
        }
      }
      for (const count of byClub.values()) {
        expect(count).toBeLessThanOrEqual(MAX_SUBS);
      }
    }
  });

  it('отвергает матч с клубом вне лиги', () => {
    const league = generateLeague(dataset, 3);
    const alien: Fixture = { id: 'x', round: 1, homeId: 'нет', awayId: league.clubs[0]?.id ?? '' };
    expect(() => simulateFixtureReports(league.clubs, [alien], createRng(1))).toThrow(/вне лиги/);
  });
});

describe('калибровка сезона', () => {
  it('голов за матч 2.4..3.1', () => {
    const total = allFixtures.reduce((sum, fixture) => sum + goals(fixture), 0);
    const perMatch = total / allFixtures.length;
    expect(perMatch).toBeGreaterThan(2.4);
    expect(perMatch).toBeLessThan(3.1);
  });

  it('ударов за матч 18..32', () => {
    const shots = allReports.reduce((sum, report) => sum + report.homeShots + report.awayShots, 0);
    const perMatch = shots / allReports.length;
    expect(perMatch).toBeGreaterThan(18);
    expect(perMatch).toBeLessThan(32);
  });

  it('хозяева побеждают чаще гостей, ничьих около четверти', () => {
    let homeWins = 0;
    let draws = 0;
    for (const fixture of allFixtures) {
      const result = fixture.result;
      if (result === undefined) {
        continue;
      }
      if (result.homeGoals > result.awayGoals) {
        homeWins += 1;
      } else if (result.homeGoals === result.awayGoals) {
        draws += 1;
      }
    }
    const total = allFixtures.length;
    expect(homeWins / total).toBeGreaterThan(0.4);
    expect(homeWins / total).toBeLessThan(0.52);
    expect(draws / total).toBeGreaterThan(0.18);
    expect(draws / total).toBeLessThan(0.3);
  });

  // Нижняя граница у последнего места мягкая: в датасете репутации идут 32..88 без
  // плавного перехода, поэтому слабейший клуб заведомо беспомощен. Сгладим на итерации 7.
  it('очки чемпиона 72..100, последнего места 14..40', () => {
    for (const season of seasons) {
      const table = computeTable(season.league.clubs, season.fixtures);
      const champion = table[0];
      const last = table[table.length - 1];
      expect(champion?.points).toBeGreaterThan(71);
      expect(champion?.points).toBeLessThan(101);
      expect(last?.points).toBeGreaterThan(13);
      expect(last?.points).toBeLessThan(41);
    }
  });

  it('чемпион — из сильнейших по составу', () => {
    for (const season of seasons) {
      const table = computeTable(season.league.clubs, season.fixtures);
      const ranked = [...season.league.clubs]
        .sort((a, b) => teamStrength(b).attack - teamStrength(a).attack)
        .slice(0, 6)
        .map((club) => club.id);
      expect(ranked).toContain(table[0]?.clubId);
    }
  });

  it('лучший бомбардир лиги забивает 16..40', () => {
    for (const season of seasons) {
      const best = topScorers(mergePlayerStats([], season.reports), 1)[0];
      expect(best?.goals).toBeGreaterThan(15);
      expect(best?.goals).toBeLessThan(41);
    }
  });
});
