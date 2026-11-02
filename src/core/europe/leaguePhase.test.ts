import { describe, expect, it } from 'vitest';
import type { Fixture } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import type { EuroEntrant } from './leaguePhase.ts';
import {
  drawLeaguePhase,
  LEAGUE_PHASE_MATCHDAYS,
  leaguePhasePots,
  leaguePhaseTable,
} from './leaguePhase.ts';

const DATES = [10, 20, 30, 40, 50, 60, 70, 80];

/** Участники с равномерно разложенными странами: развести соотечественников можно всегда. */
function entrants(size: number, countries = 6): EuroEntrant[] {
  return Array.from({ length: size }, (_, index) => ({ clubId: `c${index}`, countryId: `k${index % countries}` }));
}

function check(list: readonly EuroEntrant[], fixtures: readonly Fixture[]): void {
  const pots = leaguePhasePots(list);
  const potOf = new Map(pots.flatMap((pot, index) => pot.map((club) => [club.clubId, index] as const)));
  expect(fixtures).toHaveLength(list.length * 4);
  expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(fixtures.length);
  for (const { clubId } of list) {
    const own = fixtures.filter((fixture) => fixture.homeId === clubId || fixture.awayId === clubId);
    const rivals = own.map((fixture) => (fixture.homeId === clubId ? fixture.awayId : fixture.homeId));
    expect(new Set(rivals).size, clubId).toBe(LEAGUE_PHASE_MATCHDAYS);
    expect(rivals).not.toContain(clubId);
    expect(own.map((fixture) => fixture.round).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (let pot = 0; pot < pots.length; pot += 1) {
      const against = own.filter((fixture) => potOf.get(fixture.homeId === clubId ? fixture.awayId : fixture.homeId) === pot);
      expect(against.filter((fixture) => fixture.homeId === clubId), `${clubId}, корзина ${pot + 1}`).toHaveLength(1);
      expect(against.filter((fixture) => fixture.awayId === clubId), `${clubId}, корзина ${pot + 1}`).toHaveLength(1);
    }
  }
  for (const fixture of fixtures) {
    expect(fixture.date).toBe(DATES[fixture.round - 1]);
  }
}

describe('корзины этапа лиги', () => {
  it('четыре корзины по порядку силы', () => {
    const pots = leaguePhasePots(entrants(36));
    expect(pots.map((pot) => pot.length)).toEqual([9, 9, 9, 9]);
    expect(pots[0]![0]!.clubId).toBe('c0');
    expect(pots[3]![8]!.clubId).toBe('c35');
  });

  it('число участников — от 16 до 36, кратно 4', () => {
    for (const size of [12, 18, 40]) {
      expect(() => leaguePhasePots(entrants(size))).toThrow(/от 16 до 36/);
    }
  });
});

describe('жеребьёвка этапа лиги', () => {
  it('8 разных соперников, по одному дома и в гостях из каждой корзины, клуб играет в каждом туре', () => {
    for (const size of [16, 20, 24, 28, 32, 36]) {
      for (const seed of [1, 2, 3]) {
        const list = entrants(size);
        check(list, drawLeaguePhase(list, createRng(seed), 'euro', DATES));
      }
    }
  });

  it('соотечественники не встречаются, когда страны можно развести', () => {
    for (const size of [16, 24, 36]) {
      const list = entrants(size);
      const country = new Map(list.map((club) => [club.clubId, club.countryId]));
      for (const seed of [4, 5, 6, 7]) {
        const fixtures = drawLeaguePhase(list, createRng(seed), 'euro', DATES);
        expect(fixtures.filter((fixture) => country.get(fixture.homeId) === country.get(fixture.awayId))).toEqual([]);
      }
    }
  });

  it('корзина из одной страны всё равно разыгрывается: пары соотечественников неизбежны', () => {
    const list = entrants(16, 1);
    check(list, drawLeaguePhase(list, createRng(8), 'euro', DATES));
  });

  it('детерминирована по seed', () => {
    const list = entrants(36);
    const once = drawLeaguePhase(list, createRng(11), 'euro', DATES);
    expect(drawLeaguePhase(list, createRng(11), 'euro', DATES)).toEqual(once);
    expect(drawLeaguePhase(list, createRng(12), 'euro', DATES)).not.toEqual(once);
  });

  it('туров нужно ровно восемь', () => {
    expect(() => drawLeaguePhase(entrants(16), createRng(1), 'euro', DATES.slice(1))).toThrow(/8 дат/);
  });
});

describe('таблица этапа лиги', () => {
  it('одна общая таблица всех участников', () => {
    const list = entrants(16);
    const played = drawLeaguePhase(list, createRng(3), 'euro', DATES).map((fixture) => ({
      ...fixture,
      result: { homeGoals: 1, awayGoals: 0 },
    }));
    const table = leaguePhaseTable(
      list.map((club) => ({ id: club.clubId, name: club.clubId })),
      played,
    );
    expect(table).toHaveLength(16);
    // Хозяева всегда выигрывают: у каждого 4 победы дома и 4 поражения в гостях.
    expect(table.every((row) => row.played === 8 && row.points === 12)).toBe(true);
  });
});
