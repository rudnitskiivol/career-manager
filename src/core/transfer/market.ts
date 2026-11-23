/**
 * Подбор целей на рынке. Порядок кандидатов фиксирован: сила, затем позиция,
 * затем идентификатор, — поэтому выбор ИИ и список в интерфейсе одинаковы
 * при одинаковом состоянии лиги.
 */
import type { Club, ClubId, League, Player, Position, World } from '../model/types.ts';
import { askingPrice, canRelease, loanFee, positionBest, wageDemand, willJoin } from './value.ts';

/** Игрок на рынке вместе с ценой его владельца. */
export interface MarketEntry {
  readonly player: Player;
  readonly clubId: ClubId;
  readonly clubShortName: string;
  readonly price: number;
  readonly loanPrice: number;
  readonly wage: number;
}

/** Цена покупки: запрос владельца, но не дороже отступных — их хватает без согласия. */
function entryOf(club: Club, player: Player): MarketEntry {
  const ask = askingPrice(player, club);
  const clause = player.contract.releaseClause;
  return {
    player,
    clubId: club.id,
    clubShortName: club.shortName,
    price: clause === undefined ? ask : Math.min(ask, clause),
    loanPrice: loanFee(player),
    wage: wageDemand(player),
  };
}

/** Кто выше в списке: сильнее, затем позиция по алфавиту, затем идентификатор. */
function compareEntries(a: MarketEntry, b: MarketEntry): number {
  if (a.player.overall !== b.player.overall) {
    return b.player.overall - a.player.overall;
  }
  if (a.player.position !== b.player.position) {
    return a.player.position < b.player.position ? -1 : 1;
  }
  return a.player.id < b.player.id ? -1 : 1;
}

/** Все игроки других клубов, которых владелец готов отпустить. */
export function marketEntries(league: League, buyerId: ClubId): MarketEntry[] {
  const entries: MarketEntry[] = [];
  for (const club of league.clubs) {
    if (club.id === buyerId) {
      continue;
    }
    for (const player of club.squad) {
      if (canRelease(club, player)) {
        entries.push(entryOf(club, player));
      }
    }
  }
  return entries.sort(compareEntries);
}

/** Насколько игрок усилит позицию покупателя: разница с его лучшим на позиции. */
export function upgradeGain(buyer: Club, player: Player): number {
  return player.overall - positionBest(buyer, player.position);
}

/** Минимальное усиление, ради которого ИИ выходит на рынок. */
export const UPGRADE_MARGIN = 3;

/**
 * Лучшая цель покупателя: усиление не меньше UPGRADE_MARGIN, цена и зарплата
 * помещаются в бюджет. При равном усилении берётся более сильный игрок.
 */
export function bestTarget(league: League, buyer: Club): MarketEntry | undefined {
  let best: MarketEntry | undefined;
  let bestGain = UPGRADE_MARGIN - 1;
  for (const entry of marketEntries(league, buyer.id)) {
    const gain = upgradeGain(buyer, entry.player);
    if (
      gain <= bestGain ||
      entry.price > buyer.budget.transfer ||
      entry.wage > buyer.budget.wage
    ) {
      continue;
    }
    // Игрок, который не пойдёт вниз по пирамиде, ИИ не интересен ни на покупку, ни на аренду.
    const seller = league.clubs.find((club) => club.id === entry.clubId) as Club;
    if (!willJoin(league, seller, buyer, entry.player, 'buy') && !willJoin(league, seller, buyer, entry.player, 'loan')) {
      continue;
    }
    bestGain = gain;
    best = entry;
  }
  return best;
}

export const MARKET_SORTS = ['overall', 'potential', 'price', 'age'] as const;

export type MarketSort = (typeof MARKET_SORTS)[number];

/** Условия поиска; отсутствующее поле не ограничивает. */
export interface MarketFilter {
  readonly position?: Position;
  readonly minAge?: number;
  readonly maxAge?: number;
  readonly minOverall?: number;
  readonly minPotential?: number;
  /** Предел запроса владельца на покупку. */
  readonly maxPrice?: number;
  readonly nationality?: string;
  /** Страна клуба-владельца; в лиге без стран не ограничивает. */
  readonly countryId?: string;
  /** Только те, чья цена и зарплата помещаются в бюджеты покупателя. */
  readonly affordable?: boolean;
  readonly sort?: MarketSort;
}

function countryOfClub(league: League, clubId: ClubId): string | undefined {
  if (!('countries' in league)) {
    return undefined;
  }
  const world = league as World;
  return world.countries.find((country) =>
    country.divisions.some((division) => division.clubIds.includes(clubId)),
  )?.id;
}

/** Что покупатель видит о силе и потенциале игрока; по умолчанию — истина. */
export type MarketView = (entry: MarketEntry) => { readonly overall: number; readonly potential: number };

const TRUE_VIEW: MarketView = (entry) => entry.player;

/** Сортировка поиска; при равенстве — общий порядок рынка, поэтому выдача устойчива. */
function compareBy(sort: MarketSort, view: MarketView): (a: MarketEntry, b: MarketEntry) => number {
  const key = (entry: MarketEntry): number => {
    switch (sort) {
      case 'overall':
        return -view(entry).overall;
      case 'potential':
        return -view(entry).potential;
      case 'price':
        return entry.price;
      case 'age':
        return entry.player.age;
    }
  };
  return (a, b) => key(a) - key(b) || compareEntries(a, b);
}

/**
 * Поиск по рынку для покупателя `buyerId`. Сила и потенциал в фильтрах и
 * сортировке берутся из `view` — тренер ищет по тому, что знает.
 */
export function searchMarket(
  league: League,
  buyerId: ClubId,
  filter: MarketFilter = {},
  view: MarketView = TRUE_VIEW,
): MarketEntry[] {
  const buyer = league.clubs.find((club) => club.id === buyerId);
  const result = marketEntries(league, buyerId).filter((entry) => {
    const { player } = entry;
    const seen = filter.minOverall === undefined && filter.minPotential === undefined ? player : view(entry);
    return (
      (filter.position === undefined || player.position === filter.position) &&
      (filter.minAge === undefined || player.age >= filter.minAge) &&
      (filter.maxAge === undefined || player.age <= filter.maxAge) &&
      (filter.minOverall === undefined || seen.overall >= filter.minOverall) &&
      (filter.minPotential === undefined || seen.potential >= filter.minPotential) &&
      (filter.maxPrice === undefined || entry.price <= filter.maxPrice) &&
      (filter.nationality === undefined || player.nationality === filter.nationality) &&
      (filter.countryId === undefined || countryOfClub(league, entry.clubId) === filter.countryId) &&
      (filter.affordable !== true ||
        (buyer !== undefined && entry.price <= buyer.budget.transfer && entry.wage <= buyer.budget.wage))
    );
  });
  return filter.sort === undefined ? result : result.sort(compareBy(filter.sort, view));
}
