/**
 * Прогресс задач совета по состоянию сезона: раунд кубка, матчи молодёжи,
 * продажи, фонд зарплат, нации состава. Считается на лету — интерфейсу
 * по ходу сезона и межсезонью для итога.
 */
import type { BoardGoal } from '../career/goals.ts';
import { GOAL_YOUTH_AGE } from '../career/goals.ts';
import type { CareerVerdict } from '../career/job.ts';
import { careerVerdict } from '../career/job.ts';
import { europeGoalMet } from '../europe/rewards.ts';
import { tablePosition } from '../league/table.ts';
import { cupRounds } from './cup.ts';
import type { SeasonState } from './season.ts';
import { clubCup, seasonTable } from './season.ts';

export interface GoalProgress {
  readonly goal: BoardGoal;
  /** Текущее значение по смыслу задачи (раунд кубка — с 1, 0 — не играл). */
  readonly current: number;
  /** Требуемое значение в тех же единицах. */
  readonly required: number;
  readonly met: boolean;
  /** Выполнить уже нельзя: клуб вылетел из кубка раньше нужного раунда. */
  readonly failed?: true;
}

function progressOf(state: SeasonState, goal: BoardGoal): GoalProgress {
  const clubId = state.managedClubId;
  const club = state.world.clubs.find((one) => one.id === clubId);
  switch (goal.kind) {
    case 'cup': {
      const cup = clubCup(state, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      const required = Math.max(rounds - goal.target, 1);
      const own = (cup?.ties ?? []).filter((tie) => tie.homeId === clubId || tie.awayId === clubId);
      const reached = Math.max(0, ...own.map((tie) => tie.round));
      const met = reached >= required;
      const out = own.some((tie) => tie.winnerId !== undefined && tie.winnerId !== clubId);
      return { goal, current: reached, required, met, ...(out && !met ? { failed: true as const } : {}) };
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

export interface SeasonVerdict extends CareerVerdict {
  /** Место клуба тренера в дивизионе. */
  readonly place: number;
  readonly targetPlace: number;
  /** Задача в еврокубке: undefined — её не было. */
  readonly europeMet?: boolean;
  readonly goals: readonly GoalProgress[];
}

/**
 * Оценка сезона советом на тех же входах, что и межсезонье: разбор сезона
 * показывает решение до того, как «Новый сезон» его исполнит.
 */
export function seasonVerdict(state: SeasonState): SeasonVerdict {
  const career = state.career;
  const place = tablePosition(seasonTable(state), state.managedClubId);
  const stage = career.objective.europeStage;
  const europeMet = stage === undefined ? undefined : europeGoalMet(state.europe, career.objective.clubId, stage);
  const goals = career.employed ? goalsProgress(state) : [];
  const verdict = careerVerdict(
    career,
    place,
    europeMet,
    goals.map((one) => one.met),
  );
  return {
    ...verdict,
    place,
    targetPlace: career.objective.targetPlace,
    ...(europeMet === undefined ? {} : { europeMet }),
    goals,
  };
}
