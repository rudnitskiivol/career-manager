/**
 * Просьбы игроков и обещания тренера. Недовольный игрок основы без игрового
 * времени просит места в составе письмом со сроком. Тренер обещает — мораль
 * растёт, но обещание надо сдержать за несколько туров; отказывает — мораль
 * падает. Нарушенное обещание бьёт сильнее отказа, промолчать — почти как
 * отказать. Ответ игрок помнит: после просьбы он долго не приходит снова, а
 * после нарушенного обещания — до конца сезона; дальше недовольство ведёт к
 * просьбе о трансфере. Всё детерминировано: случайности здесь нет.
 */
import type { PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { resolveLineup } from '../tactics/lineup.ts';
import { seasonStartDay } from '../time/date.ts';
import { corePlayers, MORALE_MAX, MORALE_MIN } from './morale.ts';
import type { LetterDraft } from './mail.ts';
import { resolveOffer, sendMail } from './mail.ts';
import type { SeasonState } from './season.ts';

/** Ниже этой морали игрок основы идёт к тренеру. */
export const REQUEST_MORALE = 45;
/** Дней на ответ. */
export const REQUEST_DUE_DAYS = 7;
/** За сколько туров обещание надо выполнить и сколько раз выпустить игрока в старте. */
export const PLEDGE_ROUNDS = 5;
export const PLEDGE_STARTS = 2;
/** Столько минут в матче засчитываются как место в составе. */
export const START_MINUTES = 45;
/**
 * После просьбы игрок столько дней не приходит снова, каким бы ни был ответ:
 * иначе недовольный запасной просил бы место после каждого тура.
 */
export const REQUEST_COOLDOWN_DAYS = 56;

export const PROMISE_MORALE = 10;
export const REFUSE_MORALE = -8;
export const IGNORE_MORALE = -10;
export const KEPT_MORALE = 6;
export const BROKEN_MORALE = -20;

export interface PlayerRequest {
  readonly id: string;
  readonly playerId: PlayerId;
  /** День просьбы: по нему ищется письмо. */
  readonly day: number;
}

export interface Pledge {
  readonly playerId: PlayerId;
  /** Последний тур, в котором обещание ещё можно выполнить. */
  readonly deadlineRound: number;
  /** Сколько раз игрок уже вышел в старте с момента обещания. */
  readonly starts: number;
}

export function requestId(playerId: PlayerId, day: number): string {
  return `request-${playerId}-${day}`;
}

/** Состояние с изменённой моралью одного игрока клуба тренера. */
function withMorale(state: SeasonState, playerId: PlayerId, delta: number): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id !== state.managedClubId
          ? club
          : {
              ...club,
              squad: club.squad.map((player) =>
                player.id === playerId
                  ? { ...player, morale: clampInt(player.morale + delta, MORALE_MIN, MORALE_MAX) }
                  : player,
              ),
            },
      ),
    },
  };
}

/**
 * Кто сейчас не придёт с просьбой. Память берётся из почты, а не из отдельного
 * поля сейва: недавняя просьба — ответ уже получен; нарушенное в этом сезоне
 * обещание — тренеру больше не верят, дальше только просьба о трансфере.
 */
function quietPlayers(state: SeasonState): Set<PlayerId> {
  const seasonStart = seasonStartDay(state.seasonNo);
  const quiet = new Set<PlayerId>();
  for (const letter of state.mail.letters) {
    if (letter.playerId === undefined) continue;
    const recent = letter.kind === 'player-request' && state.date - letter.day < REQUEST_COOLDOWN_DAYS;
    const broken = letter.kind === 'pledge-broken' && letter.day >= seasonStart;
    if (recent || broken) quiet.add(letter.playerId);
  }
  return quiet;
}

/**
 * Новая просьба: самый недовольный игрок основы, если у него нет открытой
 * просьбы, действующего обещания и свежего ответа. Не больше одной просьбы за раз.
 */
export function newRequest(state: SeasonState): { season: SeasonState; drafts: LetterDraft[] } {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined || !state.career.employed) {
    return { season: state, drafts: [] };
  }
  const busy = new Set([
    ...state.requests.map((one) => one.playerId),
    ...state.pledges.map((one) => one.playerId),
    ...quietPlayers(state),
  ]);
  const core = corePlayers(club);
  const unhappy = club.squad
    .filter(
      (player) =>
        core.has(player.id) &&
        !busy.has(player.id) &&
        player.morale < REQUEST_MORALE &&
        player.injuryDaysLeft === 0,
    )
    .sort((a, b) => a.morale - b.morale || (a.id < b.id ? -1 : 1))[0];
  if (unhappy === undefined) {
    return { season: state, drafts: [] };
  }
  const request: PlayerRequest = {
    id: requestId(unhappy.id, state.date),
    playerId: unhappy.id,
    day: state.date,
  };
  return {
    season: { ...state, requests: [...state.requests, request] },
    drafts: [
      {
        day: state.date,
        kind: 'player-request',
        clubId: club.id,
        playerId: unhappy.id,
        playerName: unhappy.name,
        offerId: request.id,
        value: unhappy.morale,
        dueDay: state.date + REQUEST_DUE_DAYS - 1,
      },
    ],
  };
}

/** Ответ на просьбу: обещать место в составе или отказать. */
export function answerRequest(state: SeasonState, id: string, promise: boolean): SeasonState {
  const request = state.requests.find((one) => one.id === id);
  if (request === undefined) {
    return state;
  }
  const answered: SeasonState = {
    ...state,
    requests: state.requests.filter((one) => one.id !== id),
    pledges: promise
      ? [
          ...state.pledges,
          { playerId: request.playerId, deadlineRound: state.nextRound + PLEDGE_ROUNDS - 1, starts: 0 },
        ]
      : state.pledges,
    mail: resolveOffer(state.mail, id, promise ? 'accepted' : 'rejected'),
  };
  return withMorale(answered, request.playerId, promise ? PROMISE_MORALE : REFUSE_MORALE);
}

/** Просьбы, оставшиеся без ответа до срока: снимаются, мораль падает. */
export function ignoredRequests(before: SeasonState, after: SeasonState): SeasonState {
  const kept = new Set(after.requests.map((one) => one.id));
  let state = after;
  for (const request of before.requests) {
    if (!kept.has(request.id)) {
      state = withMorale(state, request.playerId, IGNORE_MORALE);
    }
  }
  return state;
}

/**
 * Обещания после тура: игрок в старте засчитывается, выполненное обещание
 * поднимает мораль, просроченное — роняет её сильнее отказа. Письма о
 * выполненном и нарушенном обещании идут в день тура.
 */
export function settlePledges(state: SeasonState, playedRound: number): SeasonState {
  if (state.pledges.length === 0) {
    return state;
  }
  const own = state.fixtures.find(
    (fixture) =>
      fixture.round === playedRound &&
      (fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId),
  );
  const started = new Set(
    (own?.ratings ?? []).filter((one) => one.minutes >= START_MINUTES).map((one) => one.playerId),
  );
  const names = new Map(
    state.world.clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)),
  );
  let next: SeasonState = state;
  const pledges: Pledge[] = [];
  const drafts: LetterDraft[] = [];
  for (const pledge of state.pledges) {
    const starts = pledge.starts + (started.has(pledge.playerId) ? 1 : 0);
    const letter = {
      day: state.date,
      clubId: state.managedClubId,
      playerId: pledge.playerId,
      playerName: names.get(pledge.playerId) ?? pledge.playerId,
    };
    if (starts >= PLEDGE_STARTS) {
      next = withMorale(next, pledge.playerId, KEPT_MORALE);
      drafts.push({ ...letter, kind: 'pledge-kept' });
    } else if (playedRound >= pledge.deadlineRound) {
      next = withMorale(next, pledge.playerId, BROKEN_MORALE);
      drafts.push({ ...letter, kind: 'pledge-broken' });
    } else {
      pledges.push({ ...pledge, starts });
    }
  }
  return { ...next, pledges, mail: sendMail(next.mail, drafts) };
}

/** Ход обещания для интерфейса: предматч, управление командой. */
export interface PledgeStatus {
  readonly playerId: PlayerId;
  readonly starts: number;
  readonly needed: number;
  readonly deadlineRound: number;
  /** Туров до срока, включая ближайший. */
  readonly roundsLeft: number;
  /** Без старта в ближайшем туре обещание уже не выполнить. */
  readonly urgent: boolean;
}

export function pledgeStatuses(state: SeasonState): PledgeStatus[] {
  return state.pledges.map((pledge) => {
    const roundsLeft = Math.max(pledge.deadlineRound - state.nextRound + 1, 0);
    return {
      playerId: pledge.playerId,
      starts: pledge.starts,
      needed: PLEDGE_STARTS,
      deadlineRound: pledge.deadlineRound,
      roundsLeft,
      urgent: PLEDGE_STARTS - pledge.starts >= roundsLeft,
    };
  });
}

/**
 * Обещания, которые сгорят в ближайшем туре: игрок здоров, но не в стартовом
 * составе, а туров на нужные старты больше нет. На них «До события» встаёт.
 */
export function pledgesAtRisk(state: SeasonState): PlayerId[] {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined) {
    return [];
  }
  const starters = new Set(resolveLineup(club).map((player) => player.id));
  const fit = new Set(
    club.squad
      .filter((player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0)
      .map((player) => player.id),
  );
  return pledgeStatuses(state)
    .filter((one) => one.urgent && fit.has(one.playerId) && !starters.has(one.playerId))
    .map((one) => one.playerId);
}
