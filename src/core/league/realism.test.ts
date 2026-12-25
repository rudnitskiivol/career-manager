/**
 * Правдоподобие результатов (docs/plan.md, итерация 38). Подробный прогон —
 * `npm run results`.
 */
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague, squadStrength } from '../model/generate.ts';
import type { Fixture } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { playSeason } from '../season/day.ts';
import { createSeason, divisionFixtures } from '../season/season.ts';
import { allDivisions } from '../world/world.ts';
import type { ResultsStats } from './realism.ts';
import { resultsStats } from './realism.ts';

function match(round: number, homeId: string, awayId: string, homeGoals: number, awayGoals: number): Fixture {
  return { id: `${round}-${homeId}-${awayId}`, competitionId: 'x', round, date: round, homeId, awayId, result: { homeGoals, awayGoals } };
}

describe('статистика результатов', () => {
  it('исходы, фавориты, серии и досрочное чемпионство', () => {
    // Трое клубов, два круга: A выигрывает всё, B и C делят остальное.
    const fixtures: Fixture[] = [
      match(1, 'A', 'B', 2, 0),
      match(2, 'C', 'A', 0, 1),
      match(3, 'B', 'C', 1, 1),
      match(4, 'B', 'A', 0, 3),
      match(5, 'A', 'C', 1, 0),
      match(6, 'C', 'B', 2, 1),
      // Несыгранный матч не учитывается.
      { id: 'later', competitionId: 'x', round: 7, date: 7, homeId: 'A', awayId: 'B' },
    ];
    const strength = new Map([
      ['A', 80],
      ['B', 70],
      ['C', 72],
    ]);
    const stats = resultsStats(fixtures, strength);
    expect(stats.matches).toBe(6);
    expect(stats.homeWin100).toBe(5000);
    expect(stats.draw100).toBe(1666);
    expect(stats.awayWin100).toBe(3333);
    expect(stats.championPpg100).toBe(300);
    expect(stats.lastPpg100).toBe(25);
    // Фаворит выиграл 5 из 6; при разрыве от 5 (все матчи A) сенсаций нет.
    expect(stats.favouriteWin100).toBe(8333);
    expect(stats.upset100).toBe(0);
    expect(stats.longestWins).toBe(4);
    expect(stats.longestWinless).toBe(4);
    // После 4-го тура у A 9 очков, B догонит максимум до 4, C — до 7: два тура до конца.
    expect(stats.clinchedRoundsLeft).toBe(2);
    expect(resultsStats(fixtures, strength)).toEqual(stats);
  });
});

describe('три сезона двух миров', () => {
  it('калибровка: дом, ничьи, сила решает, сенсации редки', () => {
    const dataset = parseLeagueDataset(datasetJson);
    const all: ResultsStats[] = [];
    for (const seed of [2026, 2027]) {
      let state = createSeason(worldOfDataset(dataset, generateLeague(dataset, seed)), seed);
      for (let year = 0; year < 3; year += 1) {
        const strength = new Map(state.world.clubs.map((club) => [club.id, squadStrength(club)]));
        const played = playSeason(state);
        for (const division of allDivisions(played.world)) {
          all.push(resultsStats(divisionFixtures(played.fixtures, division), strength));
        }
        state = runOffseason(played, dataset);
      }
    }
    const mean = (key: keyof ResultsStats) => all.reduce((sum, one) => sum + one[key], 0) / all.length;
    // Ориентиры — топ-лиги Европы: дома ~45%, ничьих ~25%, чемпион ~2,2–2,4 очка за матч.
    expect(mean('homeWin100')).toBeGreaterThanOrEqual(4200);
    expect(mean('homeWin100')).toBeLessThanOrEqual(4800);
    expect(mean('draw100')).toBeGreaterThanOrEqual(2200);
    expect(mean('draw100')).toBeLessThanOrEqual(2800);
    expect(mean('championPpg100')).toBeGreaterThanOrEqual(210);
    expect(mean('championPpg100')).toBeLessThanOrEqual(250);
    expect(mean('lastPpg100')).toBeGreaterThanOrEqual(45);
    expect(mean('lastPpg100')).toBeLessThanOrEqual(80);
    expect(mean('favouriteWin100')).toBeGreaterThanOrEqual(5000);
    // До итерации 38 слабый при разрыве силы от 5 выигрывал каждый пятый матч.
    // Среднее по 12 мирам — 1710–1750, один мир гуляет на ±90 (1590–1890), среднее
    // двух — на ±65: граница стоит за разбросом, а не посреди него.
    expect(mean('upset100')).toBeLessThanOrEqual(1900);
    expect(mean('upset100')).toBeGreaterThanOrEqual(800);
  }, 240_000);
});
