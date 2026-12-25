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
  walkAwayPct,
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

  it('риск ухода растёт с жадностью и с каждым отказом, последний отказ — всегда уход', () => {
    expect(walkAwayPct(offer, limit, limit + 25_000)).toBeLessThan(10);
    const again = { ...offer, haggle: { opening: offer.fee, rounds: 1 } };
    const asks = [1, 5, 10, 20, 40, 60, 100].map((pct) => Math.trunc((limit * (100 + pct)) / 100));
    const first = asks.map((ask) => walkAwayPct(offer, limit, ask));
    expect([...first].sort((a, b) => a - b)).toEqual(first);
    expect(first.at(-1)).toBe(100);
    expect(asks.every((ask, index) => walkAwayPct(again, limit, ask) >= (first[index] ?? 0))).toBe(true);
    expect(walkAwayPct({ ...offer, haggle: { opening: offer.fee, rounds: HAGGLE_PATIENCE - 1 } }, limit, limit + 25_000)).toBe(100);
  });

  it('просить много дважды, а потом согласиться — хуже, чем просить в меру (Г18)', () => {
    // Доход от стратегии по одному предложению, но с разными жребиями: их задаёт id.
    const income = (pct: number, times: number) => {
      let sum = 0;
      for (let id = 1; id <= 300; id += 1) {
        let current: TransferOffer = { ...offer, id: `торг-${id}` };
        let got: number | undefined;
        for (let round = 0; round < times && got === undefined; round += 1) {
          const step = askBuyer(state.world, current, Math.trunc((offer.fee * (100 + pct)) / 100), state.date);
          current = step.offer;
          got = step.reply.kind === 'agreed' ? step.offer.fee : step.reply.kind === 'walked-away' ? 0 : undefined;
        }
        sum += got ?? current.fee;
      }
      return Math.trunc(sum / 300);
    };
    expect(income(50, 2)).toBeLessThan(offer.fee);
    expect(income(5, 1)).toBeGreaterThan(offer.fee);
    expect(income(5, 1)).toBeGreaterThan(income(50, 2));
  });

  it('втрое больше — клуб уходит сразу, предложение снято', () => {
    const greedy = offer.fee * 3;
    const last = haggleIncoming(state, offer.id, greedy);
    expect(haggleIncoming(state, offer.id, greedy)).toEqual(last);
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
