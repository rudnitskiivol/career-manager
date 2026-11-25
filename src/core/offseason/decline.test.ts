import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { computeOverall } from '../model/rating.ts';
import type { Attributes, Player, Position, World } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { runOffseason } from './offseason.ts';
import { AGING_RATE, agedAttributes, developPlayer, FULL_SEASON_MINUTES } from './progress.ts';

const dataset = parseLeagueDataset(datasetJson);

const FLAT: Attributes = {
  pace: 80,
  shooting: 80,
  passing: 80,
  dribbling: 80,
  defending: 80,
  physical: 80,
  goalkeeping: 80,
};

function veteran(position: Position, age: number): Player {
  const world = worldOfDataset(dataset, generateLeague(dataset, 7));
  const base = world.clubs[0]?.squad[0] as Player;
  const overall = computeOverall(FLAT, position);
  return { ...base, position, altPositions: [], age, traits: [], attributes: FLAT, overall, potential: overall };
}

/** Средняя потеря силы за межсезонье по тысяче жребиев, в сотых. */
function averageLoss(player: Player, minutes: number): number {
  let total = 0;
  for (let seed = 1; seed <= 1000; seed += 1) {
    total += player.overall - developPlayer(player, minutes, 'balanced', createRng(seed)).overall;
  }
  return Math.round(total / 10);
}

describe('спад по атрибутам', () => {
  it('скорость стареет быстрее всех, вратарская игра — медленнее', () => {
    const aged = agedAttributes(FLAT, 3);
    expect(80 - aged.pace).toBeGreaterThan(80 - aged.physical);
    expect(80 - aged.physical).toBeGreaterThan(80 - aged.passing);
    expect(80 - aged.goalkeeping).toBeLessThan(80 - aged.defending);
    expect(AGING_RATE.pace).toBeGreaterThan(AGING_RATE.goalkeeping);
    expect(agedAttributes(FLAT, 0)).toBe(FLAT);
  });

  it('калибровка: вингер 33 лет сдаёт больше центрального защитника, вратарь — меньше всех', () => {
    const half = FULL_SEASON_MINUTES / 2 - 1;
    const winger = averageLoss(veteran('LW', 33), half);
    const back = averageLoss(veteran('CB', 33), half);
    const keeper = averageLoss(veteran('GK', 33), half);
    expect(winger).toBeGreaterThan(back);
    expect(back).toBeGreaterThan(keeper);
    // Средний спад полевого в третий год — около трёх пунктов, как до итерации.
    expect(back).toBeGreaterThanOrEqual(200);
    expect(winger).toBeLessThanOrEqual(450);
  });

  it('игра в основе смягчает спад, скамейка ускоряет', () => {
    const player = veteran('CM', 33);
    const starter = averageLoss(player, FULL_SEASON_MINUTES);
    const middle = averageLoss(player, FULL_SEASON_MINUTES / 3);
    const bench = averageLoss(player, 0);
    expect(starter).toBeLessThan(middle);
    expect(middle).toBeLessThan(bench);
  });

  it('после пика потенциал равен силе', () => {
    const older = developPlayer({ ...veteran('CB', 30), potential: 90 }, 1000, 'balanced', createRng(3));
    expect(older.potential).toBe(older.overall);
    const young = developPlayer({ ...veteran('CB', 22), potential: 90 }, 1000, 'balanced', createRng(3));
    expect(young.potential).toBe(90);
  });
});

describe('десять сезонов мира', () => {
  function meanOverall(world: World): number {
    const players = world.clubs.flatMap((club) => club.squad);
    return players.reduce((sum, player) => sum + player.overall, 0) / players.length;
  }

  it('калибровка: средняя сила лиги не уплывает больше чем на 2 пункта', () => {
    let season: SeasonState = createSeason(worldOfDataset(dataset, generateLeague(dataset, 11)), 11);
    const start = meanOverall(season.world);
    const means: number[] = [];
    for (let year = 0; year < 10; year += 1) {
      season = runOffseason(playSeason(season), dataset);
      means.push(meanOverall(season.world));
    }
    for (const mean of means) {
      expect(Math.abs(mean - start)).toBeLessThanOrEqual(2);
    }
  }, 300_000);
});
