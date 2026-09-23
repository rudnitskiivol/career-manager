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
import { runMarketRound } from '../transfer/ai.ts';
import type { SeasonState } from './season.ts';
import { isSeasonFinished, playRound } from './season.ts';

export interface LiveRound {
  readonly fixtureId: FixtureId;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  /** Управляемый клуб играет дома: от этого зависит, какой стороной командует тренер. */
  readonly managedHome: boolean;
  readonly rngState: number;
  readonly match: RunningMatch;
}

/**
 * Клубы на момент начала тура. Рынок работает до матчей, поэтому состав
 * пересчитывается тем же способом, что и в `playRound`: результат совпадает.
 */
function clubsAtRound(state: SeasonState): readonly Club[] {
  return runMarketRound(
    state.league,
    state.transfer,
    state.nextRound,
    createRng(state.rngState),
    state.managedClubId,
  ).league.clubs;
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
  const clubs = clubsAtRound(state);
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
    rngState: seedFromString(`${state.rngState}:${fixture.id}`),
    match: beginMatch(matchSideOf(home), matchSideOf(away)),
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
  return { ...live, match };
}

/** Смена формации по ходу матча: игроки остаются в слотах, меняются роли. */
export function liveFormation(live: LiveRound, formationId: FormationId): LiveRound {
  const match = cloneMatch(live.match);
  changeFormation(match, live.managedHome, formationById(formationId));
  return { ...live, match };
}

/** Что тренер видит на поле у своей команды. */
export function liveSlots(live: LiveRound): PitchSlot[] {
  return pitchSlots(live.match, live.managedHome);
}

export function liveBench(live: LiveRound): readonly Player[] {
  return benchOf(live.match, live.managedHome);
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
