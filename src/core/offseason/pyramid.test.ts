/**
 * Пирамида из трёх дивизионов: 20 / 20 / 24 клуба, по три места вниз и вверх
 * (два напрямую и победитель плей-офф). Итерация 22 требует: 10 сезонов
 * подряд размеры дивизионов постоянны, данные не деградируют.
 */
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import type { LeagueDataset } from '../data/dataset.ts';
import { parseLeagueDataset } from '../data/dataset.ts';
import { divisionTransferBudget, generateLeague } from '../model/generate.ts';
import type { Division, World } from '../model/types.ts';
import { roundCount } from '../league/schedule.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason, divisionTable, isSeasonFinished, managedDivision, seasonRoundCount } from '../season/season.ts';
import { playSeason } from '../season/day.ts';
import { allDivisions, checkWorld, divisionOf, PLAYOFF_PLACES } from '../world/world.ts';
import { runOffseason } from './offseason.ts';

const SIZES = [20, 20, 24] as const;
/** Репутации дивизионов перекрываются: поднявшийся клуб не заведомо последний. */
const TOP_REPUTATION = [85, 70, 55] as const;

const dataset: LeagueDataset = parseLeagueDataset({
  ...datasetJson,
  clubs: SIZES.flatMap((size, tier) =>
    Array.from({ length: size }, (_, index) => ({
      name: `Club ${tier + 1}-${index + 1}`,
      shortName: `T${tier + 1}C${index + 1}`,
      reputation: (TOP_REPUTATION[tier] as number) - index,
      stadiumCapacity: 20_000,
    })),
  ),
});

const RULES: readonly Pick<Division, 'promote' | 'relegate' | 'playoff'>[] = [
  { promote: 0, relegate: 3, playoff: false },
  { promote: 2, relegate: 3, playoff: true },
  { promote: 2, relegate: 0, playoff: true },
];

function pyramid(seed: number, rules = RULES): World {
  const league = generateLeague(dataset, seed);
  let offset = 0;
  const divisions: Division[] = SIZES.map((size, tier) => {
    const clubIds = league.clubs.slice(offset, offset + size).map((club) => club.id);
    offset += size;
    return { id: `d${tier + 1}`, name: `Дивизион ${tier + 1}`, tier: tier + 1, clubIds, ...(rules[tier] as (typeof RULES)[number]) };
  });
  return { ...league, countries: [{ id: 'land', name: 'Страна', divisions }] };
}

/** Клуб игрока — первый во втором дивизионе: и повышение, и плей-офф ему достижимы. */
const managed = (world: World) => (world.countries[0]!.divisions[1]!.clubIds[0] as string);

describe('checkWorld', () => {
  it('принимает сбалансированную пирамиду', () => {
    expect(() => checkWorld(pyramid(1))).not.toThrow();
  });

  it('отвергает несбалансированные правила и неверные размеры', () => {
    const change = (tier: number, patch: Partial<Division>) =>
      pyramid(1, RULES.map((rule, index) => (index === tier ? { ...rule, ...patch } : rule)));
    expect(() => checkWorld(change(0, { relegate: 2 }))).toThrow(/вылетают 2, а из дивизиона ниже поднимаются 3/);
    expect(() => checkWorld(change(0, { promote: 1 }))).toThrow(/из высшего дивизиона некуда подниматься/);
    expect(() => checkWorld(change(2, { relegate: 1 }))).toThrow(/из низшего дивизиона некуда вылетать/);
    expect(() => checkWorld(change(1, { relegate: 18 }))).toThrow(/вылетают 18/);
    const world = pyramid(1);
    const odd: World = {
      ...world,
      clubs: world.clubs.slice(0, -1),
      countries: [{ ...world.countries[0]!, divisions: world.countries[0]!.divisions.map((d, i) => (i === 2 ? { ...d, clubIds: d.clubIds.slice(0, -1) } : d)) }],
    };
    expect(() => checkWorld(odd)).toThrow(/чётное число клубов/);
  });
});

describe('сезон пирамиды', () => {
  const world = pyramid(7);
  const start = createSeason(world, 7, managed(world));
  const finished = playSeason(start);

  it('клуб игрока во втором дивизионе, у него 38 туров', () => {
    expect(managedDivision(start).id).toBe('d2');
    expect(seasonRoundCount(start)).toBe(38);
  });

  it('бюджеты ниже высшего дивизиона урезаны по уровню', () => {
    for (const club of start.world.clubs) {
      const tier = divisionOf(start.world, club.id).tier;
      if (tier > 1) {
        expect(club.budget.transfer).toBe(divisionTransferBudget(club.reputation, tier));
      }
    }
  });

  it('доигрываются все дивизионы, включая 46 туров дивизиона из 24 клубов', () => {
    expect(isSeasonFinished(finished)).toBe(true);
    for (const division of allDivisions(finished.world)) {
      const table = divisionTable(finished.world, finished.fixtures, division);
      expect(table.every((row) => row.played === (division.clubIds.length - 1) * 2)).toBe(true);
    }
    expect(roundCount(24)).toBe(46);
  });

  const next = runOffseason(finished, dataset);
  const summary = next.history[next.history.length - 1]!;

  it('плей-офф: полуфиналы и финал во втором и третьем дивизионах среди мест 3–6', () => {
    for (const divisionId of ['d2', 'd3']) {
      const division = allDivisions(finished.world).find((one) => one.id === divisionId)!;
      const seeds = divisionTable(finished.world, finished.fixtures, division)
        .slice(division.promote, division.promote + PLAYOFF_PLACES)
        .map((row) => row.clubId);
      const matches = summary.playoffs.filter((match) => match.divisionId === divisionId);
      expect(matches.map((match) => match.stage)).toEqual(['semi', 'semi', 'final']);
      expect([matches[0]!.homeId, matches[0]!.awayId]).toEqual([seeds[0], seeds[3]]);
      expect([matches[1]!.homeId, matches[1]!.awayId]).toEqual([seeds[1], seeds[2]]);
      expect(seeds).toContain(matches[2]!.winnerId);
      for (const match of matches) {
        const drawn = match.result.homeGoals === match.result.awayGoals;
        expect(match.penalties !== undefined).toBe(drawn);
      }
    }
  });

  it('три клуба вниз и три вверх между соседями, переходы совпадают с таблицами', () => {
    const before = (id: string) => divisionTable(finished.world, finished.fixtures, allDivisions(finished.world).find((d) => d.id === id)!);
    const down = summary.moves.filter((move) => move.kind === 'relegated' && move.fromDivisionId === 'd1').map((m) => m.clubId);
    expect(down).toEqual(before('d1').slice(-3).map((row) => row.clubId));
    const up = summary.moves.filter((move) => move.kind === 'promoted' && move.fromDivisionId === 'd2').map((m) => m.clubId);
    expect(up).toEqual(before('d2').slice(0, 2).map((row) => row.clubId));
    expect(summary.moves.filter((move) => move.kind === 'playoff')).toHaveLength(2);
    for (const move of summary.moves) {
      expect(divisionOf(next.world, move.clubId).id).toBe(move.toDivisionId);
    }
  });

  it('размеры дивизионов сохраняются, переставленные клубы получают бюджет нового уровня', () => {
    expect(allDivisions(next.world).map((division) => division.clubIds.length)).toEqual([...SIZES]);
    expect(() => checkWorld(next.world)).not.toThrow();
    for (const move of summary.moves) {
      const club = next.world.clubs.find((one) => one.id === move.clubId)!;
      const tier = divisionOf(next.world, club.id).tier;
      expect(club.budget.transfer).toBe(divisionTransferBudget(club.reputation, tier));
    }
  });

  it('переход клуба игрока приходит письмом', () => {
    const own = summary.moves.find((move) => move.clubId === finished.managedClubId);
    const letters = next.mail.letters.filter((letter) => letter.kind === 'division-move');
    expect(letters).toHaveLength(own === undefined ? 0 : 1);
    if (own !== undefined) {
      expect(letters[0]!.value).toBe(own.kind === 'relegated' ? -1 : 1);
    }
  });

  it('новый сезон — с календарями всех дивизионов по новому составу', () => {
    for (const division of allDivisions(next.world)) {
      const own = next.fixtures.filter((fixture) => fixture.competitionId === division.id);
      expect(own).toHaveLength(division.clubIds.length * (division.clubIds.length - 1));
      const members = new Set(division.clubIds);
      expect(own.every((fixture) => members.has(fixture.homeId) && members.has(fixture.awayId))).toBe(true);
    }
  });

  it('межсезонье детерминировано', () => {
    expect(runOffseason(finished, dataset)).toEqual(next);
  });
});

describe('10 сезонов пирамиды', () => {
  const world = pyramid(3);
  let season: SeasonState = createSeason(world, 3, managed(world));
  const sizes: number[][] = [];
  const squads: number[] = [];
  let moved = 0;
  for (let year = 0; year < 10; year += 1) {
    season = runOffseason(playSeason(season), dataset);
    sizes.push(allDivisions(season.world).map((division) => division.clubIds.length));
    squads.push(...season.world.clubs.map((club) => club.squad.length));
    moved += season.history[season.history.length - 1]!.moves.length;
  }

  it('размеры дивизионов и число клубов постоянны', () => {
    expect(sizes.every((row) => row.join() === SIZES.join())).toBe(true);
    expect(season.world.clubs).toHaveLength(64);
    expect(() => checkWorld(season.world)).not.toThrow();
  });

  it('каждый сезон по 12 переходов, составы в пределах 20..30', () => {
    expect(moved).toBe(10 * 12);
    expect(Math.min(...squads)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...squads)).toBeLessThanOrEqual(30);
  });

  it('сейв после 10 сезонов читается без потерь', () => {
    const save = { seed: 3, clubId: season.managedClubId, season };
    expect(parseSave(serializeSave(save))).toEqual(save);
  });

  it('сейв версии 15 получает пустые переходы в истории', () => {
    const root = JSON.parse(serializeSave({ seed: 3, clubId: season.managedClubId, season })) as {
      version: number;
      game: { season: { history: Record<string, unknown>[] } };
    };
    root.version = 15;
    for (const entry of root.game.season.history) {
      delete entry.moves;
      delete entry.playoffs;
    }
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.season.history.every((entry) => entry.moves.length === 0 && entry.playoffs.length === 0)).toBe(true);
  });
});
