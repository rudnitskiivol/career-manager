/**
 * Рынок ИИ-клубов. За тур на рынок выходит несколько клубов: выбор клубов —
 * единственное место, где нужен PRNG, сама сделка считается детерминированно.
 * Сделки между ИИ исполняются сразу, предложения по игрокам клуба игрока ждут
 * его ответа во входящих.
 */
import type { ClubId, League } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import { applyDeal } from './apply.ts';
import { bestTarget } from './market.ts';
import { dealOfOffer, respondToOffer } from './offer.ts';
import type { TransferDeal, TransferKind, TransferOffer, TransferState } from './types.ts';
import { offerId } from './types.ts';
import { isWindowOpen } from './window.ts';

/** Сколько клубов выходит на рынок за тур. */
export const AI_OFFERS_PER_ROUND = 3;

/** Через сколько туров непринятое предложение снимается. */
export const OFFER_LIFETIME_ROUNDS = 2;

export interface MarketRound {
  readonly league: League;
  readonly transfer: TransferState;
}

/** Дорогую цель ИИ предпочитает арендовать, а не покупать. */
function kindFor(price: number, budget: number): TransferKind {
  return price * 2 > budget ? 'loan' : 'buy';
}

/** Живые входящие: просроченные и попавшие в закрытое окно снимаются. */
function aliveIncoming(
  incoming: readonly TransferOffer[],
  round: number,
): readonly TransferOffer[] {
  if (!isWindowOpen(round)) {
    return [];
  }
  return incoming.filter((offer) => round - offer.round < OFFER_LIFETIME_ROUNDS);
}

/** Шаг рынка перед туром: предложения ИИ и сделки между ИИ-клубами. */
export function runMarketRound(
  league: League,
  transfer: TransferState,
  round: number,
  rng: Rng,
  managedClubId: ClubId,
): MarketRound {
  const incoming = [...aliveIncoming(transfer.incoming, round)];
  if (!isWindowOpen(round)) {
    return { league, transfer: { ...transfer, incoming } };
  }

  let current = league;
  const deals: TransferDeal[] = [...transfer.deals];
  let no = transfer.nextOfferNo;
  const buyers = shuffle(
    rng,
    league.clubs.map((club) => club.id),
  )
    .filter((id) => id !== managedClubId)
    .slice(0, AI_OFFERS_PER_ROUND);

  for (const buyerId of buyers) {
    const buyer = current.clubs.find((club) => club.id === buyerId);
    if (buyer === undefined) {
      continue;
    }
    const target = bestTarget(current, buyer);
    if (target === undefined || incoming.some((one) => one.playerId === target.player.id)) {
      continue;
    }
    const kind = kindFor(target.price, buyer.budget.transfer);
    const offer: TransferOffer = {
      id: offerId(no),
      kind,
      playerId: target.player.id,
      fromClubId: target.clubId,
      toClubId: buyer.id,
      fee: kind === 'buy' ? target.price : target.loanPrice,
      wage: target.wage,
      round,
    };
    no += 1;

    if (target.clubId === managedClubId) {
      incoming.push(offer);
      continue;
    }
    if (respondToOffer(current, offer).status !== 'accepted') {
      continue;
    }
    const deal = dealOfOffer(current, offer);
    if (deal === undefined) {
      continue;
    }
    current = applyDeal(current, deal);
    deals.push(deal);
  }

  return { league: current, transfer: { incoming, deals, nextOfferNo: no } };
}
