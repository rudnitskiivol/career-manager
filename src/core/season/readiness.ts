/**
 * Готовность к ближайшему матчу: каким состав подойдёт к нему, а не какой он
 * сегодня. Наутро после тура основа уставшая, но к следующему матчу отдохнёт —
 * автосостав смотрит на этот день, иначе он сажал бы сильнейших на скамейку.
 */
import type { Club, FormationId, Player, Tactics } from '../model/types.ts';
import { recoveryShares } from '../development/development.ts';
import { europeCups } from '../europe/season.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { nextCupTie } from './cup.ts';
import { restedFitness } from './fitness.ts';
import type { SeasonState } from './season.ts';

/** День ближайшего несыгранного матча клуба тренера в любом турнире; матчей нет — undefined. */
export function nextOwnMatchDay(state: SeasonState): number | undefined {
  const clubId = state.managedClubId;
  const days = [...state.fixtures, ...europeCups(state.europe).flatMap((cup) => cup.fixtures)]
    .filter((one) => one.result === undefined && (one.homeId === clubId || one.awayId === clubId))
    .map((one) => one.date);
  for (const cup of state.cups) {
    const tie = nextCupTie(cup, clubId);
    if (tie !== undefined) {
      days.push(tie.date);
    }
  }
  const ahead = days.filter((day) => day >= state.date);
  return ahead.length === 0 ? undefined : Math.min(...ahead);
}

/** Состав клуба с готовностью на день ближайшего матча. */
export function matchdaySquad(state: SeasonState, club: Club): readonly Player[] {
  const day = nextOwnMatchDay(state);
  if (day === undefined || day <= state.date) {
    return club.squad;
  }
  const shares = recoveryShares(state.development);
  return club.squad.map((player) => {
    let fitness = player.fitness;
    for (let rest = state.date; rest < day; rest += 1) {
      fitness = restedFitness(fitness, shares.get(player.id));
    }
    return fitness === player.fitness ? player : { ...player, fitness };
  });
}

/** Автосостав клуба тренера на ближайший матч. */
export function matchdayTactics(state: SeasonState, club: Club, formation: FormationId): Tactics {
  return autoTactics(matchdaySquad(state, club), formation);
}
