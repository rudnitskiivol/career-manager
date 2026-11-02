import { describe, expect, it } from 'vitest';
import type { Fixture } from '../model/types.ts';
import { twoCountryWorld } from '../world/testing.ts';
import type { EuroCup } from './knockout.ts';
import {
  clubEuroPoints,
  coefficientTotal,
  countryRanking,
  euroEntrants,
  euroQuotas,
  nextCoefficients,
} from './places.ts';

describe('путёвки', () => {
  it('6 стран по 20 клубов: по 36 в каждом кубке, верхняя треть получает больше', () => {
    const quotas = euroQuotas([20, 20, 20, 20, 20, 20]);
    expect(quotas.main).toEqual([7, 7, 6, 6, 5, 5]);
    expect(quotas.second).toEqual([5, 5, 6, 6, 7, 7]);
  });

  it('потолки стран: в главный не больше 35% высшего дивизиона, в оба — 60%', () => {
    const quotas = euroQuotas([20, 12]);
    expect(quotas.main).toEqual([7, 4]);
    expect(quotas.second).toEqual([5, 3]);
  });

  it('этап лиги — кратно 4: лишние путёвки снимаются с конца рейтинга', () => {
    const quotas = euroQuotas([20, 20, 18]);
    const total = quotas.main.reduce((sum, quota) => sum + quota, 0);
    expect(total % 4).toBe(0);
    expect(total).toBeGreaterThanOrEqual(16);
    expect(quotas.main[0]).toBeGreaterThanOrEqual(quotas.main[2]!);
  });

  it('обладатель без места по таблице вытесняет последнюю путёвку с конца рейтинга', () => {
    const world = twoCountryWorld(5);
    const ranking = countryRanking(world, []);
    const standings = new Map(world.countries.map((country) => [country.id, country.divisions[0]!.clubIds]));
    const holder = world.countries[0]!.divisions[1]!.clubIds[0]!;
    const quotas = euroQuotas([20, 12]);
    const plain = euroEntrants(world, ranking, quotas, standings);
    const held = euroEntrants(world, ranking, quotas, standings, holder);
    expect(held.main).toHaveLength(plain.main.length);
    expect(held.second).toHaveLength(plain.second.length);
    expect(held.main[0]!.clubId).toBe(holder);
    const bumped = plain.main.find((entrant) => !held.main.some((one) => one.clubId === entrant.clubId))!;
    expect(held.second.some((entrant) => entrant.clubId === bumped.clubId)).toBe(true);
  });
});

describe('коэффициенты', () => {
  const fixture = (homeId: string, awayId: string, homeGoals: number, awayGoals: number, competitionId = 'euro'): Fixture => ({
    id: `${homeId}-${awayId}`,
    competitionId,
    round: 1,
    date: 1,
    homeId,
    awayId,
    result: { homeGoals, awayGoals },
  });

  it('победа 2, ничья 1, стадия сетки и титул — по 1, в тысячных', () => {
    const cup: EuroCup = {
      id: 'euro',
      entrants: [
        { clubId: 'a', countryId: 'x' },
        { clubId: 'b', countryId: 'y' },
      ],
      dates: { league: [], knockout: { playoff: [], last16: [], quarter: [], semi: [], final: [] } },
      fixtures: [fixture('a', 'b', 1, 1), fixture('a', 'b', 2, 0, 'euro/final')],
      winnerId: 'a',
    };
    expect(clubEuroPoints(cup)).toEqual(new Map([
      ['a', 1000 + 2000 + 1000 + 1000],
      ['b', 1000 + 1000],
    ]));
  });

  it('очки страны — среднее на клуб, в истории не больше пяти сезонов', () => {
    const world = twoCountryWorld(5);
    const cup: EuroCup = {
      id: 'euro',
      entrants: [
        { clubId: 't1c1', countryId: 'land' },
        { clubId: 't1c2', countryId: 'land' },
        { clubId: 'a1c1', countryId: 'abroad' },
      ],
      dates: { league: [], knockout: { playoff: [], last16: [], quarter: [], semi: [], final: [] } },
      fixtures: [fixture('t1c1', 'a1c1', 3, 0)],
    };
    let coefficients = nextCoefficients(world, [], [cup]);
    expect(coefficients).toEqual([
      { countryId: 'land', seasons: [1000] },
      { countryId: 'abroad', seasons: [0] },
    ]);
    for (let season = 0; season < 6; season += 1) {
      coefficients = nextCoefficients(world, coefficients, [cup]);
    }
    expect(coefficients[0]!.seasons).toHaveLength(5);
    expect(coefficientTotal(coefficients[0])).toBe(5000);
    expect(countryRanking(world, coefficients).map((country) => country.id)).toEqual(['land', 'abroad']);
    const flipped = coefficients.map((one) => ({ ...one, seasons: one.countryId === 'abroad' ? [9000] : one.seasons }));
    expect(countryRanking(world, flipped).map((country) => country.id)).toEqual(['abroad', 'land']);
  });
});
