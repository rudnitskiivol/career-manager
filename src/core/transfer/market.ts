/**
 * Подбор целей на рынке. Порядок кандидатов фиксирован: сила, затем позиция,
 * затем идентификатор, — поэтому выбор ИИ и список в интерфейсе одинаковы
 * при одинаковом состоянии лиги.
 */
import type { Club, ClubId, League, Player } from '../model/types.ts';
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

function entryOf(club: Club, player: Player): MarketEntry {
  return {
    player,
    clubId: club.id,
    clubShortName: club.shortName,
    price: askingPrice(player, club),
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
