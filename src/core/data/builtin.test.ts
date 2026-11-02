/**
 * Встроенная страна: три дивизиона 20 / 20 / 24 клуба, пирамида сбалансирована,
 * сезон всей страны укладывается в бюджеты итерации 22.
 */
import { describe, expect, it } from 'vitest';
import builtinJson from '../../../data/leagues/builtin.json';
import { generateLeague } from '../model/generate.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { clubCup, createSeason, managedDivision } from '../season/season.ts';
import { playRound, playSeason } from '../season/day.ts';
import { allDivisions, checkWorld } from '../world/world.ts';
import { parseLeagueDataset, worldOfDataset } from './dataset.ts';

const dataset = parseLeagueDataset(builtinJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));

describe('встроенная страна', () => {
  it('три дивизиона 20 / 20 / 24, пирамида сбалансирована', () => {
    expect(allDivisions(world).map((division) => division.clubIds.length)).toEqual([20, 20, 24]);
    expect(() => checkWorld(world)).not.toThrow();
    expect(allDivisions(world).map((division) => division.name)).toEqual([
      'Высший дивизион',
      'Первый дивизион',
      'Второй дивизион',
    ]);
  });

  it('репутации дивизионов перекрываются, но высший сильнее', () => {
    const range = (index: number) => {
      const ids = new Set(allDivisions(world)[index]!.clubIds);
      const reputations = world.clubs.filter((club) => ids.has(club.id)).map((club) => club.reputation);
      return [Math.min(...reputations), Math.max(...reputations)] as const;
    };
    const [top, middle, bottom] = [range(0), range(1), range(2)];
    expect(middle[1]).toBeGreaterThan(top[0]);
    expect(bottom[1]).toBeGreaterThan(middle[0]);
    expect(top[1]).toBeGreaterThan(middle[1]);
  });

  it('карьера по умолчанию — в сильнейшем клубе высшего дивизиона', () => {
    const season = createSeason(world, 2026);
    expect(managedDivision(season).tier).toBe(1);
    expect(season.managedClubId).toBe('ash');
    expect(clubCup(season, 'league-cup')?.entrants).toBe(40);
  });

  it('разобранный датасет разбирается снова в себя, сейв страны читается обратно', () => {
    // Сейв хранит разобранную форму: клубы списком и дивизионы по shortName.
    expect(parseLeagueDataset(JSON.parse(JSON.stringify(dataset)))).toEqual(dataset);
    const season = playRound(createSeason(world, 2026));
    const save = { seed: 2026, clubId: season.managedClubId, season, dataset };
    expect(parseSave(serializeSave(save))).toEqual(save);
  });

  it('смешанная форма — и клубы списком, и клубы в дивизионах — отвергается', () => {
    const mixed = { ...builtinJson, clubs: dataset.clubs };
    expect(() => parseLeagueDataset(mixed)).toThrow(/либо clubs, либо divisions с клубами/);
  });

  it('сезон страны — не дольше 1,5 с, сейв в середине сезона — не больше 3 МБ', () => {
    const start = createSeason(world, 2026);
    const began = performance.now();
    playSeason(start);
    expect(performance.now() - began).toBeLessThan(1500);
    let mid = start;
    for (let round = 0; round < 19; round += 1) {
      mid = playRound(mid);
    }
    const text = serializeSave({ seed: 2026, clubId: mid.managedClubId, season: mid, dataset });
    expect(text.length).toBeLessThan(3 * 1024 * 1024);
  });
});
