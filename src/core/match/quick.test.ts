import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { generateSchedule } from '../league/schedule.ts';
import { createRng } from '../random/rng.ts';
import { matchDrain } from '../season/fitness.ts';
import type { Player } from '../model/types.ts';
import type { FixtureReport } from './minutes.ts';
import { MAX_SUBS, MINUTES_PER_MATCH, simulateFixtureReports } from './minutes.ts';
import { simulateQuickFixtures } from './quick.ts';

const dataset = parseLeagueDataset(datasetJson);

type Simulate = typeof simulateFixtureReports;

interface Totals {
  matches: number;
  goals: number;
  homeWins: number;
  draws: number;
  yellows: number;
  reds: number;
  injuries: number;
  subs: number;
  drain: number;
}

/** Сводка по сезонам одних и тех же клубов и календарей. */
function totals(simulate: Simulate, seeds: readonly number[]): Totals {
  const sum: Totals = { matches: 0, goals: 0, homeWins: 0, draws: 0, yellows: 0, reds: 0, injuries: 0, subs: 0, drain: 0 };
  for (const seed of seeds) {
    const league = generateLeague(dataset, seed);
    const players = new Map<string, Player>(league.clubs.flatMap((club) => club.squad.map((p) => [p.id, p])));
    const schedule = generateSchedule(league.clubs.map((club) => club.id), createRng(seed), 1, 'test');
    for (const { report } of simulate(league.clubs, schedule, createRng(seed * 7))) {
      const { homeGoals, awayGoals } = report.result;
      sum.matches += 1;
      sum.goals += homeGoals + awayGoals;
      sum.homeWins += homeGoals > awayGoals ? 1 : 0;
      sum.draws += homeGoals === awayGoals ? 1 : 0;
      for (const event of report.events) {
        sum.yellows += event.kind === 'yellow-card' ? 1 : 0;
        sum.reds += event.kind === 'red-card' ? 1 : 0;
        sum.injuries += event.kind === 'injury' ? 1 : 0;
        sum.subs += event.kind === 'substitution' ? 1 : 0;
      }
      for (const row of report.players) {
        sum.drain += matchDrain(players.get(row.playerId) as Player, row.minutes);
      }
    }
  }
  return sum;
}

const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const full = totals(simulateFixtureReports, seeds);
const quick = totals(simulateQuickFixtures, seeds);
const per = (sum: Totals, key: keyof Totals) => sum[key] / sum.matches;
/** Относительное расхождение быстрого пути с поминутным, в процентах. */
const gapPct = (key: keyof Totals) => (Math.abs(per(quick, key) - per(full, key)) * 100) / per(full, key);

describe('быстрая симуляция: калибровка по поминутному движку', () => {
  // 3040 матчей на путь: шум долей ~1 п.п., голов — ~1%, поэтому допуски с запасом вдвое.
  it('голы, победы хозяев и ничьи совпадают', () => {
    expect(gapPct('goals')).toBeLessThan(3);
    expect(Math.abs(per(quick, 'homeWins') - per(full, 'homeWins')) * 100).toBeLessThan(3);
    expect(Math.abs(per(quick, 'draws') - per(full, 'draws')) * 100).toBeLessThan(3);
  });

  it('карточки, травмы и замены — в пределах шума', () => {
    expect(gapPct('yellows')).toBeLessThan(6);
    expect(gapPct('reds')).toBeLessThan(25);
    expect(gapPct('injuries')).toBeLessThan(15);
    expect(gapPct('subs')).toBeLessThan(15);
  });

  it('усталость за матч совпадает: составы чужих клубов изнашиваются так же', () => {
    expect(gapPct('drain')).toBeLessThan(2);
  });
});

describe('быстрая симуляция: отчёт', () => {
  const league = generateLeague(dataset, 11);
  const schedule = generateSchedule(league.clubs.map((club) => club.id), createRng(11), 1, 'test');
  const run = (): FixtureReport[] => simulateQuickFixtures(league.clubs, schedule, createRng(5));
  const played = run();

  it('детерминирована по seed', () => {
    expect(run()).toEqual(played);
  });

  it('в календарь попадает только счёт', () => {
    for (const { fixture } of played) {
      expect(fixture.result).toBeDefined();
      expect(fixture.events).toBeUndefined();
      expect(fixture.playerOfMatch).toBeUndefined();
    }
  });

  it('счёт, голы, минуты и замены согласованы', () => {
    for (const { fixture, report } of played) {
      const goals = report.events.filter((event) => event.kind === 'goal');
      const scored = (clubId: string) => goals.filter((event) => event.clubId === clubId).length;
      expect(scored(fixture.homeId)).toBe(report.result.homeGoals);
      expect(scored(fixture.awayId)).toBe(report.result.awayGoals);
      const last = goals[goals.length - 1];
      if (last !== undefined) {
        expect([last.homeGoals, last.awayGoals]).toEqual([report.result.homeGoals, report.result.awayGoals]);
      }
      for (const clubId of [fixture.homeId, fixture.awayId]) {
        const rows = report.players.filter((row) => row.clubId === clubId);
        const minutes = rows.reduce((total, row) => total + row.minutes, 0);
        expect(minutes).toBeLessThanOrEqual(11 * MINUTES_PER_MATCH);
        expect(rows.length).toBeLessThanOrEqual(11 + MAX_SUBS);
        expect(rows.every((row) => row.minutes >= 0 && row.minutes <= MINUTES_PER_MATCH)).toBe(true);
      }
    }
  });
});
