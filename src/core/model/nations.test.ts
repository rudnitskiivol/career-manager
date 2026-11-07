import { describe, expect, it } from 'vitest';
import builtinJson from '../../../data/leagues/builtin.json';
import defaultJson from '../../../data/leagues/default.json';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV18 } from '../save/testing.ts';
import { playRound, playSeason } from '../season/day.ts';
import { createSeason } from '../season/season.ts';
import { countryOf } from '../world/world.ts';
import { generateLeague } from './generate.ts';
import { clubHomeNations, HOME_NATION_PCT, namePools, nationIds, nationStream, pickNationality } from './nations.ts';
import type { Club, World } from './types.ts';

const builtin = parseLeagueDataset(builtinJson);
const world = worldOfDataset(builtin, generateLeague(builtin, 2026));
const homes = clubHomeNations(builtin);

/** Доля игроков нации своего клуба, проценты. */
function homeShare(clubs: readonly Club[], home: (club: Club) => string): number {
  const players = clubs.flatMap((club) => club.squad.map((player) => player.nationality === home(club)));
  return Math.round((players.filter(Boolean).length * 100) / players.length);
}

describe('национальности игроков', () => {
  it('около 60% игроков — нации своего клуба, остальные — из всех других наций', () => {
    const share = homeShare(world.clubs, (club) => homes.get(club.id)!);
    expect(share).toBeGreaterThanOrEqual(HOME_NATION_PCT - 3);
    expect(share).toBeLessThanOrEqual(HOME_NATION_PCT + 3);
    const seen = new Set(world.clubs.flatMap((club) => club.squad.map((player) => player.nationality)));
    expect([...seen].sort()).toEqual(nationIds(builtin).sort());
    // Нации без своей лиги приходят только легионерами, но приходят заметно.
    for (const id of ['lusaria', 'mirelia', 'karpenia', 'vandria']) {
      const count = world.clubs.flatMap((club) => club.squad).filter((player) => player.nationality === id).length;
      expect(count).toBeGreaterThan(150);
    }
  });

  it('имя игрока — из пулов его нации', () => {
    for (const club of world.clubs.slice(0, 40)) {
      for (const player of club.squad) {
        const { firstNames, lastNames } = namePools(builtin, player.nationality);
        const [first, ...rest] = player.name.split(' ');
        expect(firstNames).toContain(first);
        expect(lastNames).toContain(rest.join(' ').split('-')[0]);
      }
    }
  });

  it('одинаковый seed — одинаковые нации', () => {
    const again = generateLeague(builtin, 2026);
    expect(again.clubs.map((club) => club.squad.map((player) => player.nationality))).toEqual(
      world.clubs.map((club) => club.squad.map((player) => player.nationality)),
    );
  });

  it('датасет без наций: нация игрока — его страна', () => {
    const dataset = parseLeagueDataset(defaultJson);
    const league = generateLeague(dataset, 3);
    expect(new Set(league.clubs.flatMap((club) => club.squad.map((player) => player.nationality)))).toEqual(
      new Set([dataset.id]),
    );
  });

  it('молодёжь межсезонья — с той же долей своих и из пулов своей нации', () => {
    const coefficients = datasetCoefficients(builtin);
    const next = runOffseason(playSeason(createSeason(world, 2026, undefined, 1, undefined, coefficients)), builtin);
    const youth = next.world.clubs.map((club) => ({ ...club, squad: club.squad.filter((player) => player.id.includes('-s2-')) }));
    const players = youth.flatMap((club) => club.squad);
    expect(players.length).toBeGreaterThan(50);
    // За сезон приходит под сотню молодых: доля проверяется грубо, точно — ниже на выборе нации.
    const share = homeShare(youth, (club) => homes.get(club.id)!);
    expect(share).toBeGreaterThanOrEqual(40);
    expect(share).toBeLessThanOrEqual(80);
    for (const player of players) {
      expect(namePools(builtin, player.nationality).firstNames).toContain(player.name.split(' ')[0]);
    }
  });

  it('выбор нации: на 10 000 игроков своя — 60% ± 1,5, чужие поровну', () => {
    const rng = nationStream(1);
    const ids = nationIds(builtin);
    const counts = new Map<string, number>();
    for (let index = 0; index < 10_000; index += 1) {
      const nation = pickNationality(rng, 'ardenia', ids);
      counts.set(nation, (counts.get(nation) ?? 0) + 1);
    }
    const home = counts.get('ardenia')!;
    expect(home).toBeGreaterThanOrEqual(5850);
    expect(home).toBeLessThanOrEqual(6150);
    // 4000 чужих на 9 наций: ~444 у каждой.
    for (const id of ids.filter((one) => one !== 'ardenia')) {
      expect(counts.get(id)!).toBeGreaterThan(350);
      expect(counts.get(id)!).toBeLessThan(540);
    }
  });
});

describe('нации в датасете', () => {
  const withNations = (nations: unknown, countries = builtinJson.countries) => ({ ...builtinJson, nations, countries });

  it('страна без своей нации, неизвестная нация, плохой цвет и узор — ошибки', () => {
    const [first, ...rest] = builtinJson.nations;
    expect(() => parseLeagueDataset(withNations(rest))).toThrow(/countries\[0\]\.nation.*«ardenia» там нет/);
    const renamed = builtinJson.countries.map((country, index) => (index === 0 ? { ...country, nation: 'nowhere' } : country));
    expect(() => parseLeagueDataset(withNations(builtinJson.nations, renamed))).toThrow(/«nowhere» там нет/);
    expect(() => parseLeagueDataset(withNations([{ ...first, colors: ['red', '#ffffff'] }, ...rest]))).toThrow(
      /nations\[0\]\.colors\[0\]/,
    );
    expect(() => parseLeagueDataset(withNations([{ ...first, pattern: 'stars' }, ...rest]))).toThrow(
      /nations\[0\]\.pattern/,
    );
    expect(() => parseLeagueDataset(withNations([first, first, ...rest]))).toThrow(/наций с одинаковыми id/);
  });

  it('страна может взять нацию с другим id', () => {
    const renamed = builtinJson.countries.map((country, index) => (index === 0 ? { ...country, nation: 'mirelia' } : country));
    const dataset = parseLeagueDataset(withNations(builtinJson.nations, renamed));
    expect(clubHomeNations(dataset).get('ash')).toBe('mirelia');
    // Разобранная форма читается обратно в себя: так датасет лежит в сейве.
    expect(parseLeagueDataset(JSON.parse(JSON.stringify(dataset)))).toEqual(dataset);
  });
});

describe('сейв версии 18', () => {
  it('игроки получают нации стран мира от seed сейва, карьера играется дальше', () => {
    const season = playRound(createSeason(world, 2026, undefined, 1, undefined, datasetCoefficients(builtin)));
    const root = JSON.parse(serializeSave({ seed: 2026, clubId: season.managedClubId, season, dataset: builtin })) as {
      version: number;
    };
    root.version = 18;
    toV18(root);
    const first = parseSave(canonicalJson(root));
    expect(parseSave(canonicalJson(root))).toEqual(first);
    const migrated: World = first.season.world;
    const share = homeShare(migrated.clubs, (club) => countryOf(migrated, club.id).id);
    expect(share).toBeGreaterThanOrEqual(HOME_NATION_PCT - 3);
    expect(share).toBeLessThanOrEqual(HOME_NATION_PCT + 3);
    expect(() => playRound(first.season)).not.toThrow();
  });
});
