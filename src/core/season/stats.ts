/**
 * Статистика игроков за сезон: накапливается из отчётов о матчах.
 * Порядок записей фиксирован (по id игрока), чтобы сейв и сравнение состояний
 * не зависели от порядка обхода матчей.
 */
import type { ClubId, PlayerId, PlayerRating } from '../model/types.ts';
import type { MatchReport, PlayerMatchStats } from '../match/minutes.ts';

export interface PlayerSeasonStats {
  readonly playerId: PlayerId;
  readonly clubId: ClubId;
  readonly matches: number;
  readonly minutes: number;
  readonly shots: number;
  readonly goals: number;
  readonly assists: number;
  /** Сумма оценок за матчи (в десятых); средняя — `averageRating`. */
  readonly ratingTotal: number;
  /** Матчей с оценкой: в сейвах до оценок их меньше, чем `matches`. */
  readonly ratedMatches: number;
}

function add(
  current: PlayerSeasonStats | undefined,
  one: PlayerMatchStats,
  rating: number | undefined,
): PlayerSeasonStats {
  const rated = rating === undefined ? 0 : 1;
  return {
    playerId: one.playerId,
    clubId: current?.clubId ?? one.clubId,
    matches: (current?.matches ?? 0) + 1,
    minutes: (current?.minutes ?? 0) + one.minutes,
    shots: (current?.shots ?? 0) + one.shots,
    goals: (current?.goals ?? 0) + one.goals,
    assists: (current?.assists ?? 0) + one.assists,
    ratingTotal: (current?.ratingTotal ?? 0) + (rating ?? 0),
    ratedMatches: (current?.ratedMatches ?? 0) + rated,
  };
}

/** Средняя оценка за сезон в десятых; без оценённых матчей — undefined. */
export function averageRating(row: PlayerSeasonStats): number | undefined {
  return row.ratedMatches === 0 ? undefined : Math.trunc(row.ratingTotal / row.ratedMatches);
}

/** Добавляет отчёты о матчах к накопленной статистике; вход не меняется. */
export function mergePlayerStats(
  stats: readonly PlayerSeasonStats[],
  reports: readonly MatchReport[],
  ratings: readonly PlayerRating[] = [],
): PlayerSeasonStats[] {
  const byPlayer = new Map<PlayerId, PlayerSeasonStats>(stats.map((row) => [row.playerId, row]));
  const ratingOf = new Map(ratings.map((one) => [one.playerId, one.rating]));
  for (const report of reports) {
    for (const one of report.players) {
      byPlayer.set(one.playerId, add(byPlayer.get(one.playerId), one, ratingOf.get(one.playerId)));
    }
  }
  return [...byPlayer.values()].sort((a, b) => (a.playerId < b.playerId ? -1 : 1));
}

/** Бомбардиры: голы, затем ассисты, затем меньше минут, затем id. */
export function topScorers(
  stats: readonly PlayerSeasonStats[],
  limit: number,
): PlayerSeasonStats[] {
  return [...stats]
    .filter((row) => row.goals > 0)
    .sort(
      (a, b) =>
        b.goals - a.goals ||
        b.assists - a.assists ||
        a.minutes - b.minutes ||
        (a.playerId < b.playerId ? -1 : 1),
    )
    .slice(0, limit);
}

/** Статистика одного игрока, если он выходил на поле. */
export function statsOfPlayer(
  stats: readonly PlayerSeasonStats[],
  playerId: PlayerId,
): PlayerSeasonStats | undefined {
  return stats.find((row) => row.playerId === playerId);
}
