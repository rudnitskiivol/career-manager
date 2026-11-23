/**
 * Планы развития на уровне сезона: назначение, снятие и перевод знакомой
 * позиции в основную — только для игроков клуба тренера. PRNG не сдвигается.
 */
import type { DevChoice, DevError } from '../development/development.ts';
import { makeMainPosition, removePlan, setPlan } from '../development/development.ts';
import type { Club, Player, PlayerId, Position } from '../model/types.ts';
import type { SeasonState } from './season.ts';

export interface TrainingOutcome {
  readonly season: SeasonState;
  readonly error?: DevError;
}

function ownPlayer(state: SeasonState, playerId: PlayerId): { club: Club; player: Player } | undefined {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  const player = club?.squad.find((one) => one.id === playerId);
  return club === undefined || player === undefined ? undefined : { club, player };
}

export function setDevPlan(state: SeasonState, playerId: PlayerId, choice: DevChoice): TrainingOutcome {
  const found = ownPlayer(state, playerId);
  if (found === undefined) {
    return { season: state, error: 'unknown' };
  }
  const result = setPlan(state.development, found.player, choice);
  return result.ok ? { season: { ...state, development: result.value } } : { season: state, error: result.error };
}

export function clearDevPlan(state: SeasonState, playerId: PlayerId): TrainingOutcome {
  return { season: { ...state, development: removePlan(state.development, playerId) } };
}

/**
 * Знакомая позиция становится основной. Акцент плана, не значимый для новой
 * позиции, план не переживает — тренер назначит новый.
 */
export function setMainPosition(state: SeasonState, playerId: PlayerId, position: Position): TrainingOutcome {
  const found = ownPlayer(state, playerId);
  if (found === undefined) {
    return { season: state, error: 'unknown' };
  }
  const moved = makeMainPosition(found.player, position);
  if (moved === undefined) {
    return { season: state, error: 'position' };
  }
  const plan = state.development.plans.find((one) => one.playerId === playerId);
  // Цель переучивания могла совпасть с прежней основной — она теперь знакомая.
  const keep =
    plan === undefined
      ? undefined
      : setPlan(state.development, moved, {
          focus: plan.focus,
          intensity: plan.intensity,
          position: plan.position !== undefined && plan.position !== moved.position && !moved.altPositions.includes(plan.position)
            ? plan.position
            : undefined,
        });
  return {
    season: {
      ...state,
      world: {
        ...state.world,
        clubs: state.world.clubs.map((club) =>
          club.id === found.club.id
            ? { ...club, squad: club.squad.map((one) => (one.id === playerId ? moved : one)) }
            : club,
        ),
      },
      development:
        keep === undefined ? state.development : keep.ok ? keep.value : removePlan(state.development, playerId),
    },
  };
}
