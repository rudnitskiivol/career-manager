import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { advanceDay, playRound } from './day.ts';
import { corePlayers } from './morale.ts';
import {
  answerRequest,
  BROKEN_MORALE,
  IGNORE_MORALE,
  ignoredRequests,
  KEPT_MORALE,
  PLEDGE_ROUNDS,
  PLEDGE_STARTS,
  PROMISE_MORALE,
  REFUSE_MORALE,
  REQUEST_MORALE,
  settlePledges,
} from './pledges.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);

const own = (state: SeasonState): Club =>
  state.league.clubs.find((club) => club.id === state.managedClubId) as Club;
const playerOf = (state: SeasonState, id: string): Player =>
  own(state).squad.find((player) => player.id === id) as Player;

function withMorale(state: SeasonState, id: string, morale: number): SeasonState {
  return {
    ...state,
    league: {
      ...state.league,
      clubs: state.league.clubs.map((club) => ({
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
      league: {
        ...afterRound.league,
        clubs: afterRound.league.clubs.map((club) => ({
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

  it('до срока без стартов обещание остаётся в силе', () => {
    const { pledged } = afterRound([], 0, 5);
    expect(settlePledges(pledged, 1).pledges).toHaveLength(1);
  });
});
