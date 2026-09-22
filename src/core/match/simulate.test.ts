import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { generateSchedule } from '../league/schedule.ts';
import { computeTable } from '../league/table.ts';
import type { Club, Fixture, League } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import {
  BASE_XG_AWAY_100,
  BASE_XG_HOME_100,
  expectedGoals,
  simulateFixtures,
  simulateMatch,
} from './simulate.ts';
import { teamStrength } from './strength.ts';

const dataset = parseLeagueDataset(datasetJson);

interface Season {
  readonly league: League;
  readonly fixtures: readonly Fixture[];
}

function playSeason(seed: number): Season {
  const league = generateLeague(dataset, seed);
  const rng = createRng(seed);
  const schedule = generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
  );
  return { league, fixtures: simulateFixtures(league.clubs, schedule, rng) };
}

const SEEDS = [1, 7, 42, 1234, 20_260_101];
const seasons = SEEDS.map(playSeason);
const allFixtures = seasons.flatMap((season) => season.fixtures);
const goals = (fixture: Fixture): number =>
  (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0);

describe('expectedGoals', () => {
  it('при равных командах даёт преимущество хозяевам и держится базы', () => {
    const equal = { attack: 70, midfield: 70, defence: 70 };
    const xg = expectedGoals(equal, equal);
    expect(xg.home100).toBeGreaterThan(xg.away100);
    expect(Math.abs(xg.home100 - BASE_XG_HOME_100)).toBeLessThan(BASE_XG_HOME_100 / 10);
    expect(Math.abs(xg.away100 - BASE_XG_AWAY_100)).toBeLessThan(BASE_XG_AWAY_100 / 10);
  });

  it('сильная атака повышает xG, сильная оборона соперника понижает', () => {
    const base = { attack: 70, midfield: 70, defence: 70 };
    const strongAttack = { ...base, attack: 80 };
    const strongDefence = { ...base, defence: 80 };
    expect(expectedGoals(strongAttack, base).home100).toBeGreaterThan(BASE_XG_HOME_100);
    expect(expectedGoals(base, strongDefence).home100).toBeLessThan(BASE_XG_HOME_100);
    expect(expectedGoals(base, strongAttack).away100).toBeGreaterThan(BASE_XG_AWAY_100);
  });

  it('разрыв в классе ограничен: xG остаётся правдоподобным', () => {
    const top = { attack: 99, midfield: 99, defence: 99 };
    const weak = { attack: 1, midfield: 1, defence: 1 };
    const xg = expectedGoals(top, weak);
    expect(xg.home100).toBeLessThanOrEqual(Math.trunc((BASE_XG_HOME_100 * 160) / 100));
    expect(xg.away100).toBeGreaterThanOrEqual(Math.trunc((BASE_XG_AWAY_100 * 40) / 100));
  });
});

describe('simulateMatch', () => {
  it('детерминирован по seed', () => {
    const league = generateLeague(dataset, 5);
    const [home, away] = league.clubs as readonly Club[];
    const play = (): unknown => simulateMatch(home as Club, away as Club, createRng(99));
    expect(play()).toEqual(play());
  });

  it('счёт неотрицательный и целый', () => {
    for (const fixture of allFixtures) {
      expect(Number.isInteger(fixture.result?.homeGoals)).toBe(true);
      expect(fixture.result?.homeGoals).toBeGreaterThanOrEqual(0);
      expect(fixture.result?.awayGoals).toBeGreaterThanOrEqual(0);
    }
  });

  it('отвергает матч с клубом вне лиги', () => {
    const league = generateLeague(dataset, 3);
    const alien: Fixture = { id: 'x', round: 1, homeId: 'нет', awayId: league.clubs[0]?.id ?? '' };
    expect(() => simulateFixtures(league.clubs, [alien], createRng(1))).toThrow(/вне лиги/);
  });
});

describe('калибровка сезона', () => {
  it('голов за матч 2.4..3.1', () => {
    const total = allFixtures.reduce((sum, fixture) => sum + goals(fixture), 0);
    const perMatch = total / allFixtures.length;
    expect(perMatch).toBeGreaterThan(2.4);
    expect(perMatch).toBeLessThan(3.1);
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

  it('очки чемпиона 72..100, последнего места 16..40', () => {
    for (const season of seasons) {
      const table = computeTable(season.league.clubs, season.fixtures);
      const champion = table[0];
      const last = table[table.length - 1];
      expect(champion?.points).toBeGreaterThan(71);
      expect(champion?.points).toBeLessThan(101);
      expect(last?.points).toBeGreaterThan(15);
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
});
