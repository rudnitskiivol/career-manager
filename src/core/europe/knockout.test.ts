import { describe, expect, it } from 'vitest';
import type { ClubId, Fixture } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { createRng } from '../random/rng.ts';
import type { EuroCup, EuroDates, KnockoutStage } from './knockout.ts';
import {
  advanceEuroCup,
  createEuroCup,
  euroAlive,
  euroFormat,
  isDecidingLeg,
  stageTies,
  tieLegs,
  tieWinner,
} from './knockout.ts';
import type { EuroEntrant } from './leaguePhase.ts';

const DATES: EuroDates = {
  league: [10, 20, 30, 40, 50, 60, 70, 80],
  knockout: { playoff: [100, 107], last16: [120, 127], quarter: [140, 147], semi: [160, 167], final: [180] },
};

function entrants(size: number): EuroEntrant[] {
  return Array.from({ length: size }, (_, index) => ({ clubId: `c${index}`, countryId: `k${index % 6}` }));
}

/**
 * Доигрывает турнир случайными счетами: день за днём, ничья по сумме в
 * решающем матче — пенальти. Возвращает турнир и число шагов.
 */
function playOut(start: EuroCup, rng: Rng): EuroCup {
  let cup = start;
  for (let step = 0; step < 100 && cup.winnerId === undefined; step += 1) {
    const day = Math.min(...cup.fixtures.filter((one) => one.result === undefined).map((one) => one.date));
    const played: Fixture[] = cup.fixtures.map((fixture) =>
      fixture.date === day && fixture.result === undefined
        ? { ...fixture, result: { homeGoals: rng.nextInt(0, 3), awayGoals: rng.nextInt(0, 3) } }
        : fixture,
    );
    const resolved = { ...cup, fixtures: played };
    cup = advanceEuroCup({
      ...resolved,
      fixtures: played.map((fixture) => {
        if (fixture.date !== day || !isDecidingLeg(resolved, fixture)) {
          return fixture;
        }
        const legs = tieLegs(resolved, fixture);
        if (tieWinner(legs) !== undefined) {
          return fixture;
        }
        const home = rng.nextInt(0, 1) === 0;
        return { ...fixture, penalties: { home: home ? 5 : 4, away: home ? 4 : 5 } };
      }),
    });
  }
  return cup;
}

const stageSizes = (cup: EuroCup): Partial<Record<KnockoutStage, number>> =>
  Object.fromEntries(
    (['playoff', 'last16', 'quarter', 'semi', 'final'] as const)
      .map((stage) => [stage, stageTies(cup, stage).length] as const)
      .filter(([, count]) => count > 0),
  );

describe('формат еврокубка', () => {
  it('36 клубов: 1–8 в 1/8 финала, 9–24 в стыки, 25–36 выбывают', () => {
    expect(euroFormat(36)).toEqual({ leaguePhase: true, direct: 8, playoff: 16, bracket: 16 });
    expect(euroFormat(32)).toEqual({ leaguePhase: true, direct: 8, playoff: 16, bracket: 16 });
  });

  it('сжатый этап лиги: сетка из 8, пороги масштабируются', () => {
    for (const size of [16, 20, 24, 28]) {
      expect(euroFormat(size)).toEqual({ leaguePhase: true, direct: 4, playoff: 8, bracket: 8 });
    }
  });

  it('меньше 16 — только выбывание, лишние играют квалификацию', () => {
    expect(euroFormat(12)).toEqual({ leaguePhase: false, direct: 4, playoff: 8, bracket: 8 });
    expect(euroFormat(8)).toEqual({ leaguePhase: false, direct: 8, playoff: 0, bracket: 8 });
    expect(euroFormat(2)).toEqual({ leaguePhase: false, direct: 2, playoff: 0, bracket: 2 });
    expect(() => euroFormat(1)).toThrow(/хотя бы 2/);
  });
});

describe('турнир доигрывается', () => {
  const expected: Record<number, Partial<Record<KnockoutStage, number>>> = {
    36: { playoff: 8, last16: 8, quarter: 4, semi: 2, final: 1 },
    24: { playoff: 4, quarter: 4, semi: 2, final: 1 },
    16: { playoff: 4, quarter: 4, semi: 2, final: 1 },
    12: { playoff: 4, quarter: 4, semi: 2, final: 1 },
    10: { playoff: 2, quarter: 4, semi: 2, final: 1 },
    5: { playoff: 1, semi: 2, final: 1 },
    2: { final: 1 },
  };

  for (const [size, stages] of Object.entries(expected)) {
    it(`${size} клубов: стадии по формату, у каждой пары победитель`, () => {
      for (const seed of [1, 2, 3]) {
        const cup = playOut(createEuroCup('euro', entrants(Number(size)), createRng(seed), DATES), createRng(seed + 50));
        expect(cup.winnerId, `seed ${seed}`).toBeDefined();
        expect(stageSizes(cup)).toEqual(stages);
        expect(euroAlive(cup)).toEqual([cup.winnerId]);
        for (const fixture of cup.fixtures) {
          expect(fixture.result).toBeDefined();
        }
      }
    });
  }
});

describe('посев и правила пар', () => {
  const cup = playOut(createEuroCup('euro', entrants(36), createRng(7), DATES), createRng(70));
  const seeds = cup.seeds as ClubId[];
  const rank = new Map(seeds.map((id, index) => [id, index]));

  it('в стыках места 9–24: девятый с двадцать четвёртым, ответный — у посеянного выше', () => {
    const ties = stageTies(cup, 'playoff');
    const clubs = new Set(ties.flatMap((legs) => [legs[0]!.homeId, legs[0]!.awayId]));
    expect(clubs).toEqual(new Set(seeds.slice(8, 24)));
    expect(new Set([ties[0]![0]!.homeId, ties[0]![0]!.awayId])).toEqual(new Set([seeds[8], seeds[23]]));
    for (const legs of ties) {
      const [first, second] = legs as [Fixture, Fixture];
      expect(first.homeId).toBe(second.awayId);
      expect(rank.get(second.homeId)!).toBeLessThan(rank.get(second.awayId)!);
      expect(second.date).toBeGreaterThan(first.date);
    }
  });

  it('первые восемь — в 1/8 финала; лучший получает победителя самой слабой пары стыков', () => {
    const last16 = stageTies(cup, 'last16');
    const direct = new Set(seeds.slice(0, 8));
    expect(last16.every((legs) => direct.has(legs[1]!.homeId))).toBe(true);
    const weakest = stageTies(cup, 'playoff')[7]!;
    expect(new Set([last16[0]![1]!.homeId, last16[0]![1]!.awayId])).toEqual(new Set([seeds[0], tieWinner(weakest)]));
  });

  it('финал — один матч на нейтральном поле', () => {
    const [final] = stageTies(cup, 'final');
    expect(final).toHaveLength(1);
    expect(final![0]!.neutral).toBe(true);
    expect(final![0]!.date).toBe(180);
  });

  it('ничья по сумме решается пенальти в ответном матче', () => {
    const legs: Fixture[] = [
      { id: 'a', competitionId: 'euro/semi', round: 1, date: 1, homeId: 'x', awayId: 'y', result: { homeGoals: 2, awayGoals: 1 } },
      { id: 'b', competitionId: 'euro/semi', round: 2, date: 8, homeId: 'y', awayId: 'x', result: { homeGoals: 1, awayGoals: 0 } },
    ];
    expect(tieWinner(legs)).toBeUndefined();
    expect(tieWinner([legs[0]!, { ...legs[1]!, penalties: { home: 3, away: 4 } }])).toBe('x');
    expect(tieWinner([legs[0]!, { ...legs[1]!, result: { homeGoals: 3, awayGoals: 0 } }])).toBe('y');
  });

  it('до конца этапа лиги посева нет, все участники в турнире', () => {
    const fresh = createEuroCup('euro', entrants(36), createRng(7), DATES);
    expect(fresh.seeds).toBeUndefined();
    expect(advanceEuroCup(fresh)).toBe(fresh);
    expect(euroAlive(fresh)).toHaveLength(36);
  });

  it('детерминирован по seed', () => {
    expect(playOut(createEuroCup('euro', entrants(36), createRng(7), DATES), createRng(70))).toEqual(cup);
  });
});
