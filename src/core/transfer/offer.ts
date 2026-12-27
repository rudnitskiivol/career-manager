/**
 * Переговоры. Ответ владельца не случаен: он определяется ценой, лимитами
 * составов и бюджетом покупателя, поэтому один и тот же торг всегда сходится
 * одинаково. Случайность нужна только ИИ при выборе цели, см. ai.ts.
 */
import type { Club, League, Player } from '../model/types.ts';
import type { OfferReason, OfferVerdict, TransferDeal, TransferOffer } from './types.ts';
import { canAccept, canRelease, loanRefusal, priceOf, wageDemand, willJoin } from './value.ts';
import { isWindowOpen } from './window.ts';

/** Доля запрашиваемой суммы, с которой владелец начинает торговаться, в процентах. */
export const HAGGLE_FLOOR_PCT = 75;

export interface OfferParties {
  readonly seller: Club;
  readonly buyer: Club;
  readonly player: Player;
}

/** Участники предложения; undefined, если кого-то нет в лиге или состав не тот. */
export function partiesOf(league: League, offer: TransferOffer): OfferParties | undefined {
  const seller = league.clubs.find((club) => club.id === offer.fromClubId);
  const buyer = league.clubs.find((club) => club.id === offer.toClubId);
  if (seller === undefined || buyer === undefined || seller.id === buyer.id) {
    return undefined;
  }
  const player = seller.squad.find((one) => one.id === offer.playerId);
  return player === undefined ? undefined : { seller, buyer, player };
}

/**
 * Формальная проверка предложения: окно, бюджеты, лимиты составов.
 * Цена здесь не смотрится — ею занимается respondToOffer. Без `wages`
 * зарплата не проверяется: в переговорах тренера её решает контракт.
 */
export function checkOffer(league: League, offer: TransferOffer, wages = true): OfferReason {
  if (!Number.isInteger(offer.fee) || offer.fee < 0 || !Number.isInteger(offer.wage)) {
    return 'missing';
  }
  const parties = partiesOf(league, offer);
  if (parties === undefined) {
    return 'missing';
  }
  if (!isWindowOpen(offer.day)) {
    return 'window';
  }
  if (offer.fee > parties.buyer.budget.transfer) {
    return 'budget';
  }
  if (wages && offer.wage > parties.buyer.budget.wage) {
    return 'wage';
  }
  if (wages && offer.wage < wageDemand(parties.player)) {
    return 'salary';
  }
  if (!canAccept(parties.buyer)) {
    return 'squad-full';
  }
  if (!willJoin(league, parties.seller, parties.buyer, parties.player, offer.kind)) {
    return 'step-down';
  }
  if (parties.player.retiring === true) {
    return 'retiring';
  }
  return canRelease(parties.seller, parties.player) ? 'ok' : 'squad-small';
}

/**
 * Проверка вместе со словом ИИ-владельца: аренду он даёт не всякому. Отдельно
 * от checkOffer, потому что своих игроков тренер отдаёт по собственному решению.
 */
export function checkOwner(league: League, offer: TransferOffer, wages = true): OfferReason {
  const reason = checkOffer(league, offer, wages);
  if (reason !== 'ok' || offer.kind !== 'loan') {
    return reason;
  }
  const { seller, buyer, player } = partiesOf(league, offer) as OfferParties;
  return loanRefusal(league, seller, buyer, player) ?? 'ok';
}

/** Ответ ИИ-владельца: согласие, встречная цена или отказ. */
export function respondToOffer(league: League, offer: TransferOffer): OfferVerdict {
  const reason = checkOwner(league, offer);
  if (reason !== 'ok') {
    return { status: 'rejected', reason };
  }
  const parties = partiesOf(league, offer) as OfferParties;
  const price = priceOf(offer.kind, parties.player, parties.seller);
  if (offer.fee >= price) {
    return { status: 'accepted', reason: 'ok' };
  }
  if (offer.fee * 100 >= price * HAGGLE_FLOOR_PCT) {
    return { status: 'countered', reason: 'price', counterFee: price };
  }
  return { status: 'rejected', reason: 'price' };
}

/** Сделка по принятому предложению. */
export function dealOfOffer(league: League, offer: TransferOffer): TransferDeal | undefined {
  const parties = partiesOf(league, offer);
  if (parties === undefined) {
    return undefined;
  }
  return {
    day: offer.day,
    kind: offer.kind,
    playerId: offer.playerId,
    playerName: parties.player.name,
    fromClubId: offer.fromClubId,
    toClubId: offer.toClubId,
    fee: offer.fee,
    wage: offer.wage,
  };
}
