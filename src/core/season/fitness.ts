/**
 * Фитнес. Расход за матч считается по той же ставке, что и внутри матча,
 * восстановление идёт по дням: базовое плюс доля недобора. Тогда фитнес
 * сходится к равновесию и игрок основы не уходит в ноль за сезон, а ротация
 * остаётся выгодной. Дневные ставки подобраны так, чтобы неделя между турами
 * давала прежнее потуровое восстановление (+20 и четверть недобора) с
 * точностью до 2 пунктов — на нём стоит калибровка ротации.
 */
import type { Club, League, Player, PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { MatchReport } from '../match/minutes.ts';
import { BASE_DRAIN_100 } from '../match/minutes.ts';
import { drainPerMinute } from '../model/traits.ts';

/** Сколько пунктов фитнеса возвращает день отдыха при полном фитнесе. */
export const RECOVERY_DAILY_BASE = 4;
/** Доля недобора фитнеса, которая восстанавливается за день сверх базовой. */
export const RECOVERY_DAILY_DEFICIT_SHARE = 29;

/** Потеря фитнеса за проведённые минуты. */
export function matchDrain(player: Player, minutes: number): number {
  return Math.trunc((minutes * drainPerMinute(player, BASE_DRAIN_100)) / 100);
}

/** Фитнес сразу после матча. */
export function fitnessAfterMatch(player: Player, minutes: number): number {
  return Math.max(player.fitness - matchDrain(player, minutes), 0);
}

/** Фитнес после дня отдыха. */
export function recoveredFitness(fitness: number): number {
  const recovery = RECOVERY_DAILY_BASE + Math.trunc((100 - fitness) / RECOVERY_DAILY_DEFICIT_SHARE);
  return clampInt(fitness + recovery, 0, 100);
}

/** Фитнес после дня отдыха при нагрузке плана развития: она съедает часть отдыха, `share` — остаток в процентах. */
export function restedFitness(fitness: number, share: number | undefined): number {
  const full = recoveredFitness(fitness);
  return share === undefined ? full : fitness + Math.trunc(((full - fitness) * share) / 100);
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

/** Лига с фитнесом составов после матчей тура; вход не меняется. */
export function applyMatchFitness<T extends League>(league: T, reports: readonly MatchReport[]): T {
  const minutes = minutesByPlayer(reports);
  const clubs: Club[] = league.clubs.map((club) => ({
    ...club,
    squad: club.squad.map((player) => {
      const fitness = fitnessAfterMatch(player, minutes.get(player.id) ?? 0);
      return fitness === player.fitness ? player : { ...player, fitness };
    }),
  }));
  return { ...league, clubs };
}
