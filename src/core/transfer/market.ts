/**
 * Подбор целей на рынке. Порядок кандидатов фиксирован: сила, затем позиция,
 * затем идентификатор, — поэтому выбор ИИ и список в интерфейсе одинаковы
 * при одинаковом состоянии лиги.
 */
import type { Club, ClubId, League, Player, Position, World } from '../model/types.ts';
import { askingPrice, canRelease, joinLevel, loanFee, loanRefusal, positionBest, wageDemand, willJoin } from './value.ts';
import { expectedRole, playerDemand } from './talks.ts';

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
  return league.clubs
    .filter((club) => club.id !== buyerId)
    .flatMap(clubEntries)
    .sort(compareEntries);
}

/** Игроки одного клуба, которых владелец готов отпустить; без порядка. */
export function clubEntries(club: Club): MarketEntry[] {
  return club.squad.filter((player) => canRelease(club, player)).map((player) => entryOf(club, player));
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
  return pickTarget(league, buyer, marketEntries(league, buyer.id));
}

/**
 * Лучшая цель среди готовых кандидатов в любом порядке: выбор от порядка не
 * зависит. Игроки клуба `managedClubId` правилами аренды ИИ не связаны.
 */
export function bestTargetFrom(
  league: League,
  buyer: Club,
  entries: readonly MarketEntry[],
  managedClubId?: ClubId,
): MarketEntry | undefined {
  return pickTarget(league, buyer, entries, managedClubId);
}

/** Лучшая цель покупателя среди `open` игроков одного клуба: так ИИ присматривается к игрокам тренера. */
export function bestTargetIn(
  league: League,
  buyer: Club,
  sellerId: ClubId,
  open: (entry: MarketEntry) => boolean = () => true,
): MarketEntry | undefined {
  const seller = league.clubs.find((club) => club.id === sellerId);
  if (seller === undefined || seller.id === buyer.id) {
    return undefined;
  }
  // Зовут только за игроками тренера: отдавать ли их в аренду, решает он.
  return pickTarget(league, buyer, clubEntries(seller).filter(open), sellerId);
}

function pickTarget(
  league: League,
  buyer: Club,
  entries: readonly MarketEntry[],
  managedClubId?: ClubId,
): MarketEntry | undefined {
  let best: MarketEntry | undefined;
  let bestGain = UPGRADE_MARGIN - 1;
  for (const entry of entries) {
    const gain = upgradeGain(buyer, entry.player);
    // При равном усилении — тот, кто выше в списке рынка.
    const better = gain > bestGain || (gain === bestGain && best !== undefined && compareEntries(entry, best) < 0);
    if (
      !better ||
      entry.price > buyer.budget.transfer ||
      entry.wage > buyer.budget.wage
    ) {
      continue;
    }
    // Игрок, которого не купить и не арендовать, ИИ не интересен.
    const seller = league.clubs.find((club) => club.id === entry.clubId) as Club;
    if (!willJoin(league, seller, buyer, entry.player, 'buy')) {
      const lent =
        willJoin(league, seller, buyer, entry.player, 'loan') &&
        (seller.id === managedClubId || loanRefusal(league, seller, buyer, entry.player) === undefined);
      if (!lent) {
        continue;
      }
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
  /** Только те, чья цена и запрос по зарплате помещаются в бюджеты покупателя. */
  readonly affordable?: boolean;
  /** Только те, кого можно хотя бы купить или арендовать. */
  readonly willing?: boolean;
  /** Только те, кого отдадут в аренду; цена и бюджет тогда — плата за аренду. */
  readonly loan?: boolean;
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

/** Что покупатель видит об игроке рынка: сила, потенциал и цена, которую они обещают. */
export interface SeenEntry {
  readonly overall: number;
  readonly potential: number;
  readonly price: number;
}

/** По умолчанию — истина. */
export type MarketView = (entry: MarketEntry) => SeenEntry;

const TRUE_VIEW: MarketView = ({ player, price }) => ({ overall: player.overall, potential: player.potential, price });

/** Сортировка поиска; при равенстве — общий порядок рынка, поэтому выдача устойчива. */
function compareBy(sort: MarketSort, view: MarketView): (a: MarketEntry, b: MarketEntry) => number {
  const key = (entry: MarketEntry): number => {
    switch (sort) {
      case 'overall':
        return -view(entry).overall;
      case 'potential':
        return -view(entry).potential;
      case 'price':
        return view(entry).price;
      case 'age':
        return entry.player.age;
    }
  };
  return (a, b) => key(a) - key(b) || compareEntries(a, b);
}

/**
 * Поиск по рынку для покупателя `buyerId`. Сила и потенциал в фильтрах и
 * сортировке берутся из `view` — тренер ищет по тому, что знает. Цена обязана
 * пройти и настоящая, и видимая: одна настоящая выдавала бы истину — дешёвый
 * «почти 80» в бюджете слабого клуба оказывался переоценённым середняком.
 */
export function searchMarket(
  league: League,
  buyerId: ClubId,
  filter: MarketFilter = {},
  view: MarketView = TRUE_VIEW,
): MarketEntry[] {
  const buyer = league.clubs.find((club) => club.id === buyerId);
  const within = (entry: MarketEntry, limit: number): boolean => {
    const seen = view(entry).price;
    // Плата за аренду — доля стоимости: видимая отличается от настоящей во столько же раз, что и цена.
    return filter.loan === true
      ? entry.loanPrice <= limit && Math.trunc((entry.loanPrice * seen) / Math.max(entry.price, 1)) <= limit
      : entry.price <= limit && seen <= limit;
  };
  const clubs = new Map(league.clubs.map((club) => [club.id, club]));
  const reachable = (entry: MarketEntry): boolean => {
    const seller = clubs.get(entry.clubId);
    if (buyer === undefined || seller === undefined) {
      return false;
    }
    const level = joinLevel(league, seller, buyer, entry.player);
    return filter.loan === true ? level === 'any' || level === 'loan' : level !== 'none';
  };
  const result = marketEntries(league, buyerId).filter((entry) => {
    const { player } = entry;
    return (
      (filter.position === undefined || player.position === filter.position) &&
      (filter.minAge === undefined || player.age >= filter.minAge) &&
      (filter.maxAge === undefined || player.age <= filter.maxAge) &&
      (filter.minOverall === undefined || view(entry).overall >= filter.minOverall) &&
      (filter.minPotential === undefined || view(entry).potential >= filter.minPotential) &&
      (filter.maxPrice === undefined || within(entry, filter.maxPrice)) &&
      (filter.nationality === undefined || player.nationality === filter.nationality) &&
      (filter.countryId === undefined || countryOfClub(league, entry.clubId) === filter.countryId) &&
      (filter.affordable !== true ||
        (buyer !== undefined &&
          within(entry, buyer.budget.transfer) &&
          // Запрос по роли, как в переговорах: ключевой игрок просит заметно больше нынешней зарплаты.
          playerDemand(player, expectedRole(player, buyer), false) <= buyer.budget.wage)) &&
      ((filter.willing !== true && filter.loan !== true) || reachable(entry))
    );
  });
  return filter.sort === undefined ? result : result.sort(compareBy(filter.sort, view));
}
