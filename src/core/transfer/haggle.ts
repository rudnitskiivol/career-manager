/**
 * Торг за своего игрока: ИИ-клуб прислал предложение, тренер просит больше.
 * Зеркало покупки (`talks.ts`): у покупателя есть потолок, который он не
 * называет, и терпение на HAGGLE_PATIENCE запросов. Потолок следует из того,
 * насколько игрок усилит покупателя. Уйти клуб может после любого отказа: риск
 * растёт с жадностью запроса, иначе два первых запроса были бы бесплатными.
 * Жребий — из ключа предложения, а не из PRNG сезона: перезагрузка не помогает.
 */
import { clampInt } from '../model/rating.ts';
import type { Club, League, Player } from '../model/types.ts';
import { createRng, seedFromString } from '../random/rng.ts';
import { upgradeGain, UPGRADE_MARGIN } from './market.ts';
import { checkOffer, HAGGLE_FLOOR_PCT, partiesOf } from './offer.ts';
import type { OfferReason, TransferOffer } from './types.ts';

/** Сколько запросов покупатель выслушает; на последнем отказе он уходит. */
export const HAGGLE_PATIENCE = 3;

/** Насколько выше первой суммы покупатель готов подняться, проценты. */
export const BUYER_MARGIN_MIN_PCT = 5;
export const BUYER_MARGIN_MAX_PCT = 25;
/** Прибавка к потолку за каждый пункт усиления сверх повода для покупки. */
export const BUYER_MARGIN_PER_GAIN_PCT = 2;

/** Риск ухода после отказа, проценты: за каждый процент запроса сверх потолка и за каждый прошлый отказ. */
export const WALK_PER_OVER_PCT = 2;
export const WALK_PER_ROUND_PCT = 15;

const FEE_STEP = 25_000;

/**
 * `agreed` — согласен, игрок уходит; `raised` — поднял своё предложение;
 * `final` — больше не даст, но прежняя сумма в силе; `greedy` — запрос слишком
 * велик, предложение в силе; `walked-away` — клуб ушёл, предложение снято; `closed` — сделка сейчас невозможна (`reason`), терпение не тратится.
 */
export const HAGGLE_REPLIES = ['agreed', 'raised', 'final', 'greedy', 'walked-away', 'closed'] as const;

export type HaggleReplyKind = (typeof HAGGLE_REPLIES)[number];

export interface HaggleReply {
  readonly kind: HaggleReplyKind;
  /** Сумма сделки или предложение, которое теперь в силе. */
  readonly amount?: number;
  readonly reason?: OfferReason;
}

export interface HaggleStep {
  readonly offer: TransferOffer;
  readonly reply: HaggleReply;
}

export const INTEREST_LEVELS = ['low', 'medium', 'high'] as const;

export type InterestLevel = (typeof INTEREST_LEVELS)[number];

function marginPct(buyer: Club, player: Player): number {
  const beyond = upgradeGain(buyer, player) - UPGRADE_MARGIN;
  return clampInt(
    BUYER_MARGIN_MIN_PCT + beyond * BUYER_MARGIN_PER_GAIN_PCT,
    BUYER_MARGIN_MIN_PCT,
    BUYER_MARGIN_MAX_PCT,
  );
}

/** Интерес покупателя словом: подсказка тренеру, насколько смело просить. */
export function buyerInterest(buyer: Club, player: Player): InterestLevel {
  const pct = marginPct(buyer, player);
  return pct >= 19 ? 'high' : pct >= 11 ? 'medium' : 'low';
}

/** Сколько запросов покупатель ещё выслушает. */
export function hagglePatience(offer: TransferOffer): number {
  return HAGGLE_PATIENCE - (offer.haggle?.rounds ?? 0);
}

/** Потолок покупателя: наценка от первой суммы, но не больше его бюджета и не ниже нынешней. */
export function buyerLimit(offer: TransferOffer, buyer: Club, player: Player): number {
  const opening = offer.haggle?.opening ?? offer.fee;
  const wanted = Math.trunc((opening * (100 + marginPct(buyer, player))) / 100);
  const affordable = Math.min(wanted, buyer.budget.transfer);
  return Math.max(Math.trunc(affordable / FEE_STEP) * FEE_STEP, offer.fee);
}

/** С какой вероятностью покупатель уйдёт, отказав в запросе `ask`, проценты. */
export function walkAwayPct(offer: TransferOffer, limit: number, ask: number): number {
  const refused = offer.haggle?.rounds ?? 0;
  if (refused + 1 >= HAGGLE_PATIENCE) {
    return 100;
  }
  const over = Math.trunc(((ask - limit) * 100) / Math.max(limit, 1));
  return clampInt(over * WALK_PER_OVER_PCT + refused * WALK_PER_ROUND_PCT, 0, 100);
}

/** Один жребий на отказ: больший запрос никогда не безопаснее меньшего. */
function walksAway(offer: TransferOffer, limit: number, ask: number): boolean {
  const key = `haggle:${offer.id}:${offer.playerId}:${offer.haggle?.opening ?? offer.fee}:${offer.haggle?.rounds ?? 0}`;
  return createRng(seedFromString(key)).nextInt(1, 100) <= walkAwayPct(offer, limit, ask);
}

/**
 * Запрос тренера `ask` по входящему предложению. В пределах потолка — согласие
 * на запрос; выше — покупатель либо уходит, либо идёт навстречу на половину
 * пути до потолка, либо держится прежней суммы.
 */
export function askBuyer(league: League, offer: TransferOffer, ask: number, day: number): HaggleStep {
  const today = { ...offer, day };
  const parties = partiesOf(league, today);
  if (parties === undefined || !Number.isInteger(ask) || ask < 0) {
    return { offer, reply: { kind: 'closed', reason: 'missing' } };
  }
  const reason = checkOffer(league, today);
  if (reason !== 'ok') {
    return { offer, reply: { kind: 'closed', reason } };
  }
  const limit = buyerLimit(offer, parties.buyer, parties.player);
  if (ask <= limit) {
    // Просить меньше предложенного бессмысленно: действует большая из сумм.
    const fee = Math.max(ask, offer.fee);
    return { offer: { ...offer, fee }, reply: { kind: 'agreed', amount: fee } };
  }
  const haggle = { opening: offer.haggle?.opening ?? offer.fee, rounds: (offer.haggle?.rounds ?? 0) + 1 };
  if (walksAway(offer, limit, ask)) {
    return { offer: { ...offer, haggle }, reply: { kind: 'walked-away' } };
  }
  if (ask * HAGGLE_FLOOR_PCT > limit * 100) {
    return { offer: { ...offer, haggle }, reply: { kind: 'greedy', amount: offer.fee } };
  }
  const middle = Math.trunc((offer.fee + limit) / 2 / FEE_STEP) * FEE_STEP;
  return middle > offer.fee
    ? { offer: { ...offer, fee: middle, haggle }, reply: { kind: 'raised', amount: middle } }
    : { offer: { ...offer, haggle }, reply: { kind: 'final', amount: offer.fee } };
}
