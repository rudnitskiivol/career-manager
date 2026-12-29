/**
 * Исполнение сделки. Деньги не создаются: сумма переходит от покупателя к
 * владельцу, часть — прежнему клубу по проценту от перепродажи; зарплата
 * уходит из ведомости одного клуба в ведомость другого. Из лиги уходят только
 * подъёмные — их получает сам игрок. Сходимость проверяется тестом.
 */
import { clampInt } from '../model/rating.ts';
import { hasTrait } from '../model/traits.ts';
import { corePlayers, MORALE_MAX, MORALE_MIN, RIVAL_SIGNED_MORALE, SOLD_TEAMMATE_MORALE } from '../season/morale.ts';
import type { Club, Contract, League, Player, World } from '../model/types.ts';
import { withStartIntegration } from '../chemistry/chemistry.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { joinSquad } from '../model/numbers.ts';
import type { TransferDeal } from './types.ts';

/** Клуб без игрока: тактика пересобирается, если он был в составе или на скамейке. */
function releasePlayer(club: Club, player: Player): Club {
  const squad = club.squad.filter((one) => one.id !== player.id);
  const inLineup = club.tactics.lineup.includes(player.id);
  const tactics = inLineup
    ? autoTactics(squad, club.tactics.formation)
    : { ...club.tactics, bench: club.tactics.bench.filter((id) => id !== player.id) };
  return {
    ...club,
    squad,
    tactics,
    budget: { ...club.budget, wage: club.budget.wage + player.contract.wage },
  };
}

/**
 * Игрок в новом клубе: зарплата по сделке, аренда помечается владельцем.
 * Покупка начинает контракт заново: роль и отступные — только из условий
 * сделки, процент от перепродажи — новый или никакого.
 */
function joinedPlayer(league: League | World, incoming: Player, deal: TransferDeal): Player {
  // Новичок начинает вживаться заново: старт — по языку его нации и клуба.
  const player = withStartIntegration(league, incoming, deal.toClubId);
  const terms = deal.terms;
  const contract: Contract = {
    wage: deal.wage,
    untilSeason: deal.kind === 'buy' && terms !== undefined ? terms.untilSeason : player.contract.untilSeason,
    ...(terms === undefined ? {} : { role: terms.role }),
    ...(deal.kind === 'buy' && terms?.releaseClause !== undefined ? { releaseClause: terms.releaseClause } : {}),
  };
  if (deal.kind === 'loan') {
    return { ...player, contract, loan: { fromClubId: deal.fromClubId } };
  }
  const owned: Player = {
    ...player,
    contract,
    ...(terms !== undefined && terms.sellOnPct > 0 ? { sellOn: { clubId: deal.fromClubId, pct: terms.sellOnPct } } : {}),
  };
  delete (owned as { loan?: unknown }).loan;
  if (terms === undefined || terms.sellOnPct === 0) {
    delete (owned as { sellOn?: unknown }).sellOn;
  }
  return owned;
}

/** Клуб после ухода игрока: состав, тактика, ведомость и мораль оставшихся. */
export function clubWithout(club: Club, player: Player): Club {
  return soldMorale(releasePlayer(club, player), club, player);
}

/** Продажа лидера или игрока основы задевает оставшихся. */
function soldMorale(left: Club, seller: Club, player: Player): Club {
  if (!hasTrait(player, 'leader') && !corePlayers(seller).has(player.id)) {
    return left;
  }
  return { ...left, squad: left.squad.map((one) => shiftMorale(one, SOLD_TEAMMATE_MORALE)) };
}

/** Покупка конкурента сильнее задевает игроков основы на его позиции. */
function rivalMorale(buyer: Club, newcomer: Player): Club {
  const core = corePlayers(buyer);
  return {
    ...buyer,
    squad: buyer.squad.map((one) =>
      core.has(one.id) && one.position === newcomer.position && one.overall < newcomer.overall
        ? shiftMorale(one, RIVAL_SIGNED_MORALE)
        : one,
    ),
  };
}

function shiftMorale(player: Player, delta: number): Player {
  return { ...player, morale: clampInt(player.morale + delta, MORALE_MIN, MORALE_MAX) };
}

/** Доля прежнего клуба от суммы покупки; продавцу достаётся остальное. */
export function sellOnShare(player: Player, deal: TransferDeal): number {
  const sellOn = player.sellOn;
  if (deal.kind !== 'buy' || sellOn === undefined || sellOn.clubId === deal.fromClubId) {
    return 0;
  }
  return Math.trunc((deal.fee * sellOn.pct) / 100);
}

/**
 * Лига после перехода. Если участников или игрока нет, лига возвращается
 * без изменений: сделка на устаревшем состоянии не должна ломать сезон.
 */
export function applyDeal<T extends League>(league: T, deal: TransferDeal): T {
  const seller = league.clubs.find((club) => club.id === deal.fromClubId);
  const buyer = league.clubs.find((club) => club.id === deal.toClubId);
  const player = seller?.squad.find((one) => one.id === deal.playerId);
  if (seller === undefined || buyer === undefined || player === undefined) {
    return league;
  }

  const share = sellOnShare(player, deal);
  const left = clubWithout(seller, player);
  const sold: Club = {
    ...left,
    budget: { ...left.budget, transfer: left.budget.transfer + deal.fee - share },
  };
  const bought: Club = {
    ...buyer,
    squad: [...rivalMorale(buyer, player).squad, joinSquad(buyer.squad, joinedPlayer(league, player, deal))],
    budget: {
      transfer: buyer.budget.transfer - deal.fee - (deal.terms?.bonus ?? 0),
      wage: buyer.budget.wage - deal.wage,
    },
  };
  const earner = player.sellOn?.clubId;

  return {
    ...league,
    clubs: league.clubs.map((club) => {
      if (club.id === sold.id) {
        return sold;
      }
      if (club.id === bought.id) {
        // Прежний клуб может оказаться и покупателем: доля тогда возвращается ему же.
        return earner === bought.id && share > 0
          ? { ...bought, budget: { ...bought.budget, transfer: bought.budget.transfer + share } }
          : bought;
      }
      return club.id === earner && share > 0
        ? { ...club, budget: { ...club.budget, transfer: club.budget.transfer + share } }
        : club;
    }),
  };
}
