/**
 * Действия тренера с академией на уровне сезона: академия и клуб тренера
 * меняются вместе, состояние PRNG сезона не сдвигается.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import type { AcademyClub, AcademyError, AcademyResult, AcademyState, MissionMonths, ScoutGroup } from '../academy/academy.ts';
import {
  fireScout,
  hireScout,
  promoteProspect,
  releaseProspect,
  sendScout,
  signProspect,
} from '../academy/academy.ts';
import type { Club, PlayerId } from '../model/types.ts';
import type { SeasonState } from './season.ts';

export interface YouthOutcome {
  readonly season: SeasonState;
  /** Отсутствует, если действие выполнено. */
  readonly error?: AcademyError;
}

function managedClub(state: SeasonState): Club {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined) {
    throw new Error(`Клуб тренера ${state.managedClubId} не найден`);
  }
  return club;
}

function withAcademy(state: SeasonState, result: AcademyResult<AcademyState>): YouthOutcome {
  return result.ok ? { season: { ...state, academy: result.value } } : { season: state, error: result.error };
}

function withClub(state: SeasonState, result: AcademyResult<AcademyClub>): YouthOutcome {
  if (!result.ok) {
    return { season: state, error: result.error };
  }
  const { club, academy } = result.value;
  return {
    season: {
      ...state,
      academy,
      world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? club : one)) },
    },
  };
}

export function hireYouthScout(
  state: SeasonState,
  dataset: LeagueDataset,
  nationality: string,
  experience: number,
  judgement: number,
): YouthOutcome {
  const clubs = state.world.clubs;
  return withClub(
    state,
    hireScout(managedClub(state), state.academy, clubs, dataset, nationality, experience, judgement, state.rngState),
  );
}

export function fireYouthScout(state: SeasonState, scoutId: string): YouthOutcome {
  return withAcademy(state, fireScout(state.academy, scoutId));
}

export function sendYouthScout(
  state: SeasonState,
  dataset: LeagueDataset,
  scoutId: string,
  nation: string,
  group: ScoutGroup,
  months: MissionMonths,
): YouthOutcome {
  return withAcademy(
    state,
    sendScout(state.academy, state.world.clubs, dataset, scoutId, nation, group, months, state.date, state.rngState),
  );
}

export function signYouth(state: SeasonState, playerId: PlayerId): YouthOutcome {
  return withAcademy(state, signProspect(state.academy, playerId));
}

export function releaseYouth(state: SeasonState, playerId: PlayerId): YouthOutcome {
  return withAcademy(state, releaseProspect(state.academy, playerId));
}

/** Перевод в основу: как и купленный игрок, выпускник не меняет тактику. */
export function promoteYouth(state: SeasonState, playerId: PlayerId): YouthOutcome {
  return withClub(state, promoteProspect(managedClub(state), state.academy, playerId, state.seasonNo));
}
