/**
 * Фитнес между турами. Расход за матч считается по той же ставке, что и внутри
 * матча, восстановление — базовое плюс доля недобора: тогда фитнес сходится к
 * равновесию и игрок основы не уходит в ноль за сезон, а ротация остаётся выгодной.
 */
import type { Club, League, Player, PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { MatchReport } from '../match/minutes.ts';
import { BASE_DRAIN_100 } from '../match/minutes.ts';

/** Сколько пунктов фитнеса возвращает тур отдыха при полном фитнесе. */
export const RECOVERY_BASE = 20;
/** Доля недобора фитнеса, которая восстанавливается сверх базовой. */
export const RECOVERY_DEFICIT_SHARE = 4;

/** Потеря фитнеса за проведённые минуты. */
export function matchDrain(player: Player, minutes: number): number {
  const perMinute = BASE_DRAIN_100 - Math.trunc(player.attributes.physical / 5);
  return Math.trunc((minutes * perMinute) / 100);
}

/** Фитнес игрока к следующему туру. */
export function nextFitness(player: Player, minutes: number): number {
  const after = Math.max(player.fitness - matchDrain(player, minutes), 0);
  const recovery = RECOVERY_BASE + Math.trunc((100 - after) / RECOVERY_DEFICIT_SHARE);
  return clampInt(after + recovery, 0, 100);
}

/** Минуты каждого игрока по отчётам тура. */
export function minutesByPlayer(reports: readonly MatchReport[]): Map<PlayerId, number> {
  const minutes = new Map<PlayerId, number>();
  for (const report of reports) {
    for (const row of report.players) {
      minutes.set(row.playerId, (minutes.get(row.playerId) ?? 0) + row.minutes);
    }
  }
  return minutes;
}

/** Лига с пересчитанным фитнесом составов; вход не меняется. */
export function applyRoundFitness(league: League, reports: readonly MatchReport[]): League {
  const minutes = minutesByPlayer(reports);
  const clubs: Club[] = league.clubs.map((club) => ({
    ...club,
    squad: club.squad.map((player) => {
      const fitness = nextFitness(player, minutes.get(player.id) ?? 0);
      return fitness === player.fitness ? player : { ...player, fitness };
    }),
  }));
  return { ...league, clubs };
}
