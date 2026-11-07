import { describe, expect, it } from 'vitest';
import type { EuroCup } from '@core/index';
import { createSeason, playSeason } from '@core/index';
import { twoCountryWorld } from '@core/world/testing.ts';
import { clubMatches } from './competitions.ts';
import { bracketStage, clubEuroCup, euroLeagueTable, euroShort, euroZone } from './europe.ts';

const cupOf = (size: number): EuroCup => ({
  id: 'euro:main',
  entrants: Array.from({ length: size }, (_, index) => ({ clubId: `c${index}`, countryId: 'x' })),
  dates: { league: [], knockout: { playoff: [], last16: [], quarter: [], semi: [], final: [] } },
  fixtures: [],
});

describe('еврокубок словами', () => {
  it('сокращение — первые буквы слов', () => {
    expect(euroShort('Лига Континента')).toBe('ЛК');
    expect(euroShort('Главный еврокубок')).toBe('ГЕ');
  });

  it('зоны этапа лиги: 36 клубов — 8 / 16 / 12, 24 клуба — 4 / 8 / 12', () => {
    const zones = (size: number) => Array.from({ length: size }, (_, index) => euroZone(cupOf(size), index + 1));
    const count = (list: string[], zone: string) => list.filter((one) => one === zone).length;
    expect([36, 24].map((size) => ['direct', 'playoff', 'out'].map((zone) => count(zones(size), zone)))).toEqual([
      [8, 16, 12],
      [4, 8, 12],
    ]);
    expect(bracketStage(cupOf(36))).toBe('last16');
    expect(bracketStage(cupOf(24))).toBe('quarter');
  });

  it('матчи клуба в еврокубке попадают в его список с турниром и стадией', () => {
    const world = twoCountryWorld(5);
    const managed = world.countries[1]!.divisions[0]!.clubIds[0]!;
    const done = playSeason(createSeason(world, 5, managed));
    const euro = clubEuroCup(done.europe, managed);
    expect(euro).toBeDefined();
    const matches = clubMatches(done, managed, { main: 'Кубок морей', second: 'Кубок гор' }).filter(
      (match) => match.kind === 'euro',
    );
    const own = euro!.cup.fixtures.filter((fixture) => fixture.homeId === managed || fixture.awayId === managed);
    expect(matches).toHaveLength(own.length);
    const name = euro!.kind === 'main' ? 'Кубок морей' : 'Кубок гор';
    expect(matches.every((match) => match.title.startsWith(`${name} · `) && match.short === euroShort(name))).toBe(true);
    // Турнир на выбывание (участников меньше 16) таблицы этапа лиги не имеет.
    expect(euroLeagueTable(euro!.cup, done.world.clubs)).toEqual([]);
  });
});
