/**
 * Статистика игроков за сезон: накапливается из отчётов о матчах.
 * Порядок записей фиксирован (по id игрока), чтобы сейв и сравнение состояний
 * не зависели от порядка обхода матчей.
 */
import type { ClubId, PlayerId } from '../model/types.ts';
import type { MatchReport, PlayerMatchStats } from '../match/minutes.ts';

export interface PlayerSeasonStats {
  readonly playerId: PlayerId;
  readonly clubId: ClubId;
  readonly matches: number;
  readonly minutes: number;
  readonly shots: number;
  readonly goals: number;
  readonly assists: number;
}

function add(current: PlayerSeasonStats | undefined, one: PlayerMatchStats): PlayerSeasonStats {
  if (current === undefined) {
    return {
      playerId: one.playerId,
      clubId: one.clubId,
      matches: 1,
      minutes: one.minutes,
      shots: one.shots,
      goals: one.goals,
      assists: one.assists,
    };
  }
  return {
    playerId: current.playerId,
    clubId: current.clubId,
    matches: current.matches + 1,
    minutes: current.minutes + one.minutes,
    shots: current.shots + one.shots,
    goals: current.goals + one.goals,
    assists: current.assists + one.assists,
  };
}

/** Добавляет отчёты о матчах к накопленной статистике; вход не меняется. */
export function mergePlayerStats(
  stats: readonly PlayerSeasonStats[],
  reports: readonly MatchReport[],
): PlayerSeasonStats[] {
  const byPlayer = new Map<PlayerId, PlayerSeasonStats>(stats.map((row) => [row.playerId, row]));
  for (const report of reports) {
    for (const one of report.players) {
      byPlayer.set(one.playerId, add(byPlayer.get(one.playerId), one));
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
