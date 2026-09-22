/**
 * Состояние интерфейса: какой сезон открыт, какой клуб выбран, какой экран показан.
 * Правила игры живут в ядре — здесь только вызовы его функций и React-обёртка.
 */
import { useCallback, useMemo, useState } from 'react';
import datasetJson from '../../../data/leagues/default.json';
import type { Club, ClubId, FormationId, SeasonState, Tactics } from '@core/index';
import {
  assignToSlot,
  autoTactics,
  clubOf,
  createSeason,
  generateLeague,
  parseLeagueDataset,
  playRound,
  playSeason,
  seedFromString,
  setClubTactics,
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
  /** Поставить игрока в слот состава выбранного клуба. */
  readonly putInSlot: (slot: number, playerId: string) => void;
  readonly changeFormation: (formation: FormationId) => void;
  readonly autoLineup: () => void;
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

  const changeTactics = useCallback((make: (tactics: Tactics, squad: Club['squad']) => Tactics) => {
    setGame((current) => {
      const club = clubOf(current.season, current.clubId);
      if (club === undefined) {
        return current;
      }
      return {
        ...current,
        season: setClubTactics(current.season, club.id, make(club.tactics, club.squad)),
      };
    });
  }, []);

  const putInSlot = useCallback(
    (slot: number, playerId: string) => {
      changeTactics((tactics) => assignToSlot(tactics, slot, playerId));
    },
    [changeTactics],
  );

  const changeFormation = useCallback(
    (formation: FormationId) => {
      changeTactics((tactics) => ({ ...tactics, formation }));
    },
    [changeTactics],
  );

  const autoLineup = useCallback(() => {
    changeTactics((tactics, squad) => autoTactics(squad, tactics.formation));
  }, [changeTactics]);

  return useMemo(
    () => ({
      ...game,
      openScreen,
      selectClub,
      nextRound,
      wholeSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
    }),
    [
      game,
      openScreen,
      selectClub,
      nextRound,
      wholeSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
    ],
  );
}
