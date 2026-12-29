/**
 * Рынок ИИ-клубов. Такт рынка — день: в открытое окно на каждые
 * CLUBS_PER_BUYER_DRAW клубов мира в среднем AI_BUYERS_PER_WEEK покупателей
 * в неделю, поэтому рынок мира из многих стран так же оживлён на клуб, как
 * рынок одной лиги.
 * Выбор дня и клуба — единственное место, где нужен PRNG, сама сделка
 * считается детерминированно.
 * Сделки между ИИ исполняются сразу, предложения по игрокам клуба игрока ждут
 * его ответа во входящих.
 */
import type { Club, ClubId, League, Player, PlayerId } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import { applyDeal } from './apply.ts';
import type { MarketEntry } from './market.ts';
import { bestTargetFrom, bestTargetIn, clubEntries, upgradeGain } from './market.ts';
import { checkOffer, dealOfOffer, respondToOffer } from './offer.ts';
import type { TransferDeal, TransferKind, TransferOffer, TransferState } from './types.ts';
import { offerId, withoutPlayer } from './types.ts';
import { isWindowOpen } from './window.ts';
import { squadStrength } from '../model/generate.ts';
import { LISTED_FEE_MAX_PCT, LISTED_FEE_MIN_PCT, listedFee, LOAN_LEVEL_GAP, loanFee, loanRefusal, wageDemand, willJoin } from './value.ts';

/** Сколько клубов в среднем выходит на рынок за неделю открытого окна — на CLUBS_PER_BUYER_DRAW клубов. */
export const AI_BUYERS_PER_WEEK = 3;

/**
 * На столько клубов мира — один дневной жребий покупателя. Темп рынка
 * подобран на лиге из 20 клубов; в ней жребий, как и прежде, один.
 */
export const CLUBS_PER_BUYER_DRAW = 20;

/**
 * Раз в столько дней открытого окна (в среднем) какой-то ИИ-клуб присматривается
 * именно к составу тренера. Лучшую цель покупатель ищет по всему миру, и в мире
 * из сотен клубов клуб тренера почти никогда не оказывается лучшим — без этого
 * интереса предложений за его игроков нет, как в плейтесте 2026-12.
 */
export const INTEREST_DAYS = 14;

/**
 * Раз в столько дней открытого окна (в среднем) за выставленным тренером
 * игроком приходит клуб — по каждому списку отдельно.
 */
export const LISTED_DAYS = 6;

/** Сколько предложений по одному выставленному игроку лежит одновременно: остальные клубы ждут ответа. */
export const LISTED_OFFERS_MAX = 3;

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
  let incoming = [...aliveIncoming(transfer.incoming, day)];
  if (!isWindowOpen(day)) {
    return { world: league, transfer: { ...transfer, incoming, talks: [] } };
  }

  let current = league;
  const deals: TransferDeal[] = [...transfer.deals];
  let no = transfer.nextOfferNo;
  let buyerCount = 0;
  for (let draw = 0; draw < Math.ceil(league.clubs.length / CLUBS_PER_BUYER_DRAW); draw += 1) {
    if (rng.nextInt(1, 7) <= AI_BUYERS_PER_WEEK) {
      buyerCount += 1;
    }
  }
  // Без покупателей перемешивания нет: в лиге из 20 клубов PRNG тратится как прежде.
  const buyers =
    buyerCount === 0
      ? []
      : shuffle(
          rng,
          league.clubs.map((club) => club.id),
        )
          .filter((id) => id !== managedClubId)
          .slice(0, buyerCount);

  // Закрытый тренером игрок рынку не виден. Отступные сильнее запрета: клуб обещал их
  // в контракте, и заплативший полную сумму забирает игрока как прежде.
  const blocked = new Set(transfer.blocked);
  const isOpen = (entry: MarketEntry): boolean => {
    const clause = entry.player.contract.releaseClause;
    return (
      entry.clubId !== managedClubId ||
      !blocked.has(entry.player.id) ||
      (clause !== undefined && entry.price >= clause)
    );
  };

  // Игроки на продажу по клубам: сделка заменяет объекты лишь затронутых клубов,
  // списки остальных годны весь день — пересобирать их на каждого покупателя дорого.
  const entriesByClub = new Map<ClubId, { readonly club: Club; readonly entries: readonly MarketEntry[] }>();
  const entriesOf = (club: Club): readonly MarketEntry[] => {
    const cached = entriesByClub.get(club.id);
    if (cached !== undefined && cached.club === club) {
      return cached.entries;
    }
    // Покупатель ищет тех, без кого клуб обойдётся, — игроков вне основы: иначе лучшие
    // игроки сильных клубов уходят в аренду к слабым и разрыв в дивизионах тает.
    // К основе тренера присматривается только интерес к его составу (INTEREST_DAYS).
    const entries = clubEntries(club).filter(
      (entry) => !club.tactics.lineup.includes(entry.player.id) && isOpen(entry),
    );
    entriesByClub.set(club.id, { club, entries });
    return entries;
  };

  // Перешедшего в этом сезоне клуб не перепродаёт: в основу новичок попадает только
  // к матчу, и без этого его гоняли бы по клубам по нескольку раз за окно.
  const moved = new Set(deals.map((deal) => deal.playerId));
  const settle = (deal: TransferDeal): void => {
    current = applyDeal(current, deal);
    deals.push(deal);
    moved.add(deal.playerId);
    if (deal.fromClubId === managedClubId) {
      // Ушедший по отступным: остальные клубы опоздали.
      incoming = incoming.filter((one) => one.playerId !== deal.playerId);
    }
  };

  /** Предложение по игроку тренера — во входящие; отступные клуб не обсуждает: заплатившему игрок уходит сразу. */
  const offerToCoach = (offer: TransferOffer, player: Player): void => {
    const clause = player.contract.releaseClause;
    const triggered =
      offer.kind === 'buy' && clause !== undefined && offer.fee >= clause && checkOffer(current, offer) === 'ok';
    const deal = triggered ? dealOfOffer(current, offer) : undefined;
    if (deal !== undefined) {
      settle(deal);
    } else if (!blocked.has(player.id)) {
      incoming.push(offer);
    }
  };

  /** Предложение покупателя: игроку тренера — во входящие, между ИИ — сделка сразу. */
  const approach = (buyer: Club, target: MarketEntry): void => {
    const seller = current.clubs.find((club) => club.id === target.clubId);
    // На покупку вниз по пирамиде игрок может не согласиться, на аренду — согласиться.
    const buyRefused = seller !== undefined && !willJoin(current, seller, buyer, target.player, 'buy');
    // Не отдают в аренду — покупают: цена в бюджет помещается. Тренер о своих решает сам.
    const loanRefused =
      seller !== undefined &&
      seller.id !== managedClubId &&
      loanRefusal(current, seller, buyer, target.player) !== undefined;
    const kind = buyRefused ? 'loan' : loanRefused ? 'buy' : kindFor(target.price, buyer.budget.transfer);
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
      offerToCoach(offer, target.player);
      return;
    }
    if (respondToOffer(current, offer).status !== 'accepted') {
      return;
    }
    const deal = dealOfOffer(current, offer);
    if (deal === undefined) {
      return;
    }
    settle(deal);
  };

  for (const buyerId of buyers) {
    const buyer = current.clubs.find((club) => club.id === buyerId);
    if (buyer === undefined) {
      continue;
    }
    const target = bestTargetFrom(
      current,
      buyer,
      current.clubs
        .filter((club) => club.id !== buyer.id)
        .flatMap(entriesOf)
        .filter((entry) => !moved.has(entry.player.id)),
      managedClubId,
    );
    if (target === undefined || incoming.some((one) => one.playerId === target.player.id)) {
      continue;
    }
    approach(buyer, target);
  }

  // Интерес к составу тренера: первый по жребию клуб, которому есть кого у него взять.
  // За новичком этого сезона не приходят: его только что выбрали сами.
  const settled = (entry: MarketEntry): boolean => isOpen(entry) && !moved.has(entry.player.id);
  if (managedClubId !== '' && rng.nextInt(1, INTEREST_DAYS) === 1) {
    for (const suitorId of shuffle(
      rng,
      current.clubs.map((club) => club.id),
    )) {
      const suitor = current.clubs.find((club) => club.id === suitorId);
      const target = suitor === undefined ? undefined : bestTargetIn(current, suitor, managedClubId, settled);
      if (suitor === undefined || target === undefined) {
        continue;
      }
      if (!incoming.some((one) => one.playerId === target.player.id)) {
        approach(suitor, target);
      }
      break;
    }
  }

  // Выставленные тренером. Пока списки пусты, PRNG не тратится: прежние сезоны идут как шли.
  const seekBuyer = (playerId: PlayerId, kind: TransferKind): void => {
    if (rng.nextInt(1, LISTED_DAYS) !== 1) {
      return;
    }
    const player = current.clubs.find((club) => club.id === managedClubId)?.squad.find((one) => one.id === playerId);
    const waiting = incoming.filter((one) => one.playerId === playerId);
    if (player === undefined || waiting.length >= LISTED_OFFERS_MAX) {
      return;
    }
    const fee =
      kind === 'buy' ? listedFee(player, rng.nextInt(LISTED_FEE_MIN_PCT, LISTED_FEE_MAX_PCT)) : loanFee(player);
    for (const suitorId of shuffle(
      rng,
      current.clubs.map((club) => club.id),
    )) {
      const suitor = current.clubs.find((club) => club.id === suitorId) as Club;
      const offer: TransferOffer = {
        id: offerId(no),
        kind,
        playerId,
        fromClubId: managedClubId,
        toClubId: suitorId,
        fee,
        wage: wageDemand(player),
        day,
      };
      // Игрок нужен, если он не слабее лучшего на своей позиции; в аренду берут по своему уровню.
      const wanted =
        upgradeGain(suitor, player) >= 0 &&
        (kind === 'buy' || player.overall - squadStrength(suitor) <= LOAN_LEVEL_GAP);
      if (!wanted || waiting.some((one) => one.toClubId === suitorId) || checkOffer(current, offer) !== 'ok') {
        continue;
      }
      no += 1;
      offerToCoach(offer, player);
      return;
    }
  };
  for (const playerId of transfer.saleList) {
    seekBuyer(playerId, 'buy');
  }
  for (const playerId of transfer.loanList) {
    seekBuyer(playerId, 'loan');
  }

  const sold = deals.slice(transfer.deals.length).filter((deal) => deal.fromClubId === managedClubId);
  const lists = sold.reduce((state, deal) => withoutPlayer(state, deal.playerId), transfer);
  return { world: current, transfer: { ...lists, incoming, deals, nextOfferNo: no } };
}
