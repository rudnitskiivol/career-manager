/**
 * Пресс-конференция после матча. На следующий день после тура тренера ждут
 * журналисты: похвалить команду, потребовать большего или промолчать. Ответ
 * сдвигает мораль всего состава и немного — доверие совета; уместность
 * зависит от результата: хвалить после разгрома — расписаться в равнодушии,
 * требовать после победы — обидеть команду. Молчание ничего не меняет.
 */
import type { FixtureId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { RoundOutcome } from '../career/trust.ts';
import { matchOutcome, withTrust } from '../career/trust.ts';
import { MORALE_MAX, MORALE_MIN } from './morale.ts';
import type { LetterDraft } from './mail.ts';
import { resolveOffer } from './mail.ts';
import type { SeasonState } from './season.ts';

export const PRESS_ANSWERS = ['praise', 'demand', 'silent'] as const;
export type PressAnswer = (typeof PRESS_ANSWERS)[number];

/** Дней на ответ: пресса ждёт недолго. */
export const PRESS_DUE_DAYS = 2;
/** Пресса собирается после разгромов, а между ними — раз в столько туров. */
export const PRESS_EVERY_ROUNDS = 5;
export const PRESS_MARGIN = 2;

/** Матч, о котором хочет поговорить пресса: разница в два мяча или плановый тур. */
export function pressWorthy(homeGoals: number, awayGoals: number, round: number): boolean {
  return Math.abs(homeGoals - awayGoals) >= PRESS_MARGIN || round % PRESS_EVERY_ROUNDS === 0;
}

export interface PressConference {
  readonly id: string;
  readonly fixtureId: FixtureId;
}

export interface PressEffect {
  readonly morale: number;
  readonly trust: number;
}

/** Сдвиг морали состава и доверия совета по исходу матча и ответу. */
export const PRESS_EFFECTS: Readonly<Record<RoundOutcome, Record<PressAnswer, PressEffect>>> = {
  win: { praise: { morale: 3, trust: 0 }, demand: { morale: -2, trust: 1 }, silent: { morale: 0, trust: 0 } },
  draw: { praise: { morale: 1, trust: 0 }, demand: { morale: 1, trust: 0 }, silent: { morale: 0, trust: 0 } },
  loss: { praise: { morale: -2, trust: -1 }, demand: { morale: 2, trust: 1 }, silent: { morale: 0, trust: 0 } },
};

export function pressId(fixtureId: FixtureId): string {
  return `press-${fixtureId}`;
}

/** Пресс-конференция по последнему сыгранному матчу клуба тренера. */
export function newConference(state: SeasonState): { season: SeasonState; drafts: LetterDraft[] } {
  if (!state.career.employed) {
    return { season: state, drafts: [] };
  }
  const own = state.fixtures.find(
    (fixture) =>
      fixture.round === state.nextRound - 1 &&
      fixture.result !== undefined &&
      (fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId),
  );
  const result = own?.result;
  if (own === undefined || result === undefined || !pressWorthy(result.homeGoals, result.awayGoals, own.round)) {
    return { season: state, drafts: [] };
  }
  const conference: PressConference = { id: pressId(own.id), fixtureId: own.id };
  return {
    season: { ...state, conferences: [...state.conferences, conference] },
    drafts: [
      {
        day: state.date,
        kind: 'press-conference',
        clubId: own.homeId === state.managedClubId ? own.awayId : own.homeId,
        fixtureId: own.id,
        offerId: conference.id,
        dueDay: state.date + PRESS_DUE_DAYS - 1,
      },
    ],
  };
}

/** Ответ на пресс-конференции: мораль всего состава и доверие совета. */
export function answerConference(state: SeasonState, id: string, answer: PressAnswer): SeasonState {
  const conference = state.conferences.find((one) => one.id === id);
  const fixture = state.fixtures.find((one) => one.id === conference?.fixtureId);
  const outcome = fixture === undefined ? undefined : matchOutcome(fixture, state.managedClubId);
  if (conference === undefined || outcome === undefined) {
    return state;
  }
  const effect = PRESS_EFFECTS[outcome][answer];
  return {
    ...state,
    conferences: state.conferences.filter((one) => one.id !== id),
    mail: resolveOffer(state.mail, id, answer === 'silent' ? 'rejected' : 'accepted'),
    career: { ...state.career, trust: withTrust(state.career.trust, effect.trust) },
    league: {
      ...state.league,
      clubs: state.league.clubs.map((club) =>
        club.id !== state.managedClubId || effect.morale === 0
          ? club
          : {
              ...club,
              squad: club.squad.map((player) => ({
                ...player,
                morale: clampInt(player.morale + effect.morale, MORALE_MIN, MORALE_MAX),
              })),
            },
      ),
    },
  };
}
