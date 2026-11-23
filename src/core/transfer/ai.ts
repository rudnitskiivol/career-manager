/**
 * Рынок ИИ-клубов. Такт рынка — день: в открытое окно в среднем
 * AI_BUYERS_PER_WEEK клубов в неделю выходят на рынок, как раньше за тур.
 * Выбор дня и клуба — единственное место, где нужен PRNG, сама сделка
 * считается детерминированно.
 * Сделки между ИИ исполняются сразу, предложения по игрокам клуба игрока ждут
 * его ответа во входящих.
 */
import type { ClubId, League } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import { applyDeal } from './apply.ts';
import { bestTarget } from './market.ts';
import { checkOffer, dealOfOffer, respondToOffer } from './offer.ts';
import type { TransferDeal, TransferKind, TransferOffer, TransferState } from './types.ts';
import { offerId } from './types.ts';
import { isWindowOpen } from './window.ts';
import { willJoin } from './value.ts';

/** Сколько клубов в среднем выходит на рынок за неделю открытого окна. */
export const AI_BUYERS_PER_WEEK = 3;

/** Через сколько дней непринятое предложение снимается. */
export const OFFER_LIFETIME_DAYS = 14;

export interface MarketDay<T extends League = League> {
  /** Лига или мир после сделок дня: тип входа сохраняется. */
  readonly world: T;
  readonly transfer: TransferState;
}

/** Дорогую цель ИИ предпочитает арендовать, а не покупать. */
function kindFor(price: number, budget: number): TransferKind {
  return price * 2 > budget ? 'loan' : 'buy';
}

/** Живые входящие: просроченные и попавшие в закрытое окно снимаются. */
function aliveIncoming(
  incoming: readonly TransferOffer[],
  day: number,
): readonly TransferOffer[] {
  if (!isWindowOpen(day)) {
    return [];
  }
  return incoming.filter((offer) => day - offer.day < OFFER_LIFETIME_DAYS);
}

/** Такт рынка в указанный день: предложения ИИ и сделки между ИИ-клубами. */
export function runMarketDay<T extends League>(
  league: T,
  transfer: TransferState,
  day: number,
  rng: Rng,
  managedClubId: ClubId,
): MarketDay<T> {
  const incoming = [...aliveIncoming(transfer.incoming, day)];
  if (!isWindowOpen(day)) {
    return { world: league, transfer: { ...transfer, incoming, talks: [] } };
  }

  let current = league;
  const deals: TransferDeal[] = [...transfer.deals];
  let no = transfer.nextOfferNo;
  if (rng.nextInt(1, 7) > AI_BUYERS_PER_WEEK) {
    return { world: league, transfer: { ...transfer, incoming } };
  }
  const buyers = shuffle(
    rng,
    league.clubs.map((club) => club.id),
  )
    .filter((id) => id !== managedClubId)
    .slice(0, 1);

  for (const buyerId of buyers) {
    const buyer = current.clubs.find((club) => club.id === buyerId);
    if (buyer === undefined) {
      continue;
    }
    const target = bestTarget(current, buyer);
    if (target === undefined || incoming.some((one) => one.playerId === target.player.id)) {
      continue;
    }
    const seller = current.clubs.find((club) => club.id === target.clubId);
    // На покупку вниз по пирамиде игрок может не согласиться, на аренду — согласиться.
    const buyRefused = seller !== undefined && !willJoin(current, seller, buyer, target.player, 'buy');
    const kind = buyRefused ? 'loan' : kindFor(target.price, buyer.budget.transfer);
    const offer: TransferOffer = {
      id: offerId(no),
      kind,
      playerId: target.player.id,
      fromClubId: target.clubId,
      toClubId: buyer.id,
      fee: kind === 'buy' ? target.price : target.loanPrice,
      wage: target.wage,
      day,
    };
    no += 1;

    if (target.clubId === managedClubId) {
      // Отступные клуб тренера не обсуждает: заплатившему игрок уходит сразу.
      const clause = target.player.contract.releaseClause;
      const triggered =
        kind === 'buy' && clause !== undefined && offer.fee >= clause && checkOffer(current, offer) === 'ok';
      const deal = triggered ? dealOfOffer(current, offer) : undefined;
      if (deal === undefined) {
        incoming.push(offer);
        continue;
      }
      current = applyDeal(current, deal);
      deals.push(deal);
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

  return { world: current, transfer: { ...transfer, incoming, deals, nextOfferNo: no } };
}
