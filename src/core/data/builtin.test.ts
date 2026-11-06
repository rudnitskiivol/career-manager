/**
 * Встроенный мир «Континент»: Ардения из трёх дивизионов (20 / 20 / 24) и пять
 * стран по два дивизиона из 18 клубов, стартовые коэффициенты и названия
 * еврокубков. Сезон всего мира и сейв укладываются в бюджеты итерации 23.
 */
import { describe, expect, it } from 'vitest';
import builtinJson from '../../../data/leagues/builtin.json';
import { generateLeague } from '../model/generate.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { clubCup, createSeason, managedDivision } from '../season/season.ts';
import { playRound, playSeason } from '../season/day.ts';
import { allDivisions, checkWorld, countryReputation } from '../world/world.ts';
import { countryRanking } from '../europe/places.ts';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from './dataset.ts';

const dataset = parseLeagueDataset(builtinJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const coefficients = datasetCoefficients(dataset);

/**
 * Бюджеты мира из шести стран. Время сезона меряется относительно сезона одной
 * Ардении в том же процессе: тесты идут параллельно, и абсолютное время
 * плавает втрое, а отношение — нет (сейчас ~3,3 при 244 клубах против 64).
 * Абсолютный потолок ловит только катастрофу.
 */
const SEASON_RATIO_BUDGET = 5;
const SEASON_CEILING_MS = 10_000;
const SAVE_BUDGET_BYTES = 5 * 1024 * 1024;

/** Время процессора на вызов, мс: тесты делят ядра, часы врут сильнее. */
function cpuMs(run: () => unknown): number {
  const began = process.cpuUsage();
  run();
  const spent = process.cpuUsage(began);
  return (spent.user + spent.system) / 1000;
}

describe('встроенный мир', () => {
  it('шесть стран: Ардения 20 / 20 / 24, остальные по 18 / 18; пирамиды сбалансированы', () => {
    expect(world.countries.map((country) => country.divisions.map((division) => division.clubIds.length))).toEqual([
      [20, 20, 24],
      [18, 18],
      [18, 18],
      [18, 18],
      [18, 18],
      [18, 18],
    ]);
    expect(() => checkWorld(world)).not.toThrow();
    expect(world.countries[0]!.divisions.map((division) => division.name)).toEqual([
      'Высший дивизион',
      'Первый дивизион',
      'Второй дивизион',
    ]);
    const names = allDivisions(world).map((division) => division.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('у каждой страны пять сезонов стартового коэффициента, еврокубки названы', () => {
    expect(coefficients.map((one) => one.seasons.length)).toEqual([5, 5, 5, 5, 5, 5]);
    expect(dataset.europe).toEqual({ main: 'Лига Континента', second: 'Кубок Континента' });
    // Сильнейшие по коэффициенту страны — и сильнейшие по репутации клубов.
    const ranking = countryRanking(world, coefficients);
    expect(ranking.at(-1)!.id).toBe('velmira');
    expect(countryReputation(world, ranking[0]!)).toBeGreaterThan(countryReputation(world, ranking.at(-1)!));
  });

  it('карьера по умолчанию — в сильнейшем клубе Ардении, еврокубки полные', () => {
    const season = createSeason(world, 2026, undefined, 1, undefined, coefficients);
    expect(managedDivision(season).tier).toBe(1);
    expect(season.managedClubId).toBe('ash');
    expect(clubCup(season, 'league-cup')?.entrants).toBe(40);
    expect(season.europe?.main?.entrants).toHaveLength(36);
    expect(season.europe?.second?.entrants).toHaveLength(24);
    expect(season.europe?.coefficients).toEqual(coefficients);
  });

  it('разобранный датасет разбирается снова в себя, сейв мира читается обратно', () => {
    // Сейв хранит разобранную форму: клубы списком, страны с дивизионами по shortName.
    expect(parseLeagueDataset(JSON.parse(JSON.stringify(dataset)))).toEqual(dataset);
    const season = playRound(createSeason(world, 2026, undefined, 1, undefined, coefficients));
    const save = { seed: 2026, clubId: season.managedClubId, season, dataset };
    expect(parseSave(serializeSave(save))).toEqual(save);
  });

  it('смешанная форма — и divisions, и countries — отвергается', () => {
    const mixed = { ...builtinJson, divisions: builtinJson.countries[0]!.divisions };
    expect(() => parseLeagueDataset(mixed)).toThrow(/либо divisions, либо countries/);
  });

  it('сезон мира — не дороже пяти сезонов одной Ардении, сейв в середине сезона — не больше 5 МБ', () => {
    const ardenia = world.countries[0]!;
    const members = new Set(ardenia.divisions.flatMap((division) => division.clubIds));
    const alone = { ...world, countries: [ardenia], clubs: world.clubs.filter((club) => members.has(club.id)) };
    const reference = cpuMs(() => playSeason(createSeason(alone, 2026)));
    const start = createSeason(world, 2026, undefined, 1, undefined, coefficients);
    let done = start;
    const spent = cpuMs(() => {
      done = playSeason(start);
    });
    expect(spent).toBeLessThan(reference * SEASON_RATIO_BUDGET);
    expect(spent).toBeLessThan(SEASON_CEILING_MS);
    expect(done.europe?.main?.winnerId).toBeDefined();
    let mid = start;
    for (let round = 0; round < 19; round += 1) {
      mid = playRound(mid);
    }
    const text = serializeSave({ seed: 2026, clubId: mid.managedClubId, season: mid, dataset });
    expect(text.length).toBeLessThan(SAVE_BUDGET_BYTES);
  });
});
