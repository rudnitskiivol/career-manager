import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { World } from '../model/types.ts';
import { allDivisions, divisionClubs, divisionOf, worldOfLeague } from './world.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 4);

describe('worldOfLeague', () => {
  it('одна страна, один дивизион со всеми клубами в исходном порядке, без движения', () => {
    const world = worldOfLeague(league);
    expect(world.id).toBe(league.id);
    expect(world.clubs).toBe(league.clubs);
    expect(allDivisions(world)).toEqual([
      {
        id: league.id,
        name: league.name,
        tier: 1,
        clubIds: league.clubs.map((club) => club.id),
        promote: 0,
        relegate: 0,
        playoff: false,
      },
    ]);
  });
});

describe('навигация по миру', () => {
  const [top, bottom] = [league.clubs.slice(0, 10), league.clubs.slice(10)];
  const world: World = {
    ...league,
    countries: [
      {
        id: 'c',
        name: 'Страна',
        divisions: [
          { id: 'd1', name: 'Первый', tier: 1, clubIds: top.map((c) => c.id), promote: 0, relegate: 2, playoff: false },
          { id: 'd2', name: 'Второй', tier: 2, clubIds: bottom.map((c) => c.id), promote: 2, relegate: 0, playoff: true },
        ],
      },
    ],
  };

  it('находит дивизион клуба и клубы дивизиона', () => {
    expect(divisionOf(world, bottom[3]!.id).id).toBe('d2');
    expect(divisionOf(world, top[0]!.id).id).toBe('d1');
    expect(divisionClubs(world, allDivisions(world)[1]!)).toEqual(bottom);
  });

  it('клуб вне мира и ссылка дивизиона на неизвестный клуб — ошибка', () => {
    expect(() => divisionOf(world, 'нет')).toThrow(/ни в одном дивизионе/);
    const broken = { ...allDivisions(world)[0]!, clubIds: ['нет'] };
    expect(() => divisionClubs(world, broken)).toThrow(/неизвестный клуб нет/);
  });
});
