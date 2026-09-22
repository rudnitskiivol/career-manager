/**
 * Состояние интерфейса: какой сезон открыт, какой клуб выбран, какой экран показан.
 * Правила игры живут в ядре — здесь только вызовы его функций и React-обёртка.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import datasetJson from '../../../data/leagues/default.json';
import type {
  Club,
  ClubId,
  FormationId,
  SeasonState,
  Tactics,
  TrainingFocusId,
  TransferKind,
} from '@core/index';
import {
  acceptIncoming,
  acceptJob,
  assignToSlot,
  autoTactics,
  clubOf,
  createSeason,
  generateLeague,
  jobOffer,
  makeOffer,
  parseLeagueDataset,
  parseSave,
  playRound,
  playSeason,
  rejectIncoming,
  rejectJob,
  runOffseason,
  seedFromString,
  serializeSave,
  setClubTactics,
  setManagedClub,
  setTrainingFocus as setClubTrainingFocus,
} from '@core/index';
import type { SaveSlotInfo } from '@platform/index';
import { platform } from '@platform/index';
import { verdictText } from '../format.ts';

export const SCREENS = [
  'hub',
  'match',
  'table',
  'calendar',
  'squad',
  'training',
  'transfers',
  'season',
  'career',
] as const;

export type ScreenId = (typeof SCREENS)[number];

export const DEFAULT_SEED = seedFromString('career-2026');

/** Слот автосейва: перезаписывается после каждого сыгранного тура. */
export const AUTOSAVE_SLOT = 'autosave';

/** Слоты для ручного сохранения. */
export const MANUAL_SLOTS = ['slot1', 'slot2', 'slot3'] as const;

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
  /** Межсезонье и календарь следующего сезона; доступно только после последнего тура. */
  readonly newSeason: () => void;
  readonly restart: () => void;
  /** Поставить игрока в слот состава выбранного клуба. */
  readonly putInSlot: (slot: number, playerId: string) => void;
  readonly changeFormation: (formation: FormationId) => void;
  readonly autoLineup: () => void;
  /** Сменить акцент тренировок выбранного клуба. */
  readonly setTrainingFocus: (focus: TrainingFocusId) => void;
  /** Предложение клуба игрока по чужому игроку: покупка или аренда. */
  readonly bidFor: (playerId: string, kind: TransferKind) => void;
  readonly acceptOffer: (id: string) => void;
  readonly rejectOffer: (id: string) => void;
  /** Итог последнего трансферного действия для показа в интерфейсе. */
  readonly transferNote: string;
  /** Принять предложение работы: тренер уходит в клуб из предложения. */
  readonly takeJob: (id: string) => void;
  readonly declineJob: (id: string) => void;
  /** Итог последнего разговора с советом для показа в интерфейсе. */
  readonly careerNote: string;
  /** Занятые слоты сохранений с временем записи и размером. */
  readonly slots: readonly SaveSlotInfo[];
  /** Итог последней операции с сохранениями для показа в интерфейсе. */
  readonly saveNote: string;
  readonly saveTo: (id: string) => void;
  readonly loadFrom: (id: string) => void;
  readonly removeSlot: (id: string) => void;
}

function startGame(seed: number): Game {
  const season = createSeason(generateLeague(dataset, seed), seed);
  const first = season.league.clubs[0];
  if (first === undefined) {
    throw new Error('В датасете нет клубов');
  }
  return { season, clubId: first.id, screen: 'hub', seed };
}

function slotNote(action: string, id: string): string {
  return `${action}: ${id}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Неизвестная ошибка';
}

export function useGame(seed: number = DEFAULT_SEED): GameApi {
  const [game, setGame] = useState<Game>(() => startGame(seed));
  const [slots, setSlots] = useState<readonly SaveSlotInfo[]>([]);
  const [saveNote, setSaveNote] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [careerNote, setCareerNote] = useState('');
  // Автосейв делается не в обработчике, а в эффекте: обработчик обязан быть
  // чистой заменой состояния, иначе повторный вызов в StrictMode пишет файл дважды.
  const autosaveArmed = useRef(false);
  const latest = useRef(game);
  latest.current = game;

  const refreshSlots = useCallback(() => {
    platform()
      .storage.list()
      .then(setSlots)
      .catch((error: unknown) => setSaveNote(errorText(error)));
  }, []);

  useEffect(refreshSlots, [refreshSlots]);

  const writeSlot = useCallback(
    (id: string, value: Game, action: string) => {
      const text = serializeSave({ seed: value.seed, clubId: value.clubId, season: value.season });
      platform()
        .storage.write(id, text)
        .then(() => {
          setSaveNote(slotNote(action, id));
          refreshSlots();
        })
        .catch((error: unknown) => setSaveNote(errorText(error)));
    },
    [refreshSlots],
  );

  useEffect(() => {
    if (!autosaveArmed.current) {
      return;
    }
    autosaveArmed.current = false;
    writeSlot(AUTOSAVE_SLOT, game, 'автосохранение');
  }, [game, writeSlot]);

  const openScreen = useCallback((screen: ScreenId) => {
    setGame((current) => ({ ...current, screen }));
  }, []);

  // Управляемый клуб и выбранный в интерфейсе — одно и то же: входящие
  // предложения обязаны приходить по составу того клуба, который открыт.
  const selectClub = useCallback((clubId: ClubId) => {
    setGame((current) => ({
      ...current,
      clubId,
      season: setManagedClub(current.season, clubId),
    }));
  }, []);

  const nextRound = useCallback(() => {
    autosaveArmed.current = true;
    setGame((current) => ({ ...current, season: playRound(current.season) }));
  }, []);

  const wholeSeason = useCallback(() => {
    autosaveArmed.current = true;
    setGame((current) => ({ ...current, season: playSeason(current.season) }));
  }, []);

  const newSeason = useCallback(() => {
    autosaveArmed.current = true;
    setGame((current) => ({ ...current, season: runOffseason(current.season, dataset) }));
  }, []);

  const saveTo = useCallback(
    (id: string) => {
      writeSlot(id, latest.current, 'сохранено');
    },
    [writeSlot],
  );

  const loadFrom = useCallback((id: string) => {
    platform()
      .storage.read(id)
      .then((text) => {
        if (text === null) {
          setSaveNote(slotNote('слот пуст', id));
          return;
        }
        const loaded = parseSave(text);
        setGame((current) => ({
          season: loaded.season,
          clubId: loaded.clubId,
          seed: loaded.seed,
          screen: current.screen,
        }));
        setSaveNote(slotNote('загружено', id));
      })
      .catch((error: unknown) => setSaveNote(errorText(error)));
  }, []);

  const removeSlot = useCallback(
    (id: string) => {
      platform()
        .storage.remove(id)
        .then(() => {
          setSaveNote(slotNote('удалено', id));
          refreshSlots();
        })
        .catch((error: unknown) => setSaveNote(errorText(error)));
    },
    [refreshSlots],
  );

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

  const setTrainingFocus = useCallback((focus: TrainingFocusId) => {
    setGame((current) => ({
      ...current,
      season: setClubTrainingFocus(current.season, current.clubId, focus),
    }));
  }, []);

  // Ответ владельца нужен в подписи, поэтому сделка считается до setGame,
  // от текущего состояния из ref: обработчик остаётся чистой заменой состояния.
  const bidFor = useCallback((playerId: string, kind: TransferKind) => {
    const outcome = makeOffer(latest.current.season, playerId, kind);
    setGame((current) => ({ ...current, season: outcome.season }));
    setTransferNote(verdictText(outcome.verdict));
  }, []);

  const acceptOffer = useCallback((id: string) => {
    setGame((current) => ({ ...current, season: acceptIncoming(current.season, id) }));
    setTransferNote('предложение принято');
  }, []);

  const rejectOffer = useCallback((id: string) => {
    setGame((current) => ({ ...current, season: rejectIncoming(current.season, id) }));
    setTransferNote('предложение отклонено');
  }, []);

  // Клуб предложения нужен и в state, и в подписи, поэтому берётся до setGame.
  const takeJob = useCallback((id: string) => {
    const offer = jobOffer(latest.current.season, id);
    if (offer === undefined) {
      setCareerNote('предложение уже снято');
      return;
    }
    setGame((current) => ({
      ...current,
      clubId: offer.clubId,
      season: acceptJob(current.season, id),
    }));
    const club = latest.current.season.league.clubs.find((item) => item.id === offer.clubId);
    setCareerNote(`новый клуб: ${club?.name ?? offer.clubId}`);
  }, []);

  const declineJob = useCallback((id: string) => {
    setGame((current) => ({ ...current, season: rejectJob(current.season, id) }));
    setCareerNote('предложение отклонено');
  }, []);

  return useMemo(
    () => ({
      ...game,
      openScreen,
      selectClub,
      nextRound,
      wholeSeason,
      newSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
      setTrainingFocus,
      bidFor,
      acceptOffer,
      rejectOffer,
      transferNote,
      takeJob,
      declineJob,
      careerNote,
      slots,
      saveNote,
      saveTo,
      loadFrom,
      removeSlot,
    }),
    [
      game,
      openScreen,
      selectClub,
      nextRound,
      wholeSeason,
      newSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
      setTrainingFocus,
      bidFor,
      acceptOffer,
      rejectOffer,
      transferNote,
      takeJob,
      declineJob,
      careerNote,
      slots,
      saveNote,
      saveTo,
      loadFrom,
      removeSlot,
    ],
  );
}
