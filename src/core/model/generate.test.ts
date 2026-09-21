import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague, SQUAD_QUOTAS, SQUAD_SIZE, squadStrength } from './generate.ts';
import { computeOverall, POSITION_WEIGHTS } from './rating.ts';
import type { AttributeKey, League } from './types.ts';
import { ATTRIBUTE_KEYS, POSITIONS } from './types.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 12345);

const allPlayers = (source: League) => source.clubs.flatMap((club) => club.squad);

describe('POSITION_WEIGHTS', () => {
  it('веса каждой позиции суммируются в 100', () => {
    for (const position of POSITIONS) {
      const weights = POSITION_WEIGHTS[position];
      const total = ATTRIBUTE_KEYS.reduce((sum, key) => sum + weights[key], 0);
      expect(total, position).toBe(100);
    }
  });

  it('computeOverall не выходит за границы 1..99', () => {
    const max = Object.fromEntries(ATTRIBUTE_KEYS.map((key) => [key, 99])) as Record<
      AttributeKey,
      number
    >;
    const min = Object.fromEntries(ATTRIBUTE_KEYS.map((key) => [key, 1])) as Record<
      AttributeKey,
      number
    >;
    for (const position of POSITIONS) {
      expect(computeOverall(max, position)).toBe(99);
      expect(computeOverall(min, position)).toBe(1);
    }
  });
});

describe('generateLeague', () => {
  it('детерминирован по seed', () => {
    expect(generateLeague(dataset, 777)).toEqual(generateLeague(dataset, 777));
  });

  it('даёт разные лиги для разных seed', () => {
    expect(generateLeague(dataset, 777)).not.toEqual(generateLeague(dataset, 778));
  });

  it('создаёт все клубы датасета в исходном порядке', () => {
    expect(league.clubs.map((club) => club.name)).toEqual(dataset.clubs.map((club) => club.name));
    expect(league.id).toBe(dataset.id);
  });

  it('в каждом составе ровно 25 игроков с заданными квотами позиций', () => {
    expect(SQUAD_SIZE).toBe(25);
    for (const club of league.clubs) {
      expect(club.squad, club.name).toHaveLength(SQUAD_SIZE);
      for (const [position, count] of SQUAD_QUOTAS) {
        const actual = club.squad.filter((player) => player.position === position).length;
        expect(actual, `${club.name} / ${position}`).toBe(count);
      }
    }
  });

  it('держит все числовые поля игрока в допустимых диапазонах', () => {
    for (const player of allPlayers(league)) {
      for (const key of ATTRIBUTE_KEYS) {
        const value = player.attributes[key];
        expect(Number.isInteger(value), `${player.name}.${key}`).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(99);
      }
      expect(player.overall).toBe(computeOverall(player.attributes, player.position));
      expect(player.potential).toBeGreaterThanOrEqual(player.overall);
      expect(player.potential).toBeLessThanOrEqual(99);
      expect(player.age).toBeGreaterThanOrEqual(17);
      expect(player.age).toBeLessThanOrEqual(35);
      expect(player.fitness).toBe(100);
      expect(player.form).toBe(0);
      expect(player.injuryDaysLeft).toBe(0);
      expect(player.morale).toBeGreaterThanOrEqual(55);
      expect(player.morale).toBeLessThanOrEqual(85);
      expect(Number.isInteger(player.value)).toBe(true);
      expect(player.value).toBeGreaterThanOrEqual(25_000);
      expect(Number.isInteger(player.contract.wage)).toBe(true);
      expect(player.contract.wage).toBeGreaterThanOrEqual(1500);
      expect(player.contract.untilSeason).toBeGreaterThanOrEqual(2);
      expect(player.contract.untilSeason).toBeLessThanOrEqual(5);
      expect(player.altPositions).not.toContain(player.position);
    }
  });

  it('не повторяет идентификаторы и имена игроков', () => {
    const players = allPlayers(league);
    expect(new Set(players.map((player) => player.id)).size).toBe(players.length);
    expect(new Set(players.map((player) => player.name)).size).toBe(players.length);
    expect(new Set(league.clubs.map((club) => club.id)).size).toBe(league.clubs.length);
  });

  it('сила состава растёт с репутацией клуба', () => {
    for (const seed of [1, 2, 3, 500, 9001]) {
      const current = generateLeague(dataset, seed);
      const ranked = [...current.clubs].sort((a, b) => b.reputation - a.reputation);
      const average = (clubs: typeof ranked) =>
        clubs.reduce((sum, club) => sum + squadStrength(club), 0) / clubs.length;
      expect(average(ranked.slice(0, 5)), `seed ${seed}`).toBeGreaterThan(
        average(ranked.slice(-5)) + 8,
      );
    }
  });

  it('бюджеты клубов целые и неотрицательные', () => {
    for (const club of league.clubs) {
      expect(Number.isInteger(club.budget.transfer)).toBe(true);
      expect(club.budget.transfer).toBeGreaterThan(0);
      expect(Number.isInteger(club.budget.wage)).toBe(true);
      expect(club.budget.wage).toBeGreaterThan(0);
    }
  });
});
