/**
 * Состояние интерфейса: какой сезон открыт, какой клуб выбран, какой экран показан.
 * Правила игры живут в ядре — здесь только вызовы его функций и React-обёртка.
 */
import { useCallback, useMemo, useState } from 'react';
import datasetJson from '../../../data/leagues/default.json';
import type { ClubId, SeasonState } from '@core/index';
import {
  createSeason,
  generateLeague,
  parseLeagueDataset,
  playRound,
  playSeason,
  seedFromString,
} from '@core/index';

export const SCREENS = ['hub', 'match', 'table', 'calendar', 'squad'] as const;

export type ScreenId = (typeof SCREENS)[number];

export const DEFAULT_SEED = seedFromString('career-2026');

const dataset = parseLeagueDataset(datasetJson);

export interface Game {
  readonly season: SeasonState;
  readonly clubId: ClubId;
  readonly screen: ScreenId;
  readonly seed: number;
}

export interface GameApi extends Game {
  readonly openScreen: (screen: ScreenId) => void;
  readonly selectClub: (clubId: ClubId) => void;
  readonly nextRound: () => void;
  readonly wholeSeason: () => void;
  readonly restart: () => void;
}

function startGame(seed: number): Game {
  const season = createSeason(generateLeague(dataset, seed), seed);
  const first = season.league.clubs[0];
  if (first === undefined) {
    throw new Error('В датасете нет клубов');
  }
  return { season, clubId: first.id, screen: 'hub', seed };
}

export function useGame(seed: number = DEFAULT_SEED): GameApi {
  const [game, setGame] = useState<Game>(() => startGame(seed));

  const openScreen = useCallback((screen: ScreenId) => {
    setGame((current) => ({ ...current, screen }));
  }, []);

  const selectClub = useCallback((clubId: ClubId) => {
    setGame((current) => ({ ...current, clubId }));
  }, []);

  const nextRound = useCallback(() => {
    setGame((current) => ({ ...current, season: playRound(current.season) }));
  }, []);

  const wholeSeason = useCallback(() => {
    setGame((current) => ({ ...current, season: playSeason(current.season) }));
  }, []);

  const restart = useCallback(() => {
    setGame((current) => ({ ...startGame(current.seed), clubId: current.clubId }));
  }, []);

  return useMemo(
    () => ({ ...game, openScreen, selectClub, nextRound, wholeSeason, restart }),
    [game, openScreen, selectClub, nextRound, wholeSeason, restart],
  );
}
