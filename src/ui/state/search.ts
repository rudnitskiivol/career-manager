/**
 * Фильтры поиска игроков: общие для карточки раздела, сетки фильтров и
 * результатов, как в FC, где «Search Players» помнит последние условия.
 * Живут в памяти интерфейса и в сейв не попадают.
 */
import { useSyncExternalStore } from 'react';
import type { MarketFilter, MarketSort, Position } from '@core/index';

export type SearchGroup = 'all' | 'att' | 'mid' | 'def' | 'gk';

export interface SearchState {
  readonly name: string;
  readonly position: Position | undefined;
  readonly minAge: number | undefined;
  readonly maxAge: number | undefined;
  readonly minOverall: number | undefined;
  readonly maxPrice: number | undefined;
  readonly nationality: string | undefined;
  readonly countryId: string | undefined;
  /** Статус: на продажу (трансфер и аренда), только свободные агенты. */
  readonly status: 'market' | 'free';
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
  status: 'market',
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
