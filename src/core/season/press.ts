/**
 * Пресс-конференция после матча. На следующий день после тура журналисты задают
 * два-три вопроса о том, что действительно произошло: сам матч, игрок, ход
 * сезона. На каждый есть тёплый, требовательный и нейтральный ответ. Тёплый и
 * требовательный тянут в разные стороны: раздевалку, одного игрока и совет;
 * нейтральный ничего не меняет. Вопросы выводятся из состояния без PRNG и
 * хранятся в конференции: ответ через день не должен их переписать.
 */
import type { ClubId, Fixture, FixtureId, Player, PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { RoundOutcome } from '../career/trust.ts';
import { matchOutcome, TRUST_JUDGE_ROUND, withTrust } from '../career/trust.ts';
import { objectiveMet } from '../career/objective.ts';
import { tablePosition } from '../league/table.ts';
import { corePlayers, MORALE_MAX, MORALE_MIN } from './morale.ts';
import type { LetterDraft } from './mail.ts';
import { resolveOffer } from './mail.ts';
import type { SeasonState } from './season.ts';
import { divisionTable, managedDivision } from './season.ts';

/** `praise` — тёплый ответ, `demand` — требовательный, `silent` — «без комментариев». */
export const PRESS_ANSWERS = ['praise', 'demand', 'silent'] as const;
export type PressAnswer = (typeof PRESS_ANSWERS)[number];

/**
 * О чём спрашивают. `match` — сам матч, есть всегда. Об игроке: `red` — удалён,
 * `hero` — лучший на поле, `poor` — провалил матч, `offer` — по нему есть
 * предложение, `benched` — игрок основы давно не выходит. О сезоне: `wins` и
 * `winless` — серии, `ahead` и `behind` — место против задачи совета, `next` —
 * ближайший соперник.
 */
export const PRESS_TOPICS = [
  'match',
  'red',
  'hero',
  'poor',
  'offer',
  'benched',
  'wins',
  'winless',
  'ahead',
  'behind',
  'next',
] as const;
export type PressTopic = (typeof PRESS_TOPICS)[number];

export interface PressQuestion {
  readonly topic: PressTopic;
  readonly playerId?: PlayerId;
  /** Имя на момент вопроса: к ответу игрок мог уйти. */
  readonly playerName?: string;
  /** Ближайший соперник у `next`. */
  readonly clubId?: ClubId;
  /** Число по смыслу: голы героя, длина серии, место в таблице. */
  readonly value?: number;
}

export interface PressConference {
  readonly id: string;
  readonly fixtureId: FixtureId;
  readonly questions: readonly PressQuestion[];
  /** Ответы на первые вопросы по порядку; конференция уходит с последним. */
  readonly answers: readonly PressAnswer[];
}

/** Дней на ответ: пресса ждёт недолго. */
export const PRESS_DUE_DAYS = 2;
/** Пресса собирается после разгромов, а между ними — раз в столько туров. */
export const PRESS_EVERY_ROUNDS = 5;
export const PRESS_MARGIN = 2;
/** Оценки матча в десятых, с которых об игроке спрашивают: лучший и провальный матч. */
export const HERO_RATING = 75;
export const POOR_RATING = 55;
/** Столько матчей подряд — уже серия. */
export const PRESS_STREAK = 3;
/** Об одном игроке не спрашивают снова столько дней; о запасном — вдвое дольше. */
export const PRESS_PLAYER_REST_DAYS = 28;

/** Матч, о котором хочет поговорить пресса: разница в два мяча или плановый тур. */
export function pressWorthy(homeGoals: number, awayGoals: number, round: number): boolean {
  return Math.abs(homeGoals - awayGoals) >= PRESS_MARGIN || round % PRESS_EVERY_ROUNDS === 0;
}

export interface PressEffect {
  /** Мораль всего состава. */
  readonly morale: number;
  /** Доверие совета. */
  readonly trust: number;
  /** Мораль игрока, о котором спросили, сверх общей. */
  readonly player: number;
}

const NOTHING: PressEffect = { morale: 0, trust: 0, player: 0 };

/** Ответ о самом матче: уместность зависит от результата. */
export const PRESS_EFFECTS: Readonly<Record<RoundOutcome, Record<PressAnswer, PressEffect>>> = {
  win: {
    praise: { morale: 3, trust: 0, player: 0 },
    demand: { morale: -2, trust: 1, player: 0 },
    silent: NOTHING,
  },
  draw: {
    praise: { morale: 1, trust: 0, player: 0 },
    demand: { morale: 1, trust: 0, player: 0 },
    silent: NOTHING,
  },
  loss: {
    praise: { morale: -2, trust: -1, player: 0 },
    demand: { morale: 2, trust: 1, player: 0 },
    silent: NOTHING,
  },
};

/** Ответы на остальные вопросы: у каждого тёплого и требовательного своя цена. */
export const PRESS_TOPIC_EFFECTS: Readonly<Record<Exclude<PressTopic, 'match'>, Record<PressAnswer, PressEffect>>> = {
  red: {
    praise: { morale: 0, trust: -1, player: 5 },
    demand: { morale: 1, trust: 0, player: -6 },
    silent: NOTHING,
  },
  hero: {
    praise: { morale: -1, trust: 0, player: 6 },
    demand: { morale: 1, trust: 0, player: -3 },
    silent: NOTHING,
  },
  poor: {
    praise: { morale: -1, trust: 0, player: 6 },
    demand: { morale: 1, trust: 0, player: -6 },
    silent: NOTHING,
  },
  offer: {
    praise: { morale: 0, trust: -1, player: 4 },
    demand: { morale: 0, trust: 1, player: -5 },
    silent: NOTHING,
  },
  benched: {
    praise: { morale: -1, trust: 0, player: 4 },
    demand: { morale: 1, trust: 0, player: -4 },
    silent: NOTHING,
  },
  wins: {
    praise: { morale: 2, trust: -1, player: 0 },
    demand: { morale: -1, trust: 1, player: 0 },
    silent: NOTHING,
  },
  winless: {
    praise: { morale: 2, trust: -1, player: 0 },
    demand: { morale: -1, trust: 1, player: 0 },
    silent: NOTHING,
  },
  ahead: {
    praise: { morale: 2, trust: -1, player: 0 },
    demand: { morale: -1, trust: 1, player: 0 },
    silent: NOTHING,
  },
  behind: {
    praise: { morale: 1, trust: -1, player: 0 },
    demand: { morale: -1, trust: 1, player: 0 },
    silent: NOTHING,
  },
  next: {
    praise: { morale: 1, trust: -1, player: 0 },
    demand: { morale: -1, trust: 1, player: 0 },
    silent: NOTHING,
  },
};

export function pressId(fixtureId: FixtureId): string {
  return `press-${fixtureId}`;
}

function ownMatches(state: SeasonState): Fixture[] {
  return state.fixtures
    .filter(
      (fixture) =>
        fixture.result !== undefined &&
        (fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId),
    )
    .sort((a, b) => b.date - a.date);
}

/** Сколько последних матчей подряд подходит под условие. */
function streak(matches: readonly Fixture[], clubId: string, fits: (outcome: RoundOutcome) => boolean): number {
  let length = 0;
  for (const match of matches) {
    const outcome = matchOutcome(match, clubId);
    if (outcome === undefined || !fits(outcome)) break;
    length += 1;
  }
  return length;
}

/** Вопросы об игроках: каждый повод, который дал этот матч, от громкого к тихому. */
function playerQuestions(state: SeasonState, fixture: Fixture): PressQuestion[] {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined) {
    return [];
  }
  // Память прессы — её же письма: в каждом записан игрок, о котором спрашивали.
  const askedWithin = (playerId: PlayerId, days: number): boolean =>
    state.mail.letters.some(
      (letter) =>
        letter.kind === 'press-conference' && letter.playerId === playerId && state.date - letter.day < days,
    );
  const ratings = (fixture.ratings ?? []).filter((one) => one.clubId === club.id);
  const inSquad = new Map(club.squad.map((player) => [player.id, player]));
  const ask = (topic: PressTopic, player: Player | undefined, value?: number): PressQuestion[] =>
    player === undefined
      ? []
      : [{ topic, playerId: player.id, playerName: player.name, ...(value === undefined ? {} : { value }) }];

  const sentOff = fixture.events?.find((event) => event.kind === 'red-card' && event.clubId === club.id)?.playerId;
  const byRating = [...ratings].sort((a, b) => b.rating - a.rating || (a.playerId < b.playerId ? -1 : 1));
  const best = byRating[0];
  const worst = byRating.filter((one) => one.playerId !== sentOff).at(-1);
  const offered = state.transfer.incoming.find((offer) => club.tactics.lineup.includes(offer.playerId))?.playerId;
  // Один пропуск — ротация, а не новость: спрашивают, когда игрока нет уже серию матчей.
  const last = ownMatches(state).slice(0, PRESS_STREAK);
  const played = new Set(last.flatMap((match) => (match.ratings ?? []).map((one) => one.playerId)));
  const core = corePlayers(club);
  const benched =
    last.length < PRESS_STREAK
      ? undefined
      : [...club.squad]
          .filter((player) => core.has(player.id) && !played.has(player.id) && player.injuryDaysLeft === 0 && player.suspendedMatches === 0)
          .filter((player) => !askedWithin(player.id, PRESS_PLAYER_REST_DAYS * 2))
          .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1))[0];
  const red = ask('red', sentOff === undefined ? undefined : inSquad.get(sentOff));
  const rest = [
    ...(best !== undefined && best.rating >= HERO_RATING ? ask('hero', inSquad.get(best.playerId), best.goals) : []),
    ...(worst !== undefined && worst.rating <= POOR_RATING ? ask('poor', inSquad.get(worst.playerId)) : []),
    ...ask('offer', offered === undefined ? undefined : inSquad.get(offered)),
    ...ask('benched', benched),
  ];
  return [...red, ...rest.filter((one) => !askedWithin(one.playerId as PlayerId, PRESS_PLAYER_REST_DAYS))];
}

/** Вопросы о сезоне: серия, ближайший соперник, а когда таблица уже не шум, — место против задачи. */
function seasonQuestions(state: SeasonState, fixture: Fixture): PressQuestion[] {
  const matches = ownMatches(state);
  const wins = streak(matches, state.managedClubId, (outcome) => outcome === 'win');
  const winless = streak(matches, state.managedClubId, (outcome) => outcome !== 'win');
  const questions: PressQuestion[] = [];
  if (wins >= PRESS_STREAK) questions.push({ topic: 'wins', value: wins });
  if (winless >= PRESS_STREAK) questions.push({ topic: 'winless', value: winless });
  if (fixture.round >= TRUST_JUDGE_ROUND) {
    const table = divisionTable(state.world, state.fixtures, managedDivision(state));
    const place = tablePosition(table, state.managedClubId);
    questions.push({ topic: objectiveMet(state.career.objective.targetPlace, place) ? 'ahead' : 'behind', value: place });
  }
  const next = state.fixtures
    .filter(
      (one) => one.result === undefined && (one.homeId === state.managedClubId || one.awayId === state.managedClubId),
    )
    .sort((a, b) => a.date - b.date)[0];
  if (next !== undefined) {
    questions.push({ topic: 'next', clubId: next.homeId === state.managedClubId ? next.awayId : next.homeId });
  }
  return questions;
}

/**
 * Вопросы конференции: о матче, об игроке и о сезоне. Удаление обсуждают
 * всегда; остальные поводы чередуются по турам, чтобы пресса не спрашивала
 * каждый раз одно и то же.
 */
export function pressQuestions(state: SeasonState, fixture: Fixture): PressQuestion[] {
  const pick = (options: readonly PressQuestion[]): PressQuestion[] => {
    const one = options[0]?.topic === 'red' ? options[0] : options[fixture.round % Math.max(options.length, 1)];
    return one === undefined ? [] : [one];
  };
  return [{ topic: 'match' }, ...pick(playerQuestions(state, fixture)), ...pick(seasonQuestions(state, fixture))];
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
  const questions = pressQuestions(state, own);
  const conference: PressConference = { id: pressId(own.id), fixtureId: own.id, questions, answers: [] };
  const about = questions.find((question) => question.playerId !== undefined);
  return {
    season: { ...state, conferences: [...state.conferences, conference] },
    drafts: [
      {
        day: state.date,
        kind: 'press-conference',
        clubId: own.homeId === state.managedClubId ? own.awayId : own.homeId,
        fixtureId: own.id,
        ...(about?.playerId === undefined ? {} : { playerId: about.playerId }),
        ...(about?.playerName === undefined ? {} : { playerName: about.playerName }),
        offerId: conference.id,
        dueDay: state.date + PRESS_DUE_DAYS - 1,
      },
    ],
  };
}

/** Вопрос, который ждёт ответа; undefined — конференция закончена. */
export function currentQuestion(conference: PressConference): PressQuestion | undefined {
  return conference.questions[conference.answers.length];
}

/** Что изменит ответ на вопрос после матча с таким исходом. */
export function pressEffect(question: PressQuestion, outcome: RoundOutcome, answer: PressAnswer): PressEffect {
  return question.topic === 'match' ? PRESS_EFFECTS[outcome][answer] : PRESS_TOPIC_EFFECTS[question.topic][answer];
}

/** Исход матча конференции глазами клуба тренера. */
export function conferenceOutcome(state: SeasonState, conference: PressConference): RoundOutcome | undefined {
  const fixture = state.fixtures.find((one) => one.id === conference.fixtureId);
  return fixture === undefined ? undefined : matchOutcome(fixture, state.managedClubId);
}

/**
 * Ответ на очередной вопрос: действует сразу. С последним ответом конференция
 * закрывается; письмо «без комментариев» — только если промолчали на всё.
 */
export function answerConference(state: SeasonState, id: string, answer: PressAnswer): SeasonState {
  const conference = state.conferences.find((one) => one.id === id);
  const question = conference === undefined ? undefined : currentQuestion(conference);
  const outcome = conference === undefined ? undefined : conferenceOutcome(state, conference);
  if (conference === undefined || question === undefined || outcome === undefined) {
    return state;
  }
  const effect = pressEffect(question, outcome, answer);
  const answers = [...conference.answers, answer];
  const done = answers.length >= conference.questions.length;
  return {
    ...state,
    conferences: done
      ? state.conferences.filter((one) => one.id !== id)
      : state.conferences.map((one) => (one.id === id ? { ...one, answers } : one)),
    mail: done
      ? resolveOffer(state.mail, id, answers.every((one) => one === 'silent') ? 'rejected' : 'accepted')
      : state.mail,
    career: { ...state.career, trust: withTrust(state.career.trust, effect.trust) },
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id !== state.managedClubId || (effect.morale === 0 && effect.player === 0)
          ? club
          : {
              ...club,
              squad: club.squad.map((player) => {
                const delta = effect.morale + (player.id === question.playerId ? effect.player : 0);
                return delta === 0
                  ? player
                  : { ...player, morale: clampInt(player.morale + delta, MORALE_MIN, MORALE_MAX) };
              }),
            },
      ),
    },
  };
}

/** Уйти от прессы: на все оставшиеся вопросы — «без комментариев». */
export function leaveConference(state: SeasonState, id: string): SeasonState {
  let current = state;
  while (current.conferences.some((one) => one.id === id)) {
    const next = answerConference(current, id, 'silent');
    if (next === current) break;
    current = next;
  }
  return current;
}
