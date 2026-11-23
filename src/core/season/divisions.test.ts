/**
 * Сезон страны из нескольких дивизионов: турнир клуба игрока считается
 * поминутно, остальные — быстрым путём. Бюджеты времени и размера сейва из
 * плана итерации 22 проверяются здесь же.
 */
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { generateSchedule } from '../league/schedule.ts';
import { createRng } from '../random/rng.ts';
import type { Division } from '../model/types.ts';
import { serializeSave } from '../save/save.ts';
import type { SeasonState } from './season.ts';
import { createSeason, divisionTable, managedDivision } from './season.ts';
import { playRound, playSeason } from './day.ts';

const DIVISION_SIZE = 20;
const DIVISIONS = 3;

/**
 * Бюджет времени — относительно сезона одного дивизиона из 20 клубов в том же
 * процессе: под параллельным прогоном абсолютное время плавает вдвое-втрое,
 * отношение — нет (сейчас ~2,0 и одиночно, и во всём прогоне; как в
 * builtin.test). Абсолютный потолок ловит катастрофу.
 */
const SEASON_RATIO_BUDGET = 4;
const SEASON_CEILING_MS = 10_000;

/** Время процессора на вызов, мс: тесты делят ядра, часы врут сильнее. */
function cpuMs(run: () => unknown): number {
  const began = process.cpuUsage();
  run();
  const spent = process.cpuUsage(began);
  return (spent.user + spent.system) / 1000;
}

/** Страна из трёх дивизионов по 20 клубов; клуб игрока — в высшем. */
function countrySeason(seed: number): SeasonState {
  const clubs = Array.from({ length: DIVISION_SIZE * DIVISIONS }, (_, index) => ({
    name: `Club ${index}`,
    shortName: `C${index}`,
    reputation: 90 - index,
    stadiumCapacity: 20_000,
  }));
  const league = generateLeague(parseLeagueDataset({ ...datasetJson, clubs }), seed);
  // createSeason пока строит календарь одного дивизиона: страну собираем вокруг него.
  const base = createSeason({ ...league, clubs: league.clubs.slice(0, DIVISION_SIZE) }, seed);
  const ids = league.clubs.map((club) => club.id);
  const divisions: Division[] = Array.from({ length: DIVISIONS }, (_, tier) => ({
    id: `d${tier + 1}`,
    name: `Дивизион ${tier + 1}`,
    tier: tier + 1,
    clubIds: ids.slice(tier * DIVISION_SIZE, (tier + 1) * DIVISION_SIZE),
    promote: 0,
    relegate: 0,
    playoff: false,
  }));
  const rng = createRng(seed);
  return {
    ...base,
    world: { ...base.world, clubs: league.clubs, countries: [{ id: 'c', name: 'Страна', divisions }] },
    fixtures: divisions.flatMap((division) => generateSchedule(division.clubIds, rng, 1, division.id)),
  };
}

const start = countrySeason(5);
const own = managedDivision(start);
const finished = playSeason(start);

describe('сезон страны из нескольких дивизионов', () => {
  it('клуб игрока играет в высшем дивизионе', () => {
    expect(own.id).toBe('d1');
  });

  it('все дивизионы доиграны, у каждого своя полная таблица', () => {
    for (const division of finished.world.countries[0]!.divisions) {
      const table = divisionTable(finished.world, finished.fixtures, division);
      expect(table).toHaveLength(DIVISION_SIZE);
      expect(table.every((row) => row.played === (DIVISION_SIZE - 1) * 2)).toBe(true);
    }
  });

  it('чужие дивизионы хранят только счёт, свой — ленту и игрока матча', () => {
    for (const fixture of finished.fixtures) {
      if (fixture.competitionId === own.id) {
        expect(fixture.events).toBeDefined();
        expect(fixture.playerOfMatch).toBeDefined();
      } else {
        expect(fixture.result).toBeDefined();
        expect(fixture.events).toBeUndefined();
        expect(fixture.playerOfMatch).toBeUndefined();
        expect(fixture.ratings).toBeUndefined();
      }
    }
  });

  it('статистика игроков — только по турниру клуба игрока', () => {
    const ownClubs = new Set(own.clubIds);
    expect(finished.playerStats.length).toBeGreaterThan(0);
    expect(finished.playerStats.every((row) => ownClubs.has(row.clubId))).toBe(true);
  });

  it('составы чужих дивизионов изнашиваются: усталость, травмы и карточки есть и у них', () => {
    const others = finished.world.clubs.filter((club) => !own.clubIds.includes(club.id));
    const players = others.flatMap((club) => club.squad);
    expect(players.some((player) => player.yellowCards > 0)).toBe(true);
    expect(players.some((player) => player.fitness < 100)).toBe(true);
  });

  it('детерминирован по seed', () => {
    expect(playRound(playRound(countrySeason(5)))).toEqual(playRound(playRound(start)));
  });
});

describe('бюджеты итерации 22', () => {
  it('сезон страны из 60 клубов — не дороже четырёх сезонов одного дивизиона из 20', () => {
    const clubs = Array.from({ length: DIVISION_SIZE }, (_, index) => ({
      name: `Club ${index}`,
      shortName: `C${index}`,
      reputation: 90 - index,
      stadiumCapacity: 20_000,
    }));
    const single = createSeason(generateLeague(parseLeagueDataset({ ...datasetJson, clubs }), 5), 5);
    const reference = cpuMs(() => playSeason(single));
    const spent = cpuMs(() => playSeason(start));
    expect(spent).toBeLessThan(reference * SEASON_RATIO_BUDGET);
    expect(spent).toBeLessThan(SEASON_CEILING_MS);
  });

  it('сейв в середине сезона — не больше 3 МБ', () => {
    let mid = start;
    for (let round = 0; round < DIVISION_SIZE - 1; round += 1) {
      mid = playRound(mid);
    }
    const text = serializeSave({ seed: 5, clubId: mid.managedClubId, season: mid });
    expect(text.length).toBeLessThan(3 * 1024 * 1024);
  });
});
