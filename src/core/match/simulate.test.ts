import { describe, expect, it } from 'vitest';
import { BASE_XG_AWAY_100, BASE_XG_HOME_100, BASE_XG_NEUTRAL_100, expectedGoals } from './simulate.ts';

describe('expectedGoals', () => {
  it('при равных командах даёт преимущество хозяевам и держится базы', () => {
    const equal = { attack: 70, midfield: 70, defence: 70 };
    const xg = expectedGoals(equal, equal);
    expect(xg.home100).toBeGreaterThan(xg.away100);
    expect(Math.abs(xg.home100 - BASE_XG_HOME_100)).toBeLessThan(BASE_XG_HOME_100 / 10);
    expect(Math.abs(xg.away100 - BASE_XG_AWAY_100)).toBeLessThan(BASE_XG_AWAY_100 / 10);
  });

  it('сильная атака повышает xG, сильная оборона соперника понижает', () => {
    const base = { attack: 70, midfield: 70, defence: 70 };
    const strongAttack = { ...base, attack: 80 };
    const strongDefence = { ...base, defence: 80 };
    expect(expectedGoals(strongAttack, base).home100).toBeGreaterThan(BASE_XG_HOME_100);
    expect(expectedGoals(base, strongDefence).home100).toBeLessThan(BASE_XG_HOME_100);
    expect(expectedGoals(base, strongAttack).away100).toBeGreaterThan(BASE_XG_AWAY_100);
  });

  it('разрыв в классе ограничен: xG остаётся правдоподобным', () => {
    const top = { attack: 99, midfield: 99, defence: 99 };
    const weak = { attack: 1, midfield: 1, defence: 1 };
    const xg = expectedGoals(top, weak);
    expect(xg.home100).toBeLessThanOrEqual(Math.trunc((BASE_XG_HOME_100 * 160) / 100));
    expect(xg.away100).toBeGreaterThanOrEqual(Math.trunc((BASE_XG_AWAY_100 * 40) / 100));
  });
});

describe('нейтральное поле', () => {
  it('равные команды получают поровну, сумма xG почти та же', () => {
    const even = { attack: 70, midfield: 70, defence: 72 };
    const xg = expectedGoals(even, even, true);
    expect(xg.home100).toBe(xg.away100);
    expect(xg.home100).toBe(BASE_XG_NEUTRAL_100);
    expect(Math.abs(xg.home100 * 2 - (BASE_XG_HOME_100 + BASE_XG_AWAY_100))).toBeLessThanOrEqual(1);
  });
});
