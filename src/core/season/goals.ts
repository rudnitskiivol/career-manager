/**
 * Прогресс задач совета по состоянию сезона: раунд кубка, матчи молодёжи,
 * продажи, фонд зарплат, нации состава. Считается на лету — интерфейсу
 * по ходу сезона и межсезонью для итога.
 */
import type { BoardGoal } from '../career/goals.ts';
import { GOAL_YOUTH_AGE } from '../career/goals.ts';
import { cupRounds } from './cup.ts';
import type { SeasonState } from './season.ts';
import { clubCup } from './season.ts';

export interface GoalProgress {
  readonly goal: BoardGoal;
  /** Текущее значение по смыслу задачи (раунд кубка — с 1, 0 — не играл). */
  readonly current: number;
  /** Требуемое значение в тех же единицах. */
  readonly required: number;
  readonly met: boolean;
}

function progressOf(state: SeasonState, goal: BoardGoal): GoalProgress {
  const clubId = state.managedClubId;
  const club = state.world.clubs.find((one) => one.id === clubId);
  switch (goal.kind) {
    case 'cup': {
      const cup = clubCup(state, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      const required = Math.max(rounds - goal.target, 1);
      const reached = Math.max(
        0,
        ...(cup?.ties ?? []).filter((tie) => tie.homeId === clubId || tie.awayId === clubId).map((tie) => tie.round),
      );
      return { goal, current: reached, required, met: reached >= required };
    }
    case 'youth': {
      const young = new Set((club?.squad ?? []).filter((player) => player.age <= GOAL_YOUTH_AGE).map((player) => player.id));
      const current = state.playerStats.filter((row) => young.has(row.playerId)).reduce((sum, row) => sum + row.matches, 0);
      return { goal, current, required: goal.target, met: current >= goal.target };
    }
    case 'sales': {
      const current = state.transfer.deals.filter((deal) => deal.fromClubId === clubId && deal.kind === 'buy').reduce((sum, deal) => sum + deal.fee, 0);
      return { goal, current, required: goal.target, met: current >= goal.target };
    }
    case 'wages': {
      const current = (club?.squad ?? []).reduce((sum, player) => sum + player.contract.wage, 0);
      return { goal, current, required: goal.target, met: current <= goal.target };
    }
    case 'brand': {
      const current = (club?.squad ?? []).filter((player) => player.nationality === goal.nation).length;
      return { goal, current, required: goal.target, met: current >= goal.target };
    }
  }
}

/** Прогресс всех задач сезона клуба тренера. */
export function goalsProgress(state: SeasonState): GoalProgress[] {
  return (state.career.objective.goals ?? []).map((goal) => progressOf(state, goal));
}
