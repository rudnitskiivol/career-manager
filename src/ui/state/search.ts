/**
 * Фильтры поиска игроков: общие для карточки раздела, сетки фильтров и
 * результатов, как в FC, где «Search Players» помнит последние условия.
 * Живут в памяти интерфейса и в сейв не попадают.
 */
import { useSyncExternalStore } from 'react';
import type { FreeAgent, MarketFilter, MarketSort, Position, SeasonState } from '@core/index';
import { freeAgentEstimate, midpoint } from '@core/index';

export type SearchGroup = 'all' | 'att' | 'mid' | 'def' | 'gk';

export const SEARCH_STATUSES = ['willing', 'loan', 'all', 'free'] as const;

export type SearchStatus = (typeof SEARCH_STATUSES)[number];

export interface SearchState {
  readonly name: string;
  readonly position: Position | undefined;
  readonly minAge: number | undefined;
  readonly maxAge: number | undefined;
  readonly minOverall: number | undefined;
  readonly maxPrice: number | undefined;
  readonly nationality: string | undefined;
  readonly countryId: string | undefined;
  /** Статус: рынок без тех, кто к нам не пойдёт, кого отдадут в аренду, весь рынок, свободные агенты. */
  readonly status: SearchStatus;
  readonly affordable: boolean;
  readonly sort: MarketSort;
  /** Подвкладка результатов: All · Att · Mid · Def · Gk. */
  readonly group: SearchGroup;
}

export const EMPTY_SEARCH: SearchState = {
  name: '',
  position: undefined,
  minAge: undefined,
  maxAge: undefined,
  minOverall: undefined,
  maxPrice: undefined,
  nationality: undefined,
  countryId: undefined,
  status: 'willing',
  affordable: false,
  sort: 'overall',
  group: 'all',
};

let state: SearchState = EMPTY_SEARCH;
const listeners = new Set<() => void>();

export function setSearch(patch: Partial<SearchState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** Статус поиска вне компонентов: по нему «Назад» решает, куда вести. */
export function searchStatus(): SearchStatus {
  return state.status;
}

export function resetSearch(): void {
  setSearch(EMPTY_SEARCH);
}

export function useSearch(): SearchState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

/** Фильтр рынка ядра из условий поиска; имя и группа фильтруются в интерфейсе. */
export function marketFilter(search: SearchState): MarketFilter {
  return {
    ...(search.position === undefined ? {} : { position: search.position }),
    ...(search.minAge === undefined ? {} : { minAge: search.minAge }),
    ...(search.maxAge === undefined ? {} : { maxAge: search.maxAge }),
    ...(search.minOverall === undefined ? {} : { minOverall: search.minOverall }),
    ...(search.maxPrice === undefined ? {} : { maxPrice: search.maxPrice }),
    ...(search.countryId === undefined ? {} : { countryId: search.countryId }),
    ...(search.nationality === undefined ? {} : { nationality: search.nationality }),
    affordable: search.affordable,
    willing: search.status === 'willing',
    loan: search.status === 'loan',
    sort: search.sort,
  };
}

/** Линия позиции для подвкладок результатов и счётчиков ATT · MID · DEF · GK. */
export function lineOf(position: Position): Exclude<SearchGroup, 'all'> {
  switch (position) {
    case 'GK':
      return 'gk';
    case 'CB':
    case 'LB':
    case 'RB':
      return 'def';
    case 'DM':
    case 'CM':
    case 'AM':
      return 'mid';
    default:
      return 'att';
  }
}

/**
 * Свободные агенты под условия поиска. Пул небольшой и в фильтр рынка ядра не
 * входит; сила сравнивается по оценке, как в поиске по рынку.
 */
export function freeAgentsFor(season: SeasonState, search: SearchState): FreeAgent[] {
  const name = search.name.toLowerCase();
  return season.freeAgents.filter(({ player }) => {
    return (
      (name === '' || player.name.toLowerCase().includes(name)) &&
      (search.position === undefined || player.position === search.position) &&
      (search.minAge === undefined || player.age >= search.minAge) &&
      (search.maxAge === undefined || player.age <= search.maxAge) &&
      (search.nationality === undefined || player.nationality === search.nationality) &&
      (search.minOverall === undefined || midpoint(freeAgentEstimate(season, player).overall) >= search.minOverall)
    );
  });
}
