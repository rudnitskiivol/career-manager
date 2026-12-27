/**
 * Дополнительные задачи совета (docs/plan.md, итерация 34): кубок страны,
 * молодёжь, финансы, бренд. Совет ставит две на сезон вместе с местом в
 * таблице; выбор — хеш id клуба и номера сезона, без PRNG.
 */
import { divisionTransferBudget } from '../model/generate.ts';
import type { ClubId, World } from '../model/types.ts';
import { seedFromString } from '../random/rng.ts';
import { divisionOf } from '../world/world.ts';
import { clubsByReputation } from './objective.ts';

export const GOAL_KINDS = ['cup', 'youth', 'sales', 'wages', 'brand'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const GOAL_IMPORTANCE = ['high', 'medium'] as const;
export type GoalImportance = (typeof GOAL_IMPORTANCE)[number];

/** Доверие за выполненную (и минус за проваленную) задачу по важности. */
export const GOAL_TRUST: Readonly<Record<GoalImportance, number>> = { high: 8, medium: 4 };

/** Матчи игроков до 21 года: сильной половине дивизиона и остальным. */
export const YOUTH_MATCHES_TOP = 15;
export const YOUTH_MATCHES_REST = 30;
export const GOAL_YOUTH_AGE = 21;
/** Продажи — доля стартового бюджета, проценты, и нижняя граница, €. */
export const SALES_BUDGET_PCT = 25;
export const SALES_MIN = 1_000_000;
/** Насколько фонд зарплат может вырасти за сезон, проценты. */
export const WAGES_SLACK_PCT = 5;

export interface BoardGoal {
  readonly kind: GoalKind;
  readonly importance: GoalImportance;
  /**
   * Цель по смыслу задачи: для кубка — сколько раундов до финала можно не
   * доиграть (0 — финал, 1 — полуфинал…); молодёжь — матчи; продажи — €;
   * зарплаты — недельный фонд, €; бренд — 1 игрок.
   */
  readonly target: number;
  /** Нация задачи бренда. */
  readonly nation?: string;
}

/** Категории задач: финансы у верхней и нижней половины разные. */
type Category = 'cup' | 'youth' | 'finance' | 'brand';
const CATEGORIES: readonly Category[] = ['cup', 'youth', 'finance', 'brand'];

/** Место клуба по репутации среди клубов дивизиона, с 1, и размер дивизиона. */
function rankInDivision(world: World, clubId: ClubId): { rank: number; size: number } {
  const division = divisionOf(world, clubId);
  const peers = world.clubs.filter((club) => division.clubIds.includes(club.id));
  const rank = clubsByReputation(peers).findIndex((club) => club.id === clubId) + 1;
  return { rank, size: peers.length };
}

/**
 * Раунд кубка, до которого нужно дойти, в раундах от финала. Место внутри
 * дивизиона кубку страны ни о чём: за 6 сезонов ни один клуб третьего уровня не
 * дошёл до полуфинала, а во втором середняк доходит до 1/8 раз в три сезона.
 */
export function cupTarget(rank: number, size: number, tier = 1, tiers = tier): number {
  if (tier >= 3) return 4;
  if (tier === 2) {
    if (rank <= 2) return 2;
    return rank <= Math.ceil(size / 2) || tiers === 2 ? 3 : 4;
  }
  if (rank <= 2) return 0;
  if (rank <= 5) return 1;
  return rank <= Math.ceil(size / 2) ? 2 : 3;
}

/** Иностранная нация задачи бренда: из наций игроков мира, кроме нации клуба и тех, кто уже в составе. */
function brandNation(world: World, clubId: ClubId, seasonNo: number): string | undefined {
  const country = world.countries.find((one) => one.divisions.some((division) => division.clubIds.includes(clubId)));
  const home = country?.nation ?? country?.id;
  const squad = new Set(world.clubs.find((club) => club.id === clubId)?.squad.map((player) => player.nationality));
  const nations = [...new Set(world.clubs.flatMap((club) => club.squad.map((player) => player.nationality)))]
    .filter((nation) => nation !== home && !squad.has(nation))
    .sort();
  return nations.length === 0 ? undefined : nations[seedFromString(`brand:${clubId}:${seasonNo}`) % nations.length];
}

function goalOf(world: World, clubId: ClubId, seasonNo: number, category: Category, importance: GoalImportance): BoardGoal | undefined {
  const { rank, size } = rankInDivision(world, clubId);
  const top = rank <= Math.ceil(size / 2);
  const club = world.clubs.find((one) => one.id === clubId);
  switch (category) {
    case 'cup': {
      const country = world.countries.find((one) => one.divisions.some((division) => division.clubIds.includes(clubId)));
      const target = cupTarget(rank, size, divisionOf(world, clubId).tier, country?.divisions.length);
      return { kind: 'cup', importance, target };
    }
    case 'youth':
      return { kind: 'youth', importance, target: top ? YOUTH_MATCHES_TOP : YOUTH_MATCHES_REST };
    case 'finance': {
      if (club === undefined) return undefined;
      if (!top) {
        const budget = divisionTransferBudget(club.reputation, divisionOf(world, clubId).tier);
        const target = Math.max(Math.trunc((budget * SALES_BUDGET_PCT) / 100 / 100_000) * 100_000, SALES_MIN);
        return { kind: 'sales', importance, target };
      }
      const payroll = club.squad.reduce((sum, player) => sum + player.contract.wage, 0);
      return { kind: 'wages', importance, target: Math.trunc((payroll * (100 + WAGES_SLACK_PCT)) / 100 / 500) * 500 };
    }
    case 'brand': {
      const nation = brandNation(world, clubId, seasonNo);
      return nation === undefined ? undefined : { kind: 'brand', importance, target: 1, nation };
    }
  }
}

/** Две задачи сезона: категории в порядке хеша, первая — высокой важности. */
export function boardGoals(world: World, clubId: ClubId, seasonNo: number): BoardGoal[] {
  const order = [...CATEGORIES].sort(
    (a, b) => seedFromString(`goal:${clubId}:${seasonNo}:${a}`) - seedFromString(`goal:${clubId}:${seasonNo}:${b}`) || (a < b ? -1 : 1),
  );
  const goals: BoardGoal[] = [];
  for (const category of order) {
    if (goals.length === GOAL_IMPORTANCE.length) break;
    const goal = goalOf(world, clubId, seasonNo, category, GOAL_IMPORTANCE[goals.length] as GoalImportance);
    if (goal !== undefined) goals.push(goal);
  }
  return goals;
}

/** Доверие за итоги задач: плюс за выполненные, минус за проваленные. */
export function goalsTrust(goals: readonly BoardGoal[], met: readonly boolean[]): number {
  return goals.reduce((sum, goal, index) => sum + (met[index] === true ? 1 : -1) * GOAL_TRUST[goal.importance], 0);
}
