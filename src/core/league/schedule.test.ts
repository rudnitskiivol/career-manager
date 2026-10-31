import { describe, expect, it } from 'vitest';
import { createRng } from '../random/rng.ts';
import type { ClubId, Fixture } from '../model/types.ts';
import { fixturesOfRound, generateSchedule, roundCount } from './schedule.ts';

const clubIds = (count: number): ClubId[] =>
  Array.from({ length: count }, (_, index) => `c${String(index + 1).padStart(2, '0')}`);

const build = (count: number, seed: number): Fixture[] =>
  generateSchedule(clubIds(count), createRng(seed), 1, 'test');

describe('generateSchedule', () => {
  it('детерминирован по seed', () => {
    expect(build(20, 42)).toEqual(build(20, 42));
    expect(build(20, 42)).not.toEqual(build(20, 43));
  });

  it('для 20 клубов даёт 38 туров по 10 матчей', () => {
    const fixtures = build(20, 7);
    expect(roundCount(20)).toBe(38);
    expect(fixtures).toHaveLength(380);
    for (let round = 1; round <= 38; round += 1) {
      expect(fixturesOfRound(fixtures, round), `тур ${round}`).toHaveLength(10);
    }
  });

  it('в каждом туре клуб играет не более одного матча', () => {
    const fixtures = build(20, 11);
    for (let round = 1; round <= 38; round += 1) {
      const involved = fixturesOfRound(fixtures, round).flatMap((fixture) => [
        fixture.homeId,
        fixture.awayId,
      ]);
      expect(new Set(involved).size, `тур ${round}`).toBe(involved.length);
      expect(involved).toHaveLength(20);
    }
  });

  it('каждая пара встречается дважды: по разу дома и в гостях', () => {
    for (const count of [4, 8, 20]) {
      const fixtures = build(count, 3);
      const pairs = new Map<string, number>();
      for (const fixture of fixtures) {
        const key = `${fixture.homeId}>${fixture.awayId}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
      expect(pairs.size).toBe(count * (count - 1));
      for (const [key, played] of pairs) {
        expect(played, key).toBe(1);
      }
    }
  });

  it('у каждого клуба поровну домашних и гостевых матчей', () => {
    const count = 20;
    const fixtures = build(count, 555);
    for (const id of clubIds(count)) {
      const home = fixtures.filter((fixture) => fixture.homeId === id).length;
      const away = fixtures.filter((fixture) => fixture.awayId === id).length;
      expect(home, id).toBe(count - 1);
      expect(away, id).toBe(count - 1);
    }
  });

  it('не даёт длинных серий матчей на одном поле', () => {
    const fixtures = build(20, 99);
    for (const id of clubIds(20)) {
      const ownGames = fixtures
        .filter((fixture) => fixture.homeId === id || fixture.awayId === id)
        .sort((a, b) => a.round - b.round);
      let streak = 1;
      let longest = 1;
      for (let i = 1; i < ownGames.length; i += 1) {
        const previousHome = ownGames[i - 1]?.homeId === id;
        const currentHome = ownGames[i]?.homeId === id;
        streak = previousHome === currentHome ? streak + 1 : 1;
        longest = Math.max(longest, streak);
      }
      expect(longest, id).toBeLessThanOrEqual(3);
    }
  });

  it('уникальные идентификаторы матчей', () => {
    const fixtures = build(20, 2024);
    expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(fixtures.length);
  });

  it('отвергает нечётное число клубов и повторы', () => {
    expect(() => generateSchedule(clubIds(19), createRng(1), 1, 'test')).toThrow(/чётного/);
    expect(() => generateSchedule(['a', 'a', 'b', 'b'], createRng(1), 1, 'test')).toThrow(/уникальными/);
  });
});
