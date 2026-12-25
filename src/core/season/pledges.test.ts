import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { advanceDay, eventStep, playRound, playSeason, toMatchDay } from './day.ts';
import { corePlayers } from './morale.ts';
import {
  answerRequest,
  BROKEN_MORALE,
  IGNORE_MORALE,
  ignoredRequests,
  KEPT_MORALE,
  newRequest,
  PLEDGE_ROUNDS,
  PLEDGE_STARTS,
  PROMISE_MORALE,
  pledgesAtRisk,
  pledgeStatuses,
  REFUSE_MORALE,
  REQUEST_COOLDOWN_DAYS,
  REQUEST_MORALE,
  settlePledges,
} from './pledges.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, playMatchDay } from './season.ts';
import { resolveLineup } from '../tactics/lineup.ts';
import { seasonStartDay } from '../time/date.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);

const own = (state: SeasonState): Club =>
  state.world.clubs.find((club) => club.id === state.managedClubId) as Club;
const playerOf = (state: SeasonState, id: string): Player =>
  own(state).squad.find((player) => player.id === id) as Player;

function withMorale(state: SeasonState, id: string, morale: number): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) => ({
        ...club,
        squad: club.squad.map((player) => (player.id === id ? { ...player, morale } : player)),
      })),
    },
  };
}

/** Недовольный игрок основы и день после тура: на нём игрок приходит с просьбой. */
function unhappy(): { state: SeasonState; playerId: string } {
  const afterRound = playRound(fresh);
  const playerId = [...corePlayers(own(afterRound))][0] as string;
  return { state: withMorale(afterRound, playerId, REQUEST_MORALE - 10), playerId };
}

describe('просьба игрока', () => {
  it('недовольный игрок основы просит места на следующий день после тура', () => {
    const { state, playerId } = unhappy();
    const step = advanceDay(state);
    expect(step.stop).toBe('mail');
    expect(step.season.requests).toEqual([expect.objectContaining({ playerId })]);
    const letter = step.season.mail.letters.find((one) => one.kind === 'player-request');
    expect(letter).toMatchObject({ kind: 'player-request', playerId, offerId: step.season.requests[0]?.id });
    expect(letter?.dueDay).toBeGreaterThan(step.season.date);
  });

  it('довольный состав ни о чём не просит', () => {
    const afterRound = playRound(fresh);
    const calm: SeasonState = {
      ...afterRound,
      world: {
        ...afterRound.world,
        clubs: afterRound.world.clubs.map((club) => ({
          ...club,
          squad: club.squad.map((player) => ({ ...player, morale: 70 })),
        })),
      },
    };
    expect(advanceDay(calm).season.requests).toEqual([]);
  });

  it('обещание поднимает мораль и заводит обещание, отказ опускает', () => {
    const { state, playerId } = unhappy();
    const asked = advanceDay(state).season;
    const id = asked.requests[0]?.id as string;
    const base = playerOf(asked, playerId).morale;

    const promised = answerRequest(asked, id, true);
    expect(playerOf(promised, playerId).morale).toBe(base + PROMISE_MORALE);
    expect(promised.requests).toEqual([]);
    expect(promised.pledges).toEqual([
      { playerId, deadlineRound: asked.nextRound + PLEDGE_ROUNDS - 1, starts: 0 },
    ]);
    expect(promised.mail.letters.find((one) => one.offerId === id)?.resolution).toBe('accepted');

    const refused = answerRequest(asked, id, false);
    expect(playerOf(refused, playerId).morale).toBe(base + REFUSE_MORALE);
    expect(refused.pledges).toEqual([]);
    expect(refused.mail.letters.find((one) => one.offerId === id)?.resolution).toBe('rejected');
  });

  it('просьба без ответа снимается с потерей морали', () => {
    const { state, playerId } = unhappy();
    const asked = advanceDay(state).season;
    const dropped = { ...asked, requests: [] };
    const after = ignoredRequests(asked, dropped);
    expect(playerOf(after, playerId).morale).toBe(playerOf(asked, playerId).morale + IGNORE_MORALE);
  });
});

describe('обещание', () => {
  /** Состояние после тура `round` с обещанием и оценками своего матча. */
  function afterRound(starts: readonly string[], pledgeStarts: number, deadlineRound: number) {
    const state = playRound(fresh);
    // Игрок, у которого есть оценка за свой матч тура: его минуты и подменяем.
    const ownFixture = state.fixtures.find((fixture) => fixture.ratings !== undefined);
    const playerId = ownFixture?.ratings?.find((one) => one.clubId === state.managedClubId)
      ?.playerId as string;
    const fixtures = state.fixtures.map((fixture) =>
      fixture.ratings === undefined
        ? fixture
        : {
            ...fixture,
            ratings: fixture.ratings.map((one) =>
              one.playerId === playerId ? { ...one, minutes: starts.includes(playerId) ? 90 : 0 } : one,
            ),
          },
    );
    const pledged: SeasonState = {
      ...state,
      fixtures,
      pledges: [{ playerId, deadlineRound, starts: pledgeStarts }],
    };
    return { pledged, playerId };
  }

  it('выход в старте засчитывается, нужное число стартов — выполнено', () => {
    const { pledged, playerId } = afterRound([], 0, 5);
    const { pledged: once } = afterRound([playerId], 0, 5);
    expect(settlePledges(once, 1).pledges).toEqual([{ playerId, deadlineRound: 5, starts: 1 }]);
    const { pledged: done } = afterRound([playerId], PLEDGE_STARTS - 1, 5);
    const kept = settlePledges(done, 1);
    expect(kept.pledges).toEqual([]);
    expect(playerOf(kept, playerId).morale).toBe(playerOf(done, playerId).morale + KEPT_MORALE);
    expect(kept.mail.letters.at(-1)?.kind).toBe('pledge-kept');
    expect(settlePledges(pledged, 1).pledges).toEqual([{ playerId, deadlineRound: 5, starts: 0 }]);
  });

  it('срок прошёл без стартов — обещание нарушено и бьёт сильнее отказа', () => {
    const { pledged, playerId } = afterRound([], 0, 1);
    const broken = settlePledges(pledged, 1);
    expect(broken.pledges).toEqual([]);
    expect(playerOf(broken, playerId).morale).toBe(
      Math.max(playerOf(pledged, playerId).morale + BROKEN_MORALE, 0),
    );
    expect(broken.mail.letters.at(-1)?.kind).toBe('pledge-broken');
    expect(BROKEN_MORALE).toBeLessThan(REFUSE_MORALE);
  });

  it('травма или дисквалификация в туре сдвигает срок, а не срывает обещание', () => {
    const { pledged, playerId } = afterRound([], 1, 1);
    const waited = settlePledges(pledged, 1, new Set([playerId]));
    expect(waited.pledges).toEqual([{ playerId, deadlineRound: 2, starts: 1 }]);
    expect(playerOf(waited, playerId).morale).toBe(playerOf(pledged, playerId).morale);
    expect(waited.mail).toEqual(pledged.mail);
  });

  it('тур, пропущенный из-за карточки, в срок не идёт и в полном шаге тура', () => {
    const start = toMatchDay(playRound(fresh));
    const playerId = resolveLineup(own(start))[5]?.id as string;
    const banned: SeasonState = {
      ...start,
      pledges: [{ playerId, deadlineRound: start.nextRound, starts: PLEDGE_STARTS - 1 }],
      world: {
        ...start.world,
        clubs: start.world.clubs.map((club) => ({
          ...club,
          squad: club.squad.map((player) => (player.id === playerId ? { ...player, suspendedMatches: 1 } : player)),
        })),
      },
    };
    expect(pledgeStatuses(banned)).toEqual([expect.objectContaining({ urgent: false, sidelined: true })]);
    expect(pledgesAtRisk(banned)).toEqual([]);
    const after = playMatchDay(banned);
    // Карточка отбыта, обещание живо и снова горит: следующий тур — последний.
    expect(playerOf(after, playerId).suspendedMatches).toBe(0);
    expect(after.pledges).toEqual([
      { playerId, deadlineRound: start.nextRound + 1, starts: PLEDGE_STARTS - 1 },
    ]);
    expect(after.mail.letters.some((letter) => letter.kind === 'pledge-broken')).toBe(false);
  });

  it('проданному игроку обещание снимается без письма', () => {
    const { pledged, playerId } = afterRound([], 0, 1);
    const sold: SeasonState = {
      ...pledged,
      world: {
        ...pledged.world,
        clubs: pledged.world.clubs.map((club) => ({
          ...club,
          squad: club.squad.filter((player) => player.id !== playerId),
        })),
      },
    };
    const after = settlePledges(sold, 1);
    expect(after.pledges).toEqual([]);
    expect(after.mail).toEqual(sold.mail);
  });

  it('до срока без стартов обещание остаётся в силе', () => {
    const { pledged } = afterRound([], 0, 5);
    expect(settlePledges(pledged, 1).pledges).toHaveLength(1);
  });
});

describe('память просьб', () => {
  const asksOf = (state: SeasonState, playerId: string) =>
    newRequest(state).drafts.filter((draft) => draft.playerId === playerId);

  it('после ответа игрок не просит снова, пока не пройдёт пауза', () => {
    const { state, playerId } = unhappy();
    const asked = advanceDay(state).season;
    const refused = withMorale(
      answerRequest(asked, asked.requests[0]?.id as string, false),
      playerId,
      REQUEST_MORALE - 10,
    );
    expect(asksOf(refused, playerId)).toEqual([]);
    expect(asksOf({ ...refused, date: refused.date + REQUEST_COOLDOWN_DAYS - 2 }, playerId)).toEqual([]);
    // Пауза считается от дня просьбы, а не от ответа.
    const later = { ...refused, date: asked.date + REQUEST_COOLDOWN_DAYS };
    expect(asksOf(later, playerId)).toHaveLength(1);
  });

  it('нарушенное обещание — до конца сезона без просьб, в новом сезоне можно снова', () => {
    const { state, playerId } = unhappy();
    const broken: SeasonState = withMorale(
      {
        ...state,
        mail: {
          ...state.mail,
          letters: [
            ...state.mail.letters,
            { id: 'mail-broken', day: state.date, kind: 'pledge-broken', read: true, playerId },
          ],
        },
      },
      playerId,
      REQUEST_MORALE - 10,
    );
    expect(asksOf({ ...broken, date: broken.date + REQUEST_COOLDOWN_DAYS * 3 }, playerId)).toEqual([]);
    const next = { ...broken, seasonNo: broken.seasonNo + 1, date: seasonStartDay(broken.seasonNo + 1) };
    expect(asksOf(next, playerId)).toHaveLength(1);
  });

  it('сезон без ответов: игрок просит не чаще раза в восемь недель', () => {
    const season = playSeason(fresh);
    const asks = new Map<string, number[]>();
    for (const letter of season.mail.letters) {
      if (letter.kind !== 'player-request' || letter.playerId === undefined) continue;
      asks.set(letter.playerId, [...(asks.get(letter.playerId) ?? []), letter.day]);
    }
    for (const days of asks.values()) {
      days.slice(1).forEach((day, index) => {
        expect(day - (days[index] as number)).toBeGreaterThanOrEqual(REQUEST_COOLDOWN_DAYS);
      });
      // Сезон — около 300 дней: больше пяти просьб одного игрока не помещается.
      expect(days.length).toBeLessThanOrEqual(5);
    }
    // Тот же сезон тот же: память просьб не вносит случайности.
    expect(playSeason(fresh).mail.letters.filter((one) => one.kind === 'player-request')).toEqual(
      season.mail.letters.filter((one) => one.kind === 'player-request'),
    );
  });
});

describe('обещание в «До события»', () => {
  /** После тура, все довольны (никто не просит), обещание запасному сгорает в следующем туре. */
  function burning(): { state: SeasonState; playerId: string } {
    const played = playRound(fresh);
    const calm: SeasonState = {
      ...played,
      world: {
        ...played.world,
        clubs: played.world.clubs.map((club) => ({
          ...club,
          squad: club.squad.map((player) => ({ ...player, morale: 70 })),
        })),
      },
    };
    const starters = new Set(resolveLineup(own(calm)).map((player) => player.id));
    const playerId = own(calm).squad.find(
      (player) => !starters.has(player.id) && player.injuryDaysLeft === 0 && player.suspendedMatches === 0,
    )?.id as string;
    return { state: { ...calm, pledges: [{ playerId, deadlineRound: calm.nextRound, starts: 0 }] }, playerId };
  }

  it('ход обещания: старты, туры до срока, последний шанс', () => {
    const { state, playerId } = burning();
    expect(pledgeStatuses(state)).toEqual([
      { playerId, starts: 0, needed: PLEDGE_STARTS, deadlineRound: state.nextRound, roundsLeft: 1, urgent: true, sidelined: false },
    ]);
    const roomy = { ...state, pledges: [{ playerId, deadlineRound: state.nextRound + 4, starts: 0 }] };
    expect(pledgeStatuses(roomy)[0]).toMatchObject({ roundsLeft: 5, urgent: false });
    expect(pledgesAtRisk(roomy)).toEqual([]);
  });

  it('встаёт в день тура, где горит обещание, и играет тур, когда кнопку жмут снова', () => {
    const { state, playerId } = burning();
    expect(pledgesAtRisk(state)).toEqual([playerId]);
    // По дороге может встать письмо с ответом (предложение по игроку) — идём дальше, как игрок.
    let stopped = eventStep(state);
    for (let guard = 0; stopped.stop === 'mail' && guard < 10; guard += 1) {
      stopped = eventStep(stopped.season);
    }
    expect(stopped.stop).toBe('pledge');
    expect(isMatchDay(stopped.season)).toBe(true);
    expect(stopped.season.nextRound).toBe(state.nextRound);
    // Тренер видел предупреждение: второе нажатие играет тур, обещание сгорает.
    const played = eventStep(stopped.season);
    expect(played.season.nextRound).toBe(state.nextRound + 1);
    expect(played.season.mail.letters.some((one) => one.kind === 'pledge-broken' && one.playerId === playerId)).toBe(true);
  });

  it('обещанный в составе — «До события» не встаёт', () => {
    const { state, playerId } = burning();
    const club = own(state);
    const lineup = [playerId, ...club.tactics.lineup.slice(1)];
    const placed: SeasonState = {
      ...state,
      world: {
        ...state.world,
        clubs: state.world.clubs.map((one) =>
          one.id === club.id ? { ...one, tactics: { ...one.tactics, lineup } } : one,
        ),
      },
    };
    expect(pledgesAtRisk(placed)).toEqual([]);
    let step = eventStep(placed);
    for (let guard = 0; step.stop === 'mail' && guard < 10; guard += 1) {
      step = eventStep(step.season);
    }
    expect(step.stop).not.toBe('pledge');
    expect(step.season.nextRound).toBe(placed.nextRound + 1);
  });
});
