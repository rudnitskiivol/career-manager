/**
 * Скаутская сеть на уровне сезона: найм и назначение скаутов, оценка игрока
 * тем, что тренер о нём знает. PRNG сезона не сдвигается.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import type { Club, Player, PlayerId } from '../model/types.ts';
import type { Estimate, ScoutingError } from '../scouting/scouting.ts';
import {
  assignScout,
  estimateOf,
  FREE_AGENT_BASE_KNOWLEDGE,
  fireMarketScout,
  hireMarketScout,
  knowledgeOf,
  midpoint,
  scoutedKnowledge,
} from '../scouting/scouting.ts';
import { marketValue } from '../model/generate.ts';
import type { MarketEntry, MarketFilter, SeenEntry } from '../transfer/market.ts';
import { searchMarket } from '../transfer/market.ts';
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
    const agent = state.freeAgents.some((one) => one.player.id === playerId);
    if (found === undefined && !agent) {
      return { season: state, error: 'unknown' };
    }
    if (found?.club.id === state.managedClubId) {
      return { season: state, error: 'own-player' };
    }
  }
  const result = assignScout(state.scouting, scoutId, playerId);
  return result.ok ? { season: { ...state, scouting: result.value } } : { season: state, error: result.error };
}

/** Оценка свободного агента: базовое знание как о своей стране, сверху — скауты. */
export function freeAgentEstimate(state: SeasonState, player: Player): Estimate {
  return estimateOf(player, Math.max(FREE_AGENT_BASE_KNOWLEDGE, scoutedKnowledge(state.scouting, player.id)));
}

/** Оценка игрока рынка: знание по клубу-владельцу из записи рынка. */
export function entryEstimate(state: SeasonState, entry: MarketEntry): Estimate {
  const pct = knowledgeOf(state.world, state.managedClubId, state.scouting, entry.player.id, entry.clubId);
  return estimateOf(entry.player, pct);
}

/** Поиск тренера: фильтры силы, потенциала и цены и сортировка — по середине оценки. */
export function scoutedSearch(state: SeasonState, filter: MarketFilter = {}): MarketEntry[] {
  // Сортировка спрашивает оценку на каждом сравнении: считается она один раз.
  const seen = new Map<string, SeenEntry>();
  return searchMarket(state.world, state.managedClubId, filter, (entry) => {
    let view = seen.get(entry.player.id);
    if (view === undefined) {
      const estimate = entryEstimate(state, entry);
      const overall = midpoint(estimate.overall);
      const potential = midpoint(estimate.potential);
      // Запрос владельца растёт со стоимостью: видимая цена — та же наценка к видимой стоимости.
      const { player, price } = entry;
      const value = marketValue(overall, potential, player.age);
      view = { overall, potential, price: player.value === 0 ? price : Math.trunc((price * value) / player.value) };
      seen.set(entry.player.id, view);
    }
    return view;
  });
}
