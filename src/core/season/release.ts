/**
 * Расторжение контракта («Release Player» в FC): игрок уходит бесплатно и
 * сразу, клуб выплачивает ему остаток контракта из трансферного бюджета.
 * Скидки нет: ведомость переводится в трансферы по курсу WAGE_TO_TRANSFER —
 * около годовой зарплаты, — и с дешёвой компенсацией роспуск состава
 * приносил бы деньги. Отпустить можно в любой день, не только в окно.
 */
import type { Club, PlayerId, Player } from '../model/types.ts';
import { seasonStartDay } from '../time/date.ts';
import { clubWithout } from '../transfer/apply.ts';
import { MIN_SQUAD_SIZE, positionCount } from '../transfer/value.ts';
import { withEntries } from './finance.ts';
import { joinPool } from './freeAgents.ts';
import { preContractOf } from './renewal.ts';
import type { SeasonState } from './season.ts';
import { forgetPlayer } from './transfers.ts';

/**
 * `missing` — не свой игрок, `loan` — арендован у другого клуба, `leaving` —
 * уже договорился уйти летом, `squad-small` — состав на минимуме, `position` —
 * последний на позиции, `budget` — не хватает на компенсацию.
 */
export const RELEASE_ERRORS = ['missing', 'loan', 'leaving', 'squad-small', 'position', 'budget'] as const;

export type ReleaseError = (typeof RELEASE_ERRORS)[number];

/** Недель до конца контракта, начатая считается целой: контракт действует весь свой последний сезон. */
export function contractWeeksLeft(player: Player, day: number): number {
  return Math.max(Math.ceil((seasonStartDay(player.contract.untilSeason + 1) - day) / 7), 0);
}

/** Компенсация за расторжение, €. */
export function releaseCost(player: Player, day: number): number {
  return contractWeeksLeft(player, day) * player.contract.wage;
}

function managed(state: SeasonState): Club | undefined {
  return state.world.clubs.find((club) => club.id === state.managedClubId);
}

/** Почему игрока сейчас не отпустить; undefined — можно. */
export function releaseError(state: SeasonState, playerId: PlayerId): ReleaseError | undefined {
  const club = managed(state);
  const player = club?.squad.find((one) => one.id === playerId);
  if (club === undefined || player === undefined) {
    return 'missing';
  }
  if (player.loan !== undefined) {
    return 'loan';
  }
  if (preContractOf(state, playerId) !== undefined) {
    return 'leaving';
  }
  if (club.squad.length <= MIN_SQUAD_SIZE) {
    return 'squad-small';
  }
  if (positionCount(club, player.position) <= 1) {
    return 'position';
  }
  return releaseCost(player, state.date) > club.budget.transfer ? 'budget' : undefined;
}

/** Отпустить игрока клуба тренера: он становится свободным агентом, ветеран — заканчивает. */
export function releasePlayer(
  state: SeasonState,
  playerId: PlayerId,
): { readonly season: SeasonState; readonly error?: ReleaseError } {
  const error = releaseError(state, playerId);
  if (error !== undefined) {
    return { season: state, error };
  }
  const club = managed(state) as Club;
  const player = club.squad.find((one) => one.id === playerId) as Player;
  const cost = releaseCost(player, state.date);
  const without = clubWithout(club, player);
  const paid: Club = { ...without, budget: { ...without.budget, transfer: without.budget.transfer - cost } };
  const left = forgetPlayer(state, playerId);
  return {
    season: withEntries(
      {
        ...left,
        world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? paid : one)) },
        freeAgents: joinPool(state.freeAgents, player, state.date),
        requests: state.requests.filter((one) => one.playerId !== playerId),
        pledges: state.pledges.filter((one) => one.playerId !== playerId),
      },
      [{ day: state.date, kind: 'release', amount: -cost }],
    ),
  };
}
