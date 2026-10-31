import { describe, expect, it } from 'vitest';
import type { Fixture } from '../model/types.ts';
import { computeTable, POINTS_PER_DRAW, POINTS_PER_WIN, tablePosition } from './table.ts';

const clubs = [
  { id: 'alfa', name: 'Alfa' },
  { id: 'beta', name: 'Beta' },
  { id: 'gamma', name: 'Gamma' },
  { id: 'delta', name: 'Delta' },
];

const match = (
  round: number,
  homeId: string,
  awayId: string,
  homeGoals?: number,
  awayGoals?: number,
): Fixture => ({
  id: `${round}-${homeId}-${awayId}`,
  competitionId: 'test',
  round,
  date: round * 7,
  homeId,
  awayId,
  ...(homeGoals === undefined || awayGoals === undefined
    ? {}
    : { result: { homeGoals, awayGoals } }),
});

describe('computeTable', () => {
  it('считает победы, ничьи и поражения', () => {
    const table = computeTable(clubs, [
      match(1, 'alfa', 'beta', 2, 0),
      match(1, 'gamma', 'delta', 1, 1),
    ]);
    const rows = new Map(table.map((row) => [row.clubId, row]));
    expect(rows.get('alfa')).toMatchObject({
      played: 1,
      won: 1,
      drawn: 0,
      lost: 0,
      goalsFor: 2,
      goalsAgainst: 0,
      goalDifference: 2,
      points: POINTS_PER_WIN,
    });
    expect(rows.get('beta')).toMatchObject({ lost: 1, goalDifference: -2, points: 0 });
    expect(rows.get('gamma')).toMatchObject({ drawn: 1, points: POINTS_PER_DRAW });
  });

  it('игнорирует несыгранные матчи, но оставляет клубы в таблице', () => {
    const table = computeTable(clubs, [match(1, 'alfa', 'beta'), match(1, 'gamma', 'delta', 3, 0)]);
    expect(table).toHaveLength(4);
    expect(table.filter((row) => row.played === 0)).toHaveLength(2);
    expect(tablePosition(table, 'gamma')).toBe(1);
  });

  it('сортирует по очкам, затем по разнице и забитым', () => {
    const table = computeTable(clubs, [
      // alfa: 3 очка, +1; beta: 3 очка, +3; gamma: 3 очка, +1 и меньше забитых; delta: 0.
      match(1, 'beta', 'delta', 3, 0),
      match(2, 'alfa', 'delta', 4, 3),
      match(3, 'gamma', 'delta', 2, 1),
    ]);
    expect(table.map((row) => row.clubId)).toEqual(['beta', 'alfa', 'gamma', 'delta']);
  });

  it('при полном равенстве упорядочивает по алфавиту', () => {
    const table = computeTable(clubs, [match(1, 'gamma', 'beta', 1, 1), match(2, 'delta', 'alfa', 1, 1)]);
    expect(table.map((row) => row.clubId)).toEqual(['alfa', 'beta', 'delta', 'gamma']);
  });

  it('сумма очков сходится с числом сыгранных матчей', () => {
    const fixtures = [
      match(1, 'alfa', 'beta', 1, 0),
      match(1, 'gamma', 'delta', 2, 2),
      match(2, 'beta', 'gamma', 0, 3),
    ];
    const table = computeTable(clubs, fixtures);
    const points = table.reduce((sum, row) => sum + row.points, 0);
    const played = table.reduce((sum, row) => sum + row.played, 0);
    expect(played).toBe(fixtures.length * 2);
    // Две победы по 3 очка и одна ничья на 2 очка.
    expect(points).toBe(2 * POINTS_PER_WIN + 2 * POINTS_PER_DRAW);
    expect(table.reduce((sum, row) => sum + row.goalDifference, 0)).toBe(0);
  });

  it('отвергает матч с клубом вне лиги', () => {
    expect(() => computeTable(clubs, [match(1, 'alfa', 'omega', 1, 0)])).toThrow(/вне лиги/);
    expect(() => tablePosition([], 'alfa')).toThrow(/отсутствует/);
  });
});
