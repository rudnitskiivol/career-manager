import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { advanceDay } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason, isMatchDay, playMatchDay } from '../season/season.ts';
import { acceptIncoming, haggleIncoming } from '../season/transfers.ts';
import {
  askBuyer,
  BUYER_MARGIN_MAX_PCT,
  BUYER_MARGIN_MIN_PCT,
  buyerInterest,
  buyerLimit,
  HAGGLE_PATIENCE,
  hagglePatience,
} from './haggle.ts';
import type { TransferOffer } from './types.ts';

const dataset = parseLeagueDataset(datasetJson);

/** Сезон в день первого предложения (по умолчанию — покупки), на которое можно ответить. */
function withOffer(seed: number, anyKind = false): { state: SeasonState; offer: TransferOffer; buyer: Club; player: Player } {
  let state = createSeason(generateLeague(dataset, seed), seed);
  for (let step = 0; step < 200; step += 1) {
    const offer = state.transfer.incoming.find((one) => anyKind || one.kind === 'buy');
    if (offer !== undefined) {
      const buyer = state.world.clubs.find((club) => club.id === offer.toClubId) as Club;
      const player = state.world.clubs.flatMap((club) => club.squad).find((one) => one.id === offer.playerId) as Player;
      // Богатый покупатель: проверяется торг, а не остаток бюджета.
      const rich = { ...buyer, budget: { transfer: offer.fee * 10, wage: buyer.budget.wage } };
      const world = { ...state.world, clubs: state.world.clubs.map((club) => (club.id === buyer.id ? rich : club)) };
      return { state: { ...state, world }, offer, buyer: rich, player };
    }
    state = isMatchDay(state) ? playMatchDay(state) : advanceDay(state).season;
  }
  throw new Error('За 200 шагов ни одного предложения');
}

const { state, offer, buyer, player } = withOffer(1);
const limit = buyerLimit(offer, buyer, player);
const letterOf = (season: SeasonState) => season.mail.letters.find((letter) => letter.offerId === offer.id);
const liveOffer = (season: SeasonState) => season.transfer.incoming.find((one) => one.id === offer.id);
const budgetOf = (season: SeasonState, id: string) =>
  season.world.clubs.find((club) => club.id === id)?.budget.transfer ?? 0;

describe('торг за своего игрока', () => {
  it('потолок покупателя — в пределах 5–25% от первой суммы и не больше его бюджета', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const one = withOffer(seed, true);
      const top = buyerLimit(one.offer, one.buyer, one.player);
      expect(top).toBeGreaterThanOrEqual(one.offer.fee);
      expect(top).toBeLessThanOrEqual(Math.trunc((one.offer.fee * (100 + BUYER_MARGIN_MAX_PCT)) / 100));
      expect(top + 25_000).toBeGreaterThan(Math.trunc((one.offer.fee * (100 + BUYER_MARGIN_MIN_PCT)) / 100));
      expect(['low', 'medium', 'high']).toContain(buyerInterest(one.buyer, one.player));
    }
    const poor = { ...buyer, budget: { ...buyer.budget, transfer: offer.fee + 25_000 } };
    expect(buyerLimit(offer, poor, player)).toBeLessThanOrEqual(offer.fee + 25_000);
  });

  it('запрос в пределах потолка — сделка на сумму запроса, письмо принято', () => {
    expect(limit).toBeGreaterThan(offer.fee);
    const outcome = haggleIncoming(state, offer.id, limit);
    expect(outcome.reply).toEqual({ kind: 'agreed', amount: limit });
    const deal = outcome.season.transfer.deals.at(-1);
    expect(deal?.playerId).toBe(offer.playerId);
    expect(deal?.fee).toBe(limit);
    expect(liveOffer(outcome.season)).toBeUndefined();
    expect(letterOf(outcome.season)).toMatchObject({ resolution: 'accepted', value: limit });
    expect(budgetOf(state, buyer.id) - budgetOf(outcome.season, buyer.id)).toBe(limit);
    expect(haggleIncoming(state, offer.id, limit)).toEqual(outcome);
  });

  it('чуть выше потолка — покупатель поднимает предложение, письмо называет новую сумму', () => {
    const outcome = haggleIncoming(state, offer.id, limit + 25_000);
    expect(outcome.reply.kind).toBe('raised');
    const raised = liveOffer(outcome.season) as TransferOffer;
    expect(raised.fee).toBeGreaterThan(offer.fee);
    expect(raised.fee).toBeLessThan(limit);
    expect(raised.haggle).toEqual({ opening: offer.fee, rounds: 1 });
    expect(hagglePatience(raised)).toBe(HAGGLE_PATIENCE - 1);
    expect(letterOf(outcome.season)?.value).toBe(raised.fee);
    expect(letterOf(outcome.season)?.resolution).toBeUndefined();
    // Потолок от торга не растёт: он считается от первой суммы.
    expect(buyerLimit(raised, buyer, player)).toBe(limit);
    expect(acceptIncoming(outcome.season, offer.id).transfer.deals.at(-1)?.fee).toBe(raised.fee);
  });

  it('у потолка — «последнее слово»: сумма прежняя, предложение в силе', () => {
    const step = askBuyer(state.world, { ...offer, fee: limit, haggle: { opening: offer.fee, rounds: 1 } }, limit + 25_000, state.date);
    expect(step.reply).toEqual({ kind: 'final', amount: limit });
    expect(step.offer.fee).toBe(limit);
  });

  it('жадность тратит терпение, на третьем отказе клуб уходит', () => {
    const greedy = offer.fee * 3;
    let current = state;
    for (let round = 1; round < HAGGLE_PATIENCE; round += 1) {
      const outcome = haggleIncoming(current, offer.id, greedy);
      expect(outcome.reply).toEqual({ kind: 'greedy', amount: offer.fee });
      current = outcome.season;
    }
    const last = haggleIncoming(current, offer.id, greedy);
    expect(last.reply.kind).toBe('walked-away');
    expect(liveOffer(last.season)).toBeUndefined();
    expect(letterOf(last.season)?.resolution).toBe('withdrawn');
    expect(last.season.transfer.deals).toEqual(state.transfer.deals);
    expect(haggleIncoming(last.season, offer.id, greedy).reply).toEqual({ kind: 'closed', reason: 'missing' });
  });

  it('закрытое окно и пустой кошелёк не тратят терпение', () => {
    const october = { ...state, date: 70 };
    expect(haggleIncoming(october, offer.id, limit)).toEqual({ season: october, reply: { kind: 'closed', reason: 'window' } });
    const broke: SeasonState = {
      ...state,
      world: {
        ...state.world,
        clubs: state.world.clubs.map((club) =>
          club.id === buyer.id ? { ...club, budget: { ...club.budget, transfer: offer.fee - 1 } } : club,
        ),
      },
    };
    expect(haggleIncoming(broke, offer.id, limit).reply).toEqual({ kind: 'closed', reason: 'budget' });
    // Принять такое предложение тоже нельзя: клуб ушёл бы в минус.
    const late = acceptIncoming(broke, offer.id);
    expect(late.transfer.deals).toEqual(broke.transfer.deals);
    expect(letterOf(late)?.resolution).toBe('expired');
  });

  it('сейв помнит торг, сейв версии 33 читается без него', () => {
    const mid = haggleIncoming(state, offer.id, limit + 25_000).season;
    const save = { seed: 1, clubId: mid.managedClubId, season: mid, dataset };
    expect(parseSave(serializeSave(save)).season).toEqual(mid);
    const root = JSON.parse(serializeSave({ ...save, season: state })) as { version: number };
    root.version = 33;
    expect(parseSave(canonicalJson(root)).season).toEqual(state);
  });
});
