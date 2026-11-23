/**
 * Скаутская сеть на уровне сезона: найм и назначение скаутов, оценка игрока
 * тем, что тренер о нём знает. PRNG сезона не сдвигается.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import type { Club, Player, PlayerId } from '../model/types.ts';
import type { Estimate, ScoutingError } from '../scouting/scouting.ts';
import { assignScout, estimateOf, fireMarketScout, hireMarketScout, knowledgeOf } from '../scouting/scouting.ts';
import type { SeasonState } from './season.ts';

export interface NetworkOutcome {
  readonly season: SeasonState;
  readonly error?: ScoutingError;
}

function ownerOf(state: SeasonState, playerId: PlayerId): { club: Club; player: Player } | undefined {
  for (const club of state.world.clubs) {
    const player = club.squad.find((one) => one.id === playerId);
    if (player !== undefined) {
      return { club, player };
    }
  }
  return undefined;
}

/** Оценка игрока глазами тренера; undefined — игрока нет в мире. */
export function playerEstimate(state: SeasonState, playerId: PlayerId): Estimate | undefined {
  const found = ownerOf(state, playerId);
  if (found === undefined) {
    return undefined;
  }
  const pct = knowledgeOf(state.world, state.managedClubId, state.scouting, playerId, found.club.id);
  return estimateOf(found.player, pct);
}

export function hireNetworkScout(
  state: SeasonState,
  dataset: LeagueDataset,
  nationality: string,
  level: number,
): NetworkOutcome {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined) {
    return { season: state, error: 'unknown' };
  }
  const result = hireMarketScout(club, state.scouting, state.world.clubs, dataset, nationality, level, state.rngState);
  if (!result.ok) {
    return { season: state, error: result.error };
  }
  const hired = result.value;
  return {
    season: {
      ...state,
      scouting: hired.scouting,
      world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? hired.club : one)) },
    },
  };
}

export function fireNetworkScout(state: SeasonState, scoutId: string): NetworkOutcome {
  const result = fireMarketScout(state.scouting, scoutId);
  return result.ok ? { season: { ...state, scouting: result.value } } : { season: state, error: result.error };
}

/** Назначить скаута на чужого игрока; undefined вместо игрока — снять назначение. */
export function scoutPlayer(state: SeasonState, scoutId: string, playerId: PlayerId | undefined): NetworkOutcome {
  if (playerId !== undefined) {
    const found = ownerOf(state, playerId);
    if (found === undefined) {
      return { season: state, error: 'unknown' };
    }
    if (found.club.id === state.managedClubId) {
      return { season: state, error: 'own-player' };
    }
  }
  const result = assignScout(state.scouting, scoutId, playerId);
  return result.ok ? { season: { ...state, scouting: result.value } } : { season: state, error: result.error };
}
