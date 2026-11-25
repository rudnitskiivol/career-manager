/**
 * Молодёжная академия клуба тренера: скауты, их миссии, отчёты с находками и
 * игроки академии (docs/plan.md, итерация 25).
 *
 * Находки миссии генерируются целиком при отправке скаута: действию игрока
 * доступен датасет с пулами имён, а шагу дня — нет. До своего дня находка
 * скрыта, и `revealReports` в шаге дня только открывает её. Поток PRNG —
 * отдельный, поэтому миссии не сдвигают остальную симуляцию.
 */
import { START_HOMEGROWN } from '../chemistry/chemistry.ts';
import type { LeagueDataset } from '../data/dataset.ts';
import { generateName, generateProspect, marketValue, weeklyWage } from '../model/generate.ts';
import { joinSquad } from '../model/numbers.ts';
import { clampInt } from '../model/rating.ts';
import { pickTraits } from '../model/traits.ts';
import type { Club, Player, PlayerId, Position } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { createRng, pick } from '../random/rng.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';

export const SCOUT_GROUPS = ['any', 'goalkeepers', 'defence', 'midfield', 'attack'] as const;

export type ScoutGroup = (typeof SCOUT_GROUPS)[number];

const GROUP_POSITIONS: Readonly<Record<ScoutGroup, readonly Position[]>> = {
  any: ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST'],
  goalkeepers: ['GK'],
  defence: ['CB', 'CB', 'LB', 'RB'],
  midfield: ['DM', 'CM', 'CM', 'AM'],
  attack: ['LW', 'RW', 'ST', 'ST'],
};

/** Сроки миссии в месяцах; месяц — 30 игровых дней. */
export const MISSION_MONTHS = [1, 3, 6] as const;

export type MissionMonths = (typeof MISSION_MONTHS)[number];

export const DAYS_PER_REPORT = 30;

/** Сколько дней отчёт ждёт решения, прежде чем находка уходит. */
export const REPORT_LIFETIME_DAYS = 30;

export const MAX_SCOUTS = 3;

export const ACADEMY_CAPACITY = 10;

/** С какого возраста игрока академии можно перевести в основу. */
export const PROMOTE_AGE = 16;

/** В этом возрасте неподнятый игрок покидает академию в межсезонье. */
export const LEAVE_AGE = 19;

export const PROSPECT_AGE_MIN = 14;
export const PROSPECT_AGE_MAX = 16;
export const PROSPECT_OVERALL_MIN = 35;
export const PROSPECT_OVERALL_MAX = 55;

/** Потенциал находки: база плюс прибавка за каждый уровень опыта скаута. */
export const POTENTIAL_BASE = 55;
export const POTENTIAL_PER_EXPERIENCE = 4;

/** Ширина показанного диапазона на каждый недостающий до 6 уровень чутья. */
export const RANGE_PER_JUDGEMENT = 4;

/** Плата за найм на каждый уровень опыта и чутья, евро. */
export const SCOUT_FEE_PER_LEVEL = 25_000;

/**
 * Условная доля игрового времени игрока академии в межсезонье, минуты: он
 * играет за молодёжный состав, а не сидит на скамейке основы.
 */
export const ACADEMY_MINUTES = 1200;

/** Контракт выпускника академии при переводе в основу, сезонов. */
export const GRADUATE_CONTRACT_SEASONS = 3;

export interface ScoutMission {
  /** Нация, где ищет скаут. */
  readonly nation: string;
  readonly group: ScoutGroup;
  readonly startDay: number;
  readonly endDay: number;
}

export interface YouthScout {
  readonly id: string;
  readonly name: string;
  readonly nationality: string;
  /** 1..5: поднимает потенциал находок. */
  readonly experience: number;
  /** 1..5: сужает показанный диапазон потенциала. */
  readonly judgement: number;
  readonly mission?: ScoutMission;
}

/**
 * Находка скаута. `hidden` — ещё не пришла в отчёте, `report` — в отчёте ждёт
 * решения, `academy` — подписана в академию.
 */
export const PROSPECT_STATUSES = ['hidden', 'report', 'academy'] as const;

export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export interface Prospect {
  readonly player: Player;
  readonly status: ProspectStatus;
  readonly scoutId: string;
  /** День, когда находка приходит в отчёте. */
  readonly reportDay: number;
  /** Показанный диапазон потенциала; истинный потенциал лежит внутри. */
  readonly potentialLow: number;
  readonly potentialHigh: number;
}

export interface AcademyState {
  readonly scouts: readonly YouthScout[];
  readonly prospects: readonly Prospect[];
  /** Номер следующего скаута или находки: идентификаторы обязаны быть воспроизводимы. */
  readonly nextNo: number;
}

export const EMPTY_ACADEMY: AcademyState = { scouts: [], prospects: [], nextNo: 1 };

/** Почему действие академии не выполнено. */
export const ACADEMY_ERRORS = [
  'scouts-full',
  'budget',
  'unknown',
  'busy',
  'academy-full',
  'too-young',
  'squad-full',
] as const;

export type AcademyError = (typeof ACADEMY_ERRORS)[number];

export type AcademyResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AcademyError };

const ok = <T>(value: T): AcademyResult<T> => ({ ok: true, value });
const fail = <T>(error: AcademyError): AcademyResult<T> => ({ ok: false, error });

/** Соль потока академии: тот же seed, но другая последовательность. */
const ACADEMY_SALT = 0x41434144;

/** Поток PRNG академии: от состояния сезона и номера следующей записи. */
export function academyStream(rngState: number, nextNo: number): Rng {
  return createRng(((rngState ^ ACADEMY_SALT) + Math.imul(nextNo, 0x9e3779b1)) >>> 0);
}

export function scoutFee(experience: number, judgement: number): number {
  return (experience + judgement) * SCOUT_FEE_PER_LEVEL;
}

function level(value: number): number {
  return clampInt(Math.trunc(value), 1, 5);
}

/** Ширина показанного диапазона потенциала при данном чутье. */
export function rangeWidth(judgement: number): number {
  return RANGE_PER_JUDGEMENT * (6 - level(judgement));
}

/** Диапазон шириной `width`, содержащий `truth`, в пределах 1..99. */
function rangeAround(rng: Rng, truth: number, width: number): { low: number; high: number } {
  const below = rng.nextInt(0, width);
  const low = clampInt(truth - below, 1, 99);
  const high = clampInt(low + width, truth, 99);
  return { low, high };
}

/** Истинный потенциал находки скаута данного опыта. */
export function prospectPotential(rng: Rng, experience: number, overall: number): number {
  const base = POTENTIAL_BASE + POTENTIAL_PER_EXPERIENCE * level(experience);
  return clampInt(base + rng.nextInt(-8, 10), overall + 5, 95);
}

/** Сколько находок приносит месячный отчёт: опытный скаут чаще находит двоих. */
function findsPerReport(rng: Rng, experience: number): number {
  return rng.nextInt(1, 100) <= 20 + 10 * level(experience) ? 2 : 1;
}

export interface AcademyClub {
  readonly club: Club;
  readonly academy: AcademyState;
}

/** Все занятые имена: находки и скауты не повторяют игроков лиги. */
function usedNames(clubs: readonly Club[], academy: AcademyState): Set<string> {
  const names = new Set<string>();
  for (const club of clubs) {
    for (const player of club.squad) {
      names.add(player.name);
    }
  }
  for (const prospect of academy.prospects) {
    names.add(prospect.player.name);
  }
  for (const scout of academy.scouts) {
    names.add(scout.name);
  }
  return names;
}

/** Нанять скаута: плата списывается из трансферного бюджета клуба. */
export function hireScout(
  club: Club,
  academy: AcademyState,
  clubs: readonly Club[],
  dataset: LeagueDataset,
  nationality: string,
  experience: number,
  judgement: number,
  rngState: number,
): AcademyResult<AcademyClub> {
  if (academy.scouts.length >= MAX_SCOUTS) {
    return fail('scouts-full');
  }
  const fee = scoutFee(level(experience), level(judgement));
  if (club.budget.transfer < fee) {
    return fail('budget');
  }
  const rng = academyStream(rngState, academy.nextNo);
  const scout: YouthScout = {
    id: `scout-${String(academy.nextNo).padStart(4, '0')}`,
    name: generateName(rng, dataset, nationality, usedNames(clubs, academy)),
    nationality,
    experience: level(experience),
    judgement: level(judgement),
  };
  return ok({
    club: { ...club, budget: { ...club.budget, transfer: club.budget.transfer - fee } },
    academy: { ...academy, scouts: [...academy.scouts, scout], nextNo: academy.nextNo + 1 },
  });
}

/** Уволить скаута: его ещё не пришедшие находки пропадают, деньги не возвращаются. */
export function fireScout(academy: AcademyState, scoutId: string): AcademyResult<AcademyState> {
  if (!academy.scouts.some((scout) => scout.id === scoutId)) {
    return fail('unknown');
  }
  return ok({
    ...academy,
    scouts: academy.scouts.filter((scout) => scout.id !== scoutId),
    prospects: academy.prospects.filter(
      (prospect) => !(prospect.scoutId === scoutId && prospect.status === 'hidden'),
    ),
  });
}

export function onMission(scout: YouthScout, day: number): boolean {
  return scout.mission !== undefined && scout.mission.endDay > day;
}

/**
 * Отправить скаута на миссию. Все находки миссии создаются сразу и скрыты до
 * дня своего отчёта: первый отчёт — через 30 дней, последний — в день конца.
 */
export function sendScout(
  academy: AcademyState,
  clubs: readonly Club[],
  dataset: LeagueDataset,
  scoutId: string,
  nation: string,
  group: ScoutGroup,
  months: MissionMonths,
  day: number,
  rngState: number,
): AcademyResult<AcademyState> {
  const scout = academy.scouts.find((one) => one.id === scoutId);
  if (scout === undefined) {
    return fail('unknown');
  }
  if (onMission(scout, day)) {
    return fail('busy');
  }
  const rng = academyStream(rngState, academy.nextNo);
  const used = usedNames(clubs, academy);
  const width = rangeWidth(scout.judgement);
  const found: Prospect[] = [];
  let nextNo = academy.nextNo + 1;
  for (let month = 1; month <= months; month += 1) {
    const count = findsPerReport(rng, scout.experience);
    for (let index = 0; index < count; index += 1) {
      const id = `academy-${String(nextNo).padStart(4, '0')}`;
      nextNo += 1;
      const overall = rng.nextInt(PROSPECT_OVERALL_MIN, PROSPECT_OVERALL_MAX);
      const potential = prospectPotential(rng, scout.experience, overall);
      const age = rng.nextInt(PROSPECT_AGE_MIN, PROSPECT_AGE_MAX);
      const position = pick(rng, GROUP_POSITIONS[group]);
      const base = generateProspect(rng, dataset, used, id, position, overall, potential, age, nation);
      const player = { ...base, traits: pickTraits(rng, base) };
      const range = rangeAround(rng, player.potential, width);
      found.push({
        player,
        status: 'hidden',
        scoutId,
        reportDay: day + month * DAYS_PER_REPORT,
        potentialLow: range.low,
        potentialHigh: range.high,
      });
    }
  }
  const mission: ScoutMission = { nation, group, startDay: day, endDay: day + months * DAYS_PER_REPORT };
  return ok({
    scouts: academy.scouts.map((one) => (one.id === scoutId ? { ...one, mission } : one)),
    prospects: [...academy.prospects, ...found],
    nextNo,
  });
}

export interface ReportDay {
  readonly academy: AcademyState;
  /** Сколько находок пришло сегодня в отчётах. */
  readonly found: number;
  /** Сколько находок ушло, не дождавшись решения. */
  readonly expired: number;
}

/** Шаг дня академии: пришедшие отчёты открываются, просроченные находки уходят. */
export function revealReports(academy: AcademyState, day: number): ReportDay {
  let found = 0;
  let expired = 0;
  const prospects: Prospect[] = [];
  for (const prospect of academy.prospects) {
    if (prospect.status === 'hidden' && prospect.reportDay <= day) {
      found += 1;
      prospects.push({ ...prospect, status: 'report' });
    } else if (prospect.status === 'report' && prospect.reportDay + REPORT_LIFETIME_DAYS < day) {
      expired += 1;
    } else {
      prospects.push(prospect);
    }
  }
  if (found === 0 && expired === 0) {
    return { academy, found, expired };
  }
  return { academy: { ...academy, prospects }, found, expired };
}

function findProspect(academy: AcademyState, playerId: PlayerId): Prospect | undefined {
  return academy.prospects.find((prospect) => prospect.player.id === playerId);
}

export function academyPlayers(academy: AcademyState): readonly Prospect[] {
  return academy.prospects.filter((prospect) => prospect.status === 'academy');
}

export function scoutReports(academy: AcademyState): readonly Prospect[] {
  return academy.prospects.filter((prospect) => prospect.status === 'report');
}

/** Подписать находку из отчёта в академию. */
export function signProspect(academy: AcademyState, playerId: PlayerId): AcademyResult<AcademyState> {
  const prospect = findProspect(academy, playerId);
  if (prospect === undefined || prospect.status !== 'report') {
    return fail('unknown');
  }
  if (academyPlayers(academy).length >= ACADEMY_CAPACITY) {
    return fail('academy-full');
  }
  return ok({
    ...academy,
    prospects: academy.prospects.map((one) => (one === prospect ? { ...one, status: 'academy' } : one)),
  });
}

/** Отказаться от находки из отчёта или отчислить игрока академии. */
export function releaseProspect(academy: AcademyState, playerId: PlayerId): AcademyResult<AcademyState> {
  const prospect = findProspect(academy, playerId);
  if (prospect === undefined || prospect.status === 'hidden') {
    return fail('unknown');
  }
  return ok({ ...academy, prospects: academy.prospects.filter((one) => one !== prospect) });
}

/** Игрок академии в основе: контракт выпускника по обычной формуле и свободный номер. */
export function graduate(player: Player, seasonNo: number): Player {
  const value = marketValue(player.overall, player.potential, player.age);
  return {
    ...player,
    value,
    contract: {
      wage: weeklyWage(value, player.overall),
      untilSeason: seasonNo + GRADUATE_CONTRACT_SEASONS - 1,
    },
  };
}

/** Перевести игрока академии в основу. */
export function promoteProspect(
  club: Club,
  academy: AcademyState,
  playerId: PlayerId,
  seasonNo: number,
): AcademyResult<AcademyClub> {
  const prospect = findProspect(academy, playerId);
  if (prospect === undefined || prospect.status !== 'academy') {
    return fail('unknown');
  }
  if (prospect.player.age < PROMOTE_AGE) {
    return fail('too-young');
  }
  if (club.squad.length >= MAX_SQUAD_SIZE) {
    return fail('squad-full');
  }
  // Свой выпускник клуб знает, но в основе ещё не сыгрался.
  const player = joinSquad(club.squad, { ...graduate(prospect.player, seasonNo), integration: START_HOMEGROWN });
  return ok({
    club: { ...club, squad: [...club.squad, player] },
    academy: { ...academy, prospects: academy.prospects.filter((one) => one !== prospect) },
  });
}

/** Диапазон после межсезонья: вдвое уже, по-прежнему содержит истину. */
function narrowed(prospect: Prospect, potential: number): Pick<Prospect, 'potentialLow' | 'potentialHigh'> {
  const width = Math.trunc((prospect.potentialHigh - prospect.potentialLow) / 2);
  const low = clampInt(Math.max(prospect.potentialLow, potential - width), 1, potential);
  const high = clampInt(Math.min(prospect.potentialHigh, low + width), potential, 99);
  return { potentialLow: low, potentialHigh: high };
}

export interface AcademySeason {
  readonly academy: AcademyState;
  /** Игроки, ушедшие из академии по возрасту. */
  readonly left: readonly Player[];
}

/**
 * Межсезонье академии: игроки взрослеют по общему правилу развития, диапазон
 * потенциала сужается, достигшие LEAVE_AGE уходят. Отчёты прошлого сезона
 * сгорают; ещё скрытые находки идущих миссий остаются.
 */
export function academyOffseason(
  academy: AcademyState,
  develop: (player: Player) => Player,
): AcademySeason {
  const left: Player[] = [];
  const prospects: Prospect[] = [];
  for (const prospect of academy.prospects) {
    if (prospect.status === 'report') {
      continue;
    }
    if (prospect.status === 'hidden') {
      prospects.push(prospect);
      continue;
    }
    const player = develop(prospect.player);
    if (player.age >= LEAVE_AGE) {
      left.push(player);
      continue;
    }
    prospects.push({ ...prospect, player, ...narrowed(prospect, player.potential) });
  }
  return { academy: { ...academy, prospects }, left };
}
