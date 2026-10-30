import { describe, expect, it } from 'vitest';
import type { MatchReport } from '../match/minutes.ts';
import type { PlayerSeasonStats } from './stats.ts';
import { averageRating, mergePlayerStats, statsOfPlayer, topScorers } from './stats.ts';

function report(
  rows: readonly {
    id: string;
    club: string;
    minutes?: number;
    shots?: number;
    goals?: number;
    assists?: number;
  }[],
): MatchReport {
  return {
    result: { homeGoals: 0, awayGoals: 0 },
    events: [],
    players: rows.map((row) => ({
      playerId: row.id,
      clubId: row.club,
      minutes: row.minutes ?? 90,
      shots: row.shots ?? 0,
      goals: row.goals ?? 0,
      assists: row.assists ?? 0,
    })),
    homeShots: 0,
    awayShots: 0,
    homePossession: 50,
  };
}

describe('mergePlayerStats', () => {
  it('складывает матчи и показатели одного игрока', () => {
    const first = mergePlayerStats([], [report([{ id: 'p1', club: 'c1', goals: 1, shots: 3 }])]);
    const second = mergePlayerStats(first, [
      report([{ id: 'p1', club: 'c1', goals: 2, shots: 4, assists: 1 }]),
    ]);
    expect(second).toEqual([
      {
        playerId: 'p1',
        clubId: 'c1',
        matches: 2,
        minutes: 180,
        shots: 7,
        goals: 3,
        assists: 1,
        ratingTotal: 0,
        ratedMatches: 0,
      },
    ]);
  });

  it('копит оценки и считает среднюю только по оценённым матчам', () => {
    const one = report([{ id: 'p1', club: 'c1' }]);
    const rating = (value: number) => [
      { playerId: 'p1', clubId: 'c1', minutes: 90, goals: 0, assists: 0, rating: value },
    ];
    const merged = mergePlayerStats(
      mergePlayerStats(mergePlayerStats([], [one]), [one], rating(70)),
      [one],
      rating(75),
    );
    expect(merged[0]).toMatchObject({ matches: 3, ratingTotal: 145, ratedMatches: 2 });
    expect(averageRating(merged[0] as PlayerSeasonStats)).toBe(72);
    expect(averageRating(mergePlayerStats([], [one])[0] as PlayerSeasonStats)).toBeUndefined();
  });

  it('не меняет переданную статистику', () => {
    const before = mergePlayerStats([], [report([{ id: 'p1', club: 'c1' }])]);
    const copy = structuredClone(before);
    mergePlayerStats(before, [report([{ id: 'p1', club: 'c1' }])]);
    expect(before).toEqual(copy);
  });

  it('порядок записей не зависит от порядка матчей', () => {
    const a = report([{ id: 'p2', club: 'c1' }]);
    const b = report([{ id: 'p1', club: 'c1' }]);
    expect(mergePlayerStats([], [a, b])).toEqual(mergePlayerStats([], [b, a]));
    expect(mergePlayerStats([], [a, b]).map((row) => row.playerId)).toEqual(['p1', 'p2']);
  });
});

describe('topScorers', () => {
  const stats = mergePlayerStats(
    [],
    [
      report([
        { id: 'p1', club: 'c1', goals: 5 },
        { id: 'p2', club: 'c1', goals: 5, assists: 2 },
        { id: 'p3', club: 'c2', goals: 9 },
        { id: 'p4', club: 'c2' },
      ]),
    ],
  );

  it('сортирует по голам, затем по ассистам', () => {
    expect(topScorers(stats, 3).map((row) => row.playerId)).toEqual(['p3', 'p2', 'p1']);
  });

  it('игроки без голов не попадают в список, лимит соблюдается', () => {
    expect(topScorers(stats, 10)).toHaveLength(3);
    expect(topScorers(stats, 1).map((row) => row.playerId)).toEqual(['p3']);
  });
});

describe('statsOfPlayer', () => {
  it('находит игрока и возвращает undefined для незаигранного', () => {
    const stats = mergePlayerStats([], [report([{ id: 'p1', club: 'c1', goals: 1 }])]);
    expect(statsOfPlayer(stats, 'p1')?.goals).toBe(1);
    expect(statsOfPlayer(stats, 'p9')).toBeUndefined();
  });
});
