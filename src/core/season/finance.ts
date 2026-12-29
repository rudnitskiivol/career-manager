/**
 * Финансы клуба (docs/plan.md, итерация 33): выручка домашних матчей лиги,
 * призовые за место, перенос между трансферным бюджетом и ведомостью,
 * журнал движения денег клуба тренера. Всё целочисленно и без PRNG.
 */
import type { Earnings } from '../europe/rewards.ts';
import type { Club, ClubId, Division, Fixture, World } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { TableRow } from '../league/table.ts';
import type { SeasonState } from './season.ts';

/** Цена билета по уровню дивизиона, €; ниже четвёртого — как у четвёртого. */
export const TICKET_PRICE: readonly number[] = [40, 25, 15, 10];
/** Доля выручки, которую совет отдаёт в трансферный бюджет, проценты. */
export const GATE_BUDGET_PCT = 17;
/** Заполняемость стадиона: база плюс половина репутации, в пределах. */
export const FILL_BASE_PCT = 50;
export const FILL_MIN_PCT = 40;
export const FILL_MAX_PCT = 100;
/** Призовой фонд лиги по уровню, €. */
export const PRIZE_POOL: readonly number[] = [10_000_000, 4_000_000, 1_500_000, 600_000];
/** Сколько € трансферного бюджета стоит 1 € недельной ведомости. */
export const WAGE_TO_TRANSFER = 50;

/** `release` — компенсация игроку, с которым расторгли контракт. */
export const FINANCE_KINDS = ['gate', 'europe', 'prize', 'rebalance', 'release'] as const;
export type FinanceKind = (typeof FINANCE_KINDS)[number];

export interface FinanceEntry {
  readonly day: number;
  readonly kind: FinanceKind;
  /** Изменение трансферного бюджета, €: плюс — приход, минус — расход. */
  readonly amount: number;
}

export interface FinanceState {
  /** Журнал клуба тренера за текущий сезон, по порядку. */
  readonly entries: readonly FinanceEntry[];
}

export const EMPTY_FINANCE: FinanceState = { entries: [] };

function byTier<T>(values: readonly T[], tier: number): T {
  return values[Math.min(Math.max(tier, 1), values.length) - 1] as T;
}

function tierOfClub(world: World, clubId: ClubId): number {
  for (const country of world.countries) {
    for (const division of country.divisions) {
      if (division.clubIds.includes(clubId)) {
        return division.tier;
      }
    }
  }
  return 1;
}

/** Заполняемость стадиона клуба, проценты. */
export function fillPct(club: Club): number {
  return clampInt(FILL_BASE_PCT + Math.trunc(club.reputation / 2), FILL_MIN_PCT, FILL_MAX_PCT);
}

/** Выручка одного домашнего матча, €. */
export function gateRevenue(club: Club, tier: number): number {
  return Math.trunc((club.stadiumCapacity * fillPct(club)) / 100) * byTier(TICKET_PRICE, tier);
}

/** Доля выручки матча в трансферный бюджет, округлена до тысячи. */
export function gateToBudget(club: Club, tier: number): number {
  return Math.trunc((gateRevenue(club, tier) * GATE_BUDGET_PCT) / 100 / 1000) * 1000;
}

/** Выручка хозяев сыгранных матчей лиги. */
export function gateEarnings(world: World, played: readonly Fixture[]): Earnings {
  const clubs = new Map(world.clubs.map((club) => [club.id, club] as const));
  const earned = new Map<ClubId, number>();
  for (const fixture of played) {
    const home = clubs.get(fixture.homeId);
    if (home === undefined) {
      continue;
    }
    const amount = gateToBudget(home, tierOfClub(world, home.id));
    earned.set(home.id, (earned.get(home.id) ?? 0) + amount);
  }
  return earned;
}

/** Призовые за место в дивизионе, €. */
export function leaguePrize(tier: number, place: number, clubs: number): number {
  if (clubs === 0 || place < 1) {
    return 0;
  }
  return Math.trunc((byTier(PRIZE_POOL, tier) * (clubs - place + 1)) / clubs / 1000) * 1000;
}

/** Призовые всех клубов по таблицам дивизионов сезона. */
export function prizeEarnings(divisions: readonly { readonly division: Division; readonly table: readonly TableRow[] }[]): Earnings {
  const earned = new Map<ClubId, number>();
  for (const { division, table } of divisions) {
    table.forEach((row, index) => {
      earned.set(row.clubId, leaguePrize(division.tier, index + 1, table.length));
    });
  }
  return earned;
}

/** Запись в журнал клуба тренера; нулевые суммы не пишутся. */
export function withEntries(state: SeasonState, entries: readonly FinanceEntry[]): SeasonState {
  const real = entries.filter((entry) => entry.amount !== 0);
  return real.length === 0 ? state : { ...state, finance: { entries: [...state.finance.entries, ...real] } };
}

/** Запись прихода клуба тренера из начислений дня. */
export function earnedEntry(earned: Earnings, clubId: ClubId, day: number, kind: FinanceKind): FinanceEntry[] {
  const amount = earned.get(clubId) ?? 0;
  return amount === 0 ? [] : [{ day, kind, amount }];
}

export const REBALANCE_ERRORS = ['amount', 'transfer', 'wage'] as const;
export type RebalanceError = (typeof REBALANCE_ERRORS)[number];

/**
 * Перенос бюджета клуба тренера. `toWage` — недельная ведомость, которую
 * добавить (плюс, из трансферного бюджета) или вернуть (минус, в него).
 */
export function rebalanceBudget(state: SeasonState, toWage: number): { readonly season: SeasonState; readonly error?: RebalanceError } {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined || !Number.isInteger(toWage) || toWage === 0) {
    return { season: state, error: 'amount' };
  }
  const transfer = -toWage * WAGE_TO_TRANSFER;
  if (club.budget.transfer + transfer < 0) {
    return { season: state, error: 'transfer' };
  }
  if (club.budget.wage + toWage < 0) {
    return { season: state, error: 'wage' };
  }
  const moved: Club = {
    ...club,
    budget: { transfer: club.budget.transfer + transfer, wage: club.budget.wage + toWage },
  };
  const season: SeasonState = {
    ...state,
    world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? moved : one)) },
  };
  return { season: withEntries(season, [{ day: state.date, kind: 'rebalance', amount: transfer }]) };
}

export interface FinanceSummary {
  readonly gate: number;
  readonly europe: number;
  readonly prize: number;
  readonly rebalance: number;
  /** Компенсации отпущенным игрокам, € (со знаком минус). */
  readonly release: number;
  /** Продажи и процент от перепродажи прежних игроков, €. */
  readonly sales: number;
  /** Покупки, аренды и подъёмные новичкам, € (со знаком минус). */
  readonly purchases: number;
  /** Фонд зарплат клуба в неделю, €. */
  readonly payroll: number;
}

/** Итоги сезона по статьям: журнал плюс лента переходов. */
export function financeSummary(state: SeasonState): FinanceSummary {
  const sum = (kind: FinanceKind) =>
    state.finance.entries.filter((entry) => entry.kind === kind).reduce((total, entry) => total + entry.amount, 0);
  const id = state.managedClubId;
  const deals = state.transfer.deals;
  const club = state.world.clubs.find((one) => one.id === id);
  return {
    gate: sum('gate'),
    europe: sum('europe'),
    prize: sum('prize'),
    rebalance: sum('rebalance'),
    release: sum('release'),
    sales: deals.filter((deal) => deal.fromClubId === id).reduce((total, deal) => total + deal.fee, 0),
    purchases: deals
      .filter((deal) => deal.toClubId === id)
      .reduce((total, deal) => total - deal.fee - (deal.terms?.bonus ?? 0), 0),
    payroll: (club?.squad ?? []).reduce((total, player) => total + player.contract.wage, 0),
  };
}
