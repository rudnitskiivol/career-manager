/**
 * Матч управляемого клуба, который тренер проводит сам. Матч живёт отдельно от
 * сезона: сезон меняется один раз, когда матч доигран (`applyLiveRound`).
 * PRNG живого матча берётся из состояния сезона и идентификатора матча, поэтому
 * он не тратит поток сезона — остальные матчи тура считаются так же, как при
 * быстрой симуляции.
 */
import type { Club, ClubId, Fixture, FixtureId, FormationId, Player, PlayerId } from '../model/types.ts';
import { createRng, seedFromString } from '../random/rng.ts';
import { formationById } from '../tactics/formations.ts';
import type { PitchSlot, RunningMatch } from '../match/minutes.ts';
import { matchRatings } from '../match/ratings.ts';
import type { StoryShot } from '../match/story.ts';
import { matchPossession, matchPressure, matchStory } from '../match/story.ts';
import {
  beginMatch,
  benchOf,
  changeFormation,
  cloneMatch,
  endMatch,
  matchSideOf,
  MINUTES_PER_MATCH,
  pitchSlots,
  playMinute,
  subsLeft,
  substituteAt,
} from '../match/minutes.ts';
import { fixturesOfRound } from '../league/schedule.ts';
import type { SeasonState } from './season.ts';
import { isSeasonFinished } from './season.ts';
import { playRound, toMatchDay } from './day.ts';

export interface LiveRound {
  readonly fixtureId: FixtureId;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  /** Управляемый клуб играет дома: от этого зависит, какой стороной командует тренер. */
  readonly managedHome: boolean;
  readonly rngState: number;
  readonly match: RunningMatch;
  /** Вмешательства тренера по минутам: по ним матч восстанавливается из сейва. */
  readonly moves: readonly LiveMove[];
}

export const LIVE_MOVE_KINDS = ['sub', 'formation', 'assistant'] as const;

export type LiveMoveKind = (typeof LIVE_MOVE_KINDS)[number];

/**
 * Замена, перестройка или передача замен помощнику на указанной минуте. Живой
 * матч начинается без помощника: плановые замены делает только тренер.
 */
export type LiveMove =
  | { readonly kind: 'sub'; readonly minute: number; readonly slot: number; readonly benchIndex: number }
  | { readonly kind: 'formation'; readonly minute: number; readonly formationId: FormationId }
  | { readonly kind: 'assistant'; readonly minute: number };

/**
 * Живой матч в сейве: сам матч не сериализуется. Состояние выводится из сезона,
 * идентификатора матча, числа сыгранных минут и списка вмешательств — этого
 * достаточно, потому что симуляция детерминирована.
 */
export interface LiveSnapshot {
  readonly fixtureId: FixtureId;
  readonly minute: number;
  readonly moves: readonly LiveMove[];
}

/** Матч управляемого клуба в следующем туре; сезон окончен — ничего. */
export function liveFixtureOf(state: SeasonState): Fixture | undefined {
  if (isSeasonFinished(state)) {
    return undefined;
  }
  return fixturesOfRound(state.fixtures, state.nextRound).find(
    (fixture) =>
      fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId,
  );
}

/** Начальный свисток: составы вышли на поле, ни одна минута не сыграна. */
export function startLiveRound(state: SeasonState): LiveRound | undefined {
  const fixture = liveFixtureOf(state);
  if (fixture === undefined) {
    return undefined;
  }
  // Матч начинается в день тура: составы и PRNG — те, до которых дойдёт `playRound`.
  const matchDay = toMatchDay(state);
  const clubs: readonly Club[] = matchDay.world.clubs;
  const home = clubs.find((club) => club.id === fixture.homeId);
  const away = clubs.find((club) => club.id === fixture.awayId);
  if (home === undefined || away === undefined) {
    return undefined;
  }
  const managedHome = fixture.homeId === state.managedClubId;
  return {
    fixtureId: fixture.id,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    managedHome,
    rngState: seedFromString(`${matchDay.rngState}:${fixture.id}`),
    match: { ...beginMatch(matchSideOf(home), matchSideOf(away)), manualSubs: managedHome ? 'home' : 'away' },
    moves: [],
  };
}

export function isLiveFinished(live: LiveRound): boolean {
  return live.match.minute >= MINUTES_PER_MATCH;
}

/** Играет указанное число минут; дальше финального свистка матч не идёт. */
export function advanceLive(live: LiveRound, minutes = 1): LiveRound {
  if (minutes <= 0 || isLiveFinished(live)) {
    return live;
  }
  const match = cloneMatch(live.match);
  const rng = createRng(live.rngState);
  for (let i = 0; i < minutes && match.minute < MINUTES_PER_MATCH; i += 1) {
    playMinute(match, rng);
  }
  return { ...live, rngState: rng.getState(), match };
}

/** Плановые замены передаются помощнику до конца матча. */
export function liveAssistant(live: LiveRound): LiveRound {
  if (live.match.manualSubs === undefined) {
    return live;
  }
  const move: LiveMove = { kind: 'assistant', minute: live.match.minute };
  return { ...live, match: { ...cloneMatch(live.match), manualSubs: undefined }, moves: [...live.moves, move] };
}

/** Доигрывает матч до финального свистка; без тренера у поля замены делает помощник. */
export function finishLive(live: LiveRound): LiveRound {
  if (isLiveFinished(live)) {
    return live;
  }
  return advanceLive(liveAssistant(live), MINUTES_PER_MATCH - live.match.minute);
}

/** Замена в управляемой команде; невозможная замена возвращает матч как был. */
export function liveSubstitute(live: LiveRound, slot: number, benchIndex: number): LiveRound {
  const match = cloneMatch(live.match);
  if (!substituteAt(match, live.managedHome, slot, benchIndex)) {
    return live;
  }
  const move: LiveMove = { kind: 'sub', minute: live.match.minute, slot, benchIndex };
  return { ...live, match, moves: [...live.moves, move] };
}

/** Смена формации по ходу матча: игроки остаются в слотах, меняются роли. */
export function liveFormation(live: LiveRound, formationId: FormationId): LiveRound {
  const match = cloneMatch(live.match);
  changeFormation(match, live.managedHome, formationById(formationId));
  const move: LiveMove = { kind: 'formation', minute: live.match.minute, formationId };
  return { ...live, match, moves: [...live.moves, move] };
}

/** Что тренер видит на поле у своей команды. */
export function liveSlots(live: LiveRound): PitchSlot[] {
  return pitchSlots(live.match, live.managedHome);
}

export function liveBench(live: LiveRound): readonly Player[] {
  return benchOf(live.match, live.managedHome);
}

/** Текущая формация управляемой команды: по ходу матча она могла измениться. */
export function liveFormationId(live: LiveRound): FormationId {
  const side = live.managedHome ? live.match.home : live.match.away;
  return side.formation.id;
}

/** Расстановка соперника: тренер видит её на поле, но не командует ею. */
export function liveOpponentSlots(live: LiveRound): PitchSlot[] {
  return pitchSlots(live.match, !live.managedHome);
}

/** Удары матча с исходами: для ленты, статистики и показа на поле. */
export function liveShots(live: LiveRound): StoryShot[] {
  return matchStory(live.fixtureId, live.match);
}

/** Давление по сыгранным минутам: плюс — хозяева, минус — гости. */
export function livePressure(live: LiveRound): number[] {
  return matchPressure(live.fixtureId, live.match);
}

/** Оценки игроков на поле на текущую минуту — по той же формуле, что и после матча. */
export function liveRatings(live: LiveRound): ReadonlyMap<PlayerId, number> {
  const players = [...pitchSlots(live.match, true), ...pitchSlots(live.match, false)].map((slot) => slot.player);
  const positions = new Map(players.map((player) => [player.id, player.position]));
  return new Map(
    matchRatings(endMatch(live.match), live.homeId, (id) => positions.get(id)).map((one) => [one.playerId, one.rating]),
  );
}

/** Статистика по ходу матча для табло: удары, удары в створ и владение хозяев. */
export interface LiveStats {
  readonly homeShots: number;
  readonly awayShots: number;
  readonly homeOnTarget: number;
  readonly awayOnTarget: number;
  readonly homePossession: number;
}

export function liveStats(live: LiveRound): LiveStats {
  const shots = liveShots(live);
  const count = (clubId: ClubId, onTarget: boolean) =>
    shots.filter((shot) => shot.clubId === clubId && (!onTarget || shot.outcome === 'goal' || shot.outcome === 'saved'))
      .length;
  return {
    homeShots: count(live.homeId, false),
    awayShots: count(live.awayId, false),
    homeOnTarget: count(live.homeId, true),
    awayOnTarget: count(live.awayId, true),
    homePossession: matchPossession(live.fixtureId, live.match),
  };
}

export function liveSubsLeft(live: LiveRound): number {
  return subsLeft(live.match, live.managedHome);
}

/**
 * Итог тура с проведённым вручную матчем. Матч обязан быть доигран, иначе
 * в таблицу попал бы счёт на середине.
 */
export function applyLiveRound(state: SeasonState, live: LiveRound): SeasonState {
  if (!isLiveFinished(live)) {
    throw new Error('Тур считается только после финального свистка');
  }
  return playRound(state, { fixtureId: live.fixtureId, report: endMatch(live.match) });
}

/** Что от живого матча попадает в сейв. */
export function liveSnapshot(live: LiveRound): LiveSnapshot {
  return { fixtureId: live.fixtureId, minute: live.match.minute, moves: live.moves };
}

/**
 * Восстановление матча из сейва: тур переигрывается минута за минутой с теми же
 * вмешательствами. Снимок из другого тура игнорируется — сезон ушёл вперёд.
 */
export function restoreLive(state: SeasonState, snapshot: LiveSnapshot): LiveRound | undefined {
  const start = startLiveRound(state);
  if (start === undefined || start.fixtureId !== snapshot.fixtureId) {
    return undefined;
  }
  if (snapshot.minute < 0 || snapshot.minute > MINUTES_PER_MATCH) {
    return undefined;
  }
  let live = start;
  for (let minute = 0; minute <= snapshot.minute; minute += 1) {
    for (const move of snapshot.moves) {
      if (move.minute !== minute) {
        continue;
      }
      switch (move.kind) {
        case 'sub':
          live = liveSubstitute(live, move.slot, move.benchIndex);
          break;
        case 'formation':
          live = liveFormation(live, move.formationId);
          break;
        case 'assistant':
          live = liveAssistant(live);
          break;
      }
    }
    if (minute < snapshot.minute) {
      live = advanceLive(live);
    }
  }
  return live;
}
