import { describe, expect, it } from 'vitest';
import type { ClubId, Fixture } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { settleCareer, startCareer } from '../career/job.ts';
import { generateLeague } from '../model/generate.ts';
import { willJoin } from '../transfer/value.ts';
import { twoCountryDataset, twoCountryWorld } from '../world/testing.ts';
import { clubPrestige } from '../world/world.ts';
import type { EuroCup } from './knockout.ts';
import {
  dayEarnings,
  entryEarnings,
  EURO_PRIZES,
  EURO_REPUTATION_CAP,
  euroReputation,
  europeGoal,
  europeGoalMet,
  payEarnings,
} from './rewards.ts';
import type { EuropeState } from './season.ts';

const NO_DATES = { league: [], knockout: { playoff: [], last16: [], quarter: [], semi: [], final: [] } };

function match(id: string, competitionId: string, round: number, homeId: ClubId, awayId: ClubId, score?: [number, number]): Fixture {
  return {
    id,
    competitionId,
    round,
    date: round,
    homeId,
    awayId,
    ...(score === undefined ? {} : { result: { homeGoals: score[0], awayGoals: score[1] } }),
    ...(competitionId.endsWith('/final') ? { neutral: true as const } : {}),
  };
}

/** Кубок на 4 клуба без этапа лиги: полуфиналы a–d и b–c, финал a–b. */
function fourClubCup(): EuroCup {
  const entrants = ['a', 'b', 'c', 'd'].map((clubId) => ({ clubId, countryId: clubId === 'a' ? 'x' : 'y' }));
  return {
    id: 'euro:main',
    entrants,
    dates: NO_DATES,
    seeds: ['a', 'b', 'c', 'd'],
    fixtures: [
      match('s1', 'euro:main/semi', 1, 'd', 'a', [0, 1]),
      match('s2', 'euro:main/semi', 2, 'a', 'd', [1, 1]),
      match('s3', 'euro:main/semi', 1, 'c', 'b', [2, 0]),
      match('s4', 'euro:main/semi', 2, 'b', 'c', [3, 0]),
      match('f', 'euro:main/final', 1, 'a', 'b', [2, 1]),
    ],
    winnerId: 'a',
  };
}

describe('призовые', () => {
  it('за выход — всем участникам, второй кубок платит меньше', () => {
    const cup = fourClubCup();
    expect(entryEarnings('main', cup).get('a')).toBe(EURO_PRIZES.main.entry);
    expect(entryEarnings('second', cup).get('a')).toBe(EURO_PRIZES.second.entry);
    expect(EURO_PRIZES.second.entry).toBeLessThan(EURO_PRIZES.main.entry);
  });

  it('за день: победа, ничья, новая стадия и титул', () => {
    const unplayed = (fixture: Fixture): Fixture => {
      const copy = { ...fixture };
      delete copy.result;
      return copy;
    };
    const undecided = (cup: EuroCup): EuroCup => {
      const copy = { ...cup };
      delete copy.winnerId;
      return copy;
    };
    const without = (cup: EuroCup, ids: readonly string[]): EuroCup => ({
      ...cup,
      fixtures: cup.fixtures.map((fixture) => (ids.includes(fixture.id) ? unplayed(fixture) : fixture)),
    });
    const done = fourClubCup();
    const prizes = EURO_PRIZES.main;
    // День ответного полуфинала: b выигрывает, a и b выходят в финал.
    const semiBefore = undecided({ ...without(done, ['s4', 'f']), fixtures: without(done, ['s4']).fixtures.filter((one) => one.id !== 'f') });
    const semi = dayEarnings('main', semiBefore, undecided(without(done, ['f'])));
    expect(semi.get('b')).toBe(prizes.win + prizes.stage.final);
    expect(semi.get('a')).toBe(prizes.stage.final);
    expect(semi.has('c')).toBe(false);
    // День финала: победа и титул.
    const final = dayEarnings('main', undecided(without(done, ['f'])), done);
    expect(final.get('a')).toBe(prizes.win + prizes.title);
    expect(final.has('b')).toBe(false);
  });

  it('начисляются в трансферный бюджет', () => {
    const world = twoCountryWorld(1);
    const club = world.clubs[0]!;
    const paid = payEarnings(world, new Map([[club.id, 1_000_000]]));
    expect(paid.clubs[0]!.budget.transfer).toBe(club.budget.transfer + 1_000_000);
    expect(paid.clubs[1]).toBe(world.clubs[1]);
  });
});

describe('репутация за еврокубки', () => {
  it('две выигранные пары и титул — плюс, сразу выбывший — минус', () => {
    const cup = fourClubCup();
    const clubs = generateLeague(twoCountryDataset, 1).clubs.slice(0, 4).map((club, index) => ({
      ...club,
      id: ['a', 'b', 'c', 'd'][index] as string,
      reputation: 70,
    }));
    const shift = euroReputation({ main: cup, coefficients: [] }, clubs);
    expect(shift.get('a')).toBe(2);
    expect(shift.get('c')).toBe(-1);
    expect(shift.get('d')).toBe(-1);
    expect(shift.has('b')).toBe(false);
    const famous = clubs.map((club) => ({ ...club, reputation: EURO_REPUTATION_CAP }));
    expect(euroReputation({ main: cup, coefficients: [] }, famous).has('a')).toBe(false);
  });
});

describe('задача совета в еврокубке', () => {
  const entrants = Array.from({ length: 36 }, (_, index) => ({ clubId: `c${index}`, countryId: 'x' }));
  const cup: EuroCup = { id: 'euro:main', entrants, dates: NO_DATES, fixtures: [] };
  const europe: EuropeState = { main: cup, second: { ...cup, id: 'euro:second' }, coefficients: [] };

  it('фавориту — 1/4, верхней половине — стыки, остальным — ничего', () => {
    expect(europeGoal({ main: cup, coefficients: [] }, 'c0')).toBe('quarter');
    expect(europeGoal({ main: cup, coefficients: [] }, 'c12')).toBe('playoff');
    expect(europeGoal({ main: cup, coefficients: [] }, 'c30')).toBeUndefined();
    expect(europeGoal({ second: { ...cup, id: 'euro:second' }, coefficients: [] }, 'c12')).toBeUndefined();
    expect(europeGoal(undefined, 'c0')).toBeUndefined();
    expect(europeGoalMet(europe, 'c0', 'playoff')).toBe(false);
  });

  it('провал в еврокубке проваливает задачу сезона и снимает доверие', () => {
    const world = twoCountryWorld(1);
    const clubId = world.countries[0]!.divisions[0]!.clubIds[0]!;
    const career = startCareer(world, clubId);
    const place = career.objective.targetPlace;
    const plain = settleCareer(career, world, place, 2, createRng(1));
    const failed = settleCareer(career, world, place, 2, createRng(1), undefined, false);
    const met = settleCareer(career, world, place, 2, createRng(1), undefined, true);
    expect(plain.events.at(-1)?.kind).toBe('objective-met');
    expect(failed.events.some((event) => event.kind === 'objective-failed')).toBe(true);
    expect(failed.trust).toBeLessThan(plain.trust);
    expect(met.trust).toBeGreaterThan(plain.trust);
  });
});

describe('переходы между странами', () => {
  const world = twoCountryWorld(1);
  const home = world.countries[0]!.divisions[0]!.clubIds;
  const abroad = world.countries[1]!.divisions[1]!.clubIds;
  const byId = new Map(world.clubs.map((club) => [club.id, club]));

  it('вес клуба учитывает силу страны, в мире из одной страны — это репутация', () => {
    // Заграница слабее на 20 пунктов: её клубы теряют 5, клубы сильной страны — получают 5.
    const foreign = new Set(world.countries[1]!.divisions.flatMap((division) => division.clubIds));
    const uneven = {
      ...world,
      clubs: world.clubs.map((club) => (foreign.has(club.id) ? { ...club, reputation: club.reputation - 20 } : club)),
    };
    const strong = uneven.clubs.find((club) => club.id === home[0])!;
    const weak = uneven.clubs.find((club) => club.id === abroad[0])!;
    const shift = clubPrestige(uneven, strong.id) - strong.reputation;
    expect(shift).toBeGreaterThanOrEqual(5);
    expect(clubPrestige(uneven, weak.id) - weak.reputation).toBe(-shift);
    const byIdStrong = byId.get(home[0]!)!;
    const members = new Set(world.countries[0]!.divisions.flatMap((division) => division.clubIds));
    const single = { ...world, countries: [world.countries[0]!], clubs: world.clubs.filter((club) => members.has(club.id)) };
    expect(clubPrestige(single, byIdStrong.id)).toBe(byIdStrong.reputation);
  });

  it('звезда сильного клуба не едет в слабый клуб другой страны, молодой — в аренду едет', () => {
    const seller = byId.get(home[0]!)!;
    const buyer = byId.get(abroad.at(-1)!)!;
    expect(clubPrestige(world, buyer.id) + 10).toBeLessThan(clubPrestige(world, seller.id));
    const star = { ...seller.squad[0]!, age: 28 };
    const young = { ...seller.squad[0]!, age: 20 };
    expect(willJoin(world, seller, buyer, star, 'buy')).toBe(false);
    expect(willJoin(world, seller, buyer, young, 'loan')).toBe(true);
    expect(willJoin(world, buyer, seller, star, 'buy')).toBe(true);
  });
});
