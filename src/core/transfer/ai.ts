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
import type { Club, ClubId, League } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import { applyDeal } from './apply.ts';
import type { MarketEntry } from './market.ts';
import { bestTargetFrom, bestTargetIn, clubEntries } from './market.ts';
import { checkOffer, dealOfOffer, respondToOffer } from './offer.ts';
import type { TransferDeal, TransferKind, TransferOffer, TransferState } from './types.ts';
import { offerId } from './types.ts';
import { isWindowOpen } from './window.ts';
import { loanRefusal, willJoin } from './value.ts';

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
      // Отступные клуб тренера не обсуждает: заплатившему игрок уходит сразу.
      const clause = target.player.contract.releaseClause;
      const triggered =
        kind === 'buy' && clause !== undefined && offer.fee >= clause && checkOffer(current, offer) === 'ok';
      const deal = triggered ? dealOfOffer(current, offer) : undefined;
      if (deal === undefined) {
        if (!blocked.has(target.player.id)) {
          incoming.push(offer);
        }
        return;
      }
      settle(deal);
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

  return { world: current, transfer: { ...transfer, incoming, deals, nextOfferNo: no } };
}
