/**
 * Матч управляемого клуба, который тренер проводит сам. Матч живёт отдельно от
 * сезона: сезон меняется один раз, когда матч доигран (`applyLiveRound`).
 * PRNG живого матча берётся из состояния сезона и идентификатора матча, поэтому
 * он не тратит поток сезона — остальные матчи тура считаются так же, как при
 * быстрой симуляции.
 */
import type { Club, ClubId, Fixture, FixtureId, FormationId, Player } from '../model/types.ts';
import { createRng, seedFromString } from '../random/rng.ts';
import { formationById } from '../tactics/formations.ts';
import type { PitchSlot, RunningMatch } from '../match/minutes.ts';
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

export const LIVE_MOVE_KINDS = ['sub', 'formation'] as const;

export type LiveMoveKind = (typeof LIVE_MOVE_KINDS)[number];

/** Замена или перестройка в управляемой команде на указанной минуте. */
export type LiveMove =
  | { readonly kind: 'sub'; readonly minute: number; readonly slot: number; readonly benchIndex: number }
  | { readonly kind: 'formation'; readonly minute: number; readonly formationId: FormationId };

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
  return {
    fixtureId: fixture.id,
    homeId: fixture.homeId,
    awayId: fixture.awayId,
    managedHome: fixture.homeId === state.managedClubId,
    rngState: seedFromString(`${matchDay.rngState}:${fixture.id}`),
    match: beginMatch(matchSideOf(home), matchSideOf(away)),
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

/** Доигрывает матч до финального свистка. */
export function finishLive(live: LiveRound): LiveRound {
  return advanceLive(live, MINUTES_PER_MATCH - live.match.minute);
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

/** Статистика по ходу матча для табло: удары и владение хозяев. */
export interface LiveStats {
  readonly homeShots: number;
  readonly awayShots: number;
  readonly homePossession: number;
}

export function liveStats(live: LiveRound): LiveStats {
  // Итог матча считается без мутации состояния: его же формулы — и на середине.
  const report = endMatch(live.match);
  return { homeShots: report.homeShots, awayShots: report.awayShots, homePossession: report.homePossession };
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
      live =
        move.kind === 'sub'
          ? liveSubstitute(live, move.slot, move.benchIndex)
          : liveFormation(live, move.formationId);
    }
    if (minute < snapshot.minute) {
      live = advanceLive(live);
    }
  }
  return live;
}
