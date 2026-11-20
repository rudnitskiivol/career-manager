/**
 * Исполнение сделки. Деньги не создаются и не исчезают: сумма переходит от
 * покупателя к владельцу, зарплата уходит из ведомости одного клуба в ведомость
 * другого. Это свойство проверяется тестом на сходимость бюджетов.
 */
import type { Club, League, Player } from '../model/types.ts';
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

/** Игрок в новом клубе: зарплата по сделке, аренда помечается владельцем. */
function joinedPlayer(player: Player, deal: TransferDeal): Player {
  const contract = { wage: deal.wage, untilSeason: player.contract.untilSeason };
  if (deal.kind === 'loan') {
    return { ...player, contract, loan: { fromClubId: deal.fromClubId } };
  }
  const owned: Player = { ...player, contract };
  delete (owned as { loan?: unknown }).loan;
  return owned;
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

  const left = releasePlayer(seller, player);
  const sold: Club = {
    ...left,
    budget: { ...left.budget, transfer: left.budget.transfer + deal.fee },
  };
  const bought: Club = {
    ...buyer,
    squad: [...buyer.squad, joinSquad(buyer.squad, joinedPlayer(player, deal))],
    budget: {
      transfer: buyer.budget.transfer - deal.fee,
      wage: buyer.budget.wage - deal.wage,
    },
  };

  return {
    ...league,
    clubs: league.clubs.map((club) => {
      if (club.id === sold.id) {
        return sold;
      }
      return club.id === bought.id ? bought : club;
    }),
  };
}
