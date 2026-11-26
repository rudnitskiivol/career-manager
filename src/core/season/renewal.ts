/**
 * Контракты клуба тренера (docs/plan.md, итерация 31): продление своих
 * игроков переговорами, предконтракты с 1 января — ИИ уводит истекающих
 * игроков тренера, тренер подписывает чужих. Всё без PRNG: ответы игрока
 * детерминированы, жребий ИИ — хеш id игрока и дня.
 */
import { MORALE_MAX, RENEWAL_MORALE } from './morale.ts';
import { withStartIntegration } from '../chemistry/chemistry.ts';
import type { Club, ClubId, League, Player, PlayerId, SquadRole } from '../model/types.ts';
import { seedFromString } from '../random/rng.ts';
import { dayOf, seasonStartYear, weekday } from '../time/date.ts';
import { upgradeGain } from '../transfer/market.ts';
import type { ContractOffer } from '../transfer/talks.ts';
import {
  acceptsRole,
  BONUS_COVER_PCT,
  bonusNeeded,
  CONTRACT_YEARS_MAX,
  CONTRACT_YEARS_MIN,
  expectedRole,
  playerDemand,
  TALK_PATIENCE,
} from '../transfer/talks.ts';
import { MAX_SQUAD_SIZE, wageDemand, willJoin } from '../transfer/value.ts';
import { squadStrength, weeklyWage } from '../model/generate.ts';
import type { SeasonState } from './season.ts';

/** Перерыв после третьего отказа, дней. */
export const RENEWAL_BLOCK_DAYS = 14;
/** Мораль, ниже которой игрок просит больше, и ниже которой не продлевает вовсе. */
export const UNHAPPY_MORALE = 50;
export const REFUSE_MORALE = 30;
export const UNHAPPY_WAGE_PCT = 110;
/** Шанс предконтракта ИИ в неделю, проценты: для сильного и для остальных. */
export const POACH_KEY_PCT = 10;
export const POACH_PCT = 4;
/** Насколько ниже силы состава игрок ещё считается сильным для ИИ. */
export const POACH_KEY_MARGIN = 2;
/** Срок контракта по предконтракту ИИ, сезонов. */
export const POACH_YEARS = 3;

export interface RenewalTalk {
  readonly playerId: PlayerId;
  readonly rounds: number;
  readonly blockedUntil?: number;
}

/** Договорённость о бесплатном переходе в межсезонье. */
export interface PreContract {
  readonly playerId: PlayerId;
  readonly playerName: string;
  readonly fromClubId: ClubId;
  readonly toClubId: ClubId;
  readonly day: number;
  readonly wage: number;
  readonly role: SquadRole;
  readonly untilSeason: number;
  readonly releaseClause?: number;
}

export interface ContractsState {
  readonly talks: readonly RenewalTalk[];
  readonly pre: readonly PreContract[];
}

export const EMPTY_CONTRACTS: ContractsState = { talks: [], pre: [] };

export const RENEWAL_REPLIES = ['signed', 'rejected', 'walked-away', 'blocked', 'refuses'] as const;
export type RenewalReplyKind = (typeof RENEWAL_REPLIES)[number];

export const RENEWAL_REASONS = [
  'missing',
  'retiring',
  'pre-agreed',
  'not-expiring',
  'too-early',
  'years',
  'clause',
  'budget',
  'wage',
  'squad-full',
  'step-down',
  'role',
  'salary',
] as const;
export type RenewalReason = (typeof RENEWAL_REASONS)[number];

export interface RenewalReply {
  readonly kind: RenewalReplyKind;
  readonly reason?: RenewalReason;
  /** Запрос игрока по зарплате при отказе из-за неё. */
  readonly amount?: number;
}

export interface RenewalStep {
  readonly season: SeasonState;
  readonly reply: RenewalReply;
}

/** 1 января сезона: письмо об истекающих контрактах и начало предконтрактов. */
export function preContractDay(seasonNo: number): number {
  return dayOf({ year: seasonStartYear(seasonNo) + 1, month: 1, day: 1 });
}

/** Контракт истекает в конце этого сезона. */
export function isExpiring(player: Player, seasonNo: number): boolean {
  return player.contract.untilSeason <= seasonNo && player.loan === undefined;
}

export function preContractOf(state: SeasonState, playerId: PlayerId): PreContract | undefined {
  return state.contracts.pre.find((one) => one.playerId === playerId);
}

export function renewalTalkOf(state: SeasonState, playerId: PlayerId): RenewalTalk | undefined {
  return state.contracts.talks.find((one) => one.playerId === playerId);
}

export function isRenewalBlocked(talk: RenewalTalk | undefined, day: number): boolean {
  return talk?.blockedUntil !== undefined && day < talk.blockedUntil;
}

/**
 * Запрос зарплаты при продлении и предконтракте: рыночная зарплата игрока по
 * роли, но не ниже нынешней — на понижение никто не соглашается. От рынка, а не
 * от нынешней зарплаты: иначе каждое продление умножало бы её заново.
 * Недовольный просит больше.
 */
export function renewalDemand(player: Player, role: SquadRole, withClause: boolean): number {
  const market: Player = {
    ...player,
    contract: { ...player.contract, wage: weeklyWage(player.value, player.overall) },
  };
  const demand = Math.max(playerDemand(market, role, withClause), Math.ceil(player.contract.wage / 500) * 500);
  return player.morale < UNHAPPY_MORALE ? Math.ceil((demand * UNHAPPY_WAGE_PCT) / 100 / 500) * 500 : demand;
}

function findPlayer(league: League, playerId: PlayerId): { club: Club; player: Player } | undefined {
  for (const club of league.clubs) {
    const player = club.squad.find((one) => one.id === playerId);
    if (player !== undefined) {
      return { club, player };
    }
  }
  return undefined;
}

function withTalk(state: SeasonState, talk: RenewalTalk | undefined, playerId: PlayerId): SeasonState {
  const talks = state.contracts.talks.filter((one) => one.playerId !== playerId);
  return { ...state, contracts: { ...state.contracts, talks: talk === undefined ? talks : [...talks, talk] } };
}

/** Отказ съедает терпение: третий — перерыв на RENEWAL_BLOCK_DAYS. */
function refused(state: SeasonState, playerId: PlayerId, reply: RenewalReply): RenewalStep {
  const rounds = (renewalTalkOf(state, playerId)?.rounds ?? 0) + 1;
  if (rounds >= TALK_PATIENCE) {
    return {
      season: withTalk(state, { playerId, rounds: 0, blockedUntil: state.date + RENEWAL_BLOCK_DAYS }, playerId),
      reply: { ...reply, kind: 'walked-away' },
    };
  }
  return { season: withTalk(state, { playerId, rounds }, playerId), reply };
}

/** Формальные условия контракта: срок, отступные, подъёмные из бюджета. */
function termsReason(player: Player, club: Club, terms: ContractOffer, extraWage: number): RenewalReason | undefined {
  if (!Number.isInteger(terms.years) || terms.years < CONTRACT_YEARS_MIN || terms.years > CONTRACT_YEARS_MAX) {
    return 'years';
  }
  if (terms.releaseClause !== undefined && (!Number.isInteger(terms.releaseClause) || terms.releaseClause < player.value)) {
    return 'clause';
  }
  if (!Number.isInteger(terms.bonus) || terms.bonus < 0 || terms.bonus > club.budget.transfer) {
    return 'budget';
  }
  if (!Number.isInteger(terms.wage) || extraWage > club.budget.wage) {
    return 'wage';
  }
  return undefined;
}

/** Согласен ли игрок на роль и зарплату; undefined — согласен. */
function playerAnswer(player: Player, club: Club, terms: ContractOffer): RenewalReply | undefined {
  if (!acceptsRole(player, club, terms.role)) {
    return { kind: 'rejected', reason: 'role' };
  }
  const demand = renewalDemand(player, terms.role, terms.releaseClause !== undefined);
  const covered =
    terms.wage * 100 >= demand * (100 - BONUS_COVER_PCT) && terms.bonus >= bonusNeeded(demand, terms.wage, terms.years);
  return terms.wage < demand && !covered ? { kind: 'rejected', reason: 'salary', amount: demand } : undefined;
}

function contractOf(terms: ContractOffer, untilSeason: number) {
  return {
    wage: terms.wage,
    untilSeason,
    role: terms.role,
    ...(terms.releaseClause === undefined ? {} : { releaseClause: terms.releaseClause }),
  };
}

/**
 * Продление своего игрока. Новый контракт считается со следующего сезона:
 * `years` сезонов после текущего. Разница зарплаты — из свободной ведомости,
 * подъёмные — из трансферного бюджета.
 */
export function renewContract(state: SeasonState, playerId: PlayerId, terms: ContractOffer): RenewalStep {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  const player = club?.squad.find((one) => one.id === playerId);
  if (club === undefined || player === undefined || player.loan !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'missing' } };
  }
  if (player.retiring === true) {
    return { season: state, reply: { kind: 'rejected', reason: 'retiring' } };
  }
  if (preContractOf(state, playerId) !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'pre-agreed' } };
  }
  if (isRenewalBlocked(renewalTalkOf(state, playerId), state.date)) {
    return { season: state, reply: { kind: 'blocked' } };
  }
  if (player.morale < REFUSE_MORALE) {
    return { season: state, reply: { kind: 'refuses' } };
  }
  const extra = terms.wage - player.contract.wage;
  const formal = termsReason(player, club, terms, extra);
  if (formal !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: formal } };
  }
  const answer = playerAnswer(player, club, terms);
  if (answer !== undefined) {
    return refused(state, playerId, answer);
  }
  // Продление — знак доверия: игрок воодушевлён.
  const signed: Player = {
    ...player,
    contract: contractOf(terms, state.seasonNo + terms.years),
    morale: Math.min(player.morale + RENEWAL_MORALE, MORALE_MAX),
  };
  const nextClub: Club = {
    ...club,
    squad: club.squad.map((one) => (one.id === playerId ? signed : one)),
    budget: { transfer: club.budget.transfer - terms.bonus, wage: club.budget.wage - extra },
  };
  const season: SeasonState = {
    ...state,
    world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? nextClub : one)) },
  };
  return { season: withTalk(season, undefined, playerId), reply: { kind: 'signed' } };
}

/**
 * Предконтракт тренера с игроком другого клуба, у которого истекает
 * контракт: с 1 января, без суммы клубу. Подъёмные платятся сразу, зарплата —
 * с перехода в межсезонье.
 */
export function signPreContract(state: SeasonState, playerId: PlayerId, terms: ContractOffer): RenewalStep {
  const found = findPlayer(state.world, playerId);
  const buyer = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (found === undefined || buyer === undefined || found.club.id === buyer.id || found.player.loan !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'missing' } };
  }
  const { club: seller, player } = found;
  if (player.retiring === true) {
    return { season: state, reply: { kind: 'rejected', reason: 'retiring' } };
  }
  if (preContractOf(state, playerId) !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'pre-agreed' } };
  }
  if (!isExpiring(player, state.seasonNo)) {
    return { season: state, reply: { kind: 'rejected', reason: 'not-expiring' } };
  }
  if (state.date < preContractDay(state.seasonNo)) {
    return { season: state, reply: { kind: 'rejected', reason: 'too-early' } };
  }
  if (isRenewalBlocked(renewalTalkOf(state, playerId), state.date)) {
    return { season: state, reply: { kind: 'blocked' } };
  }
  const incoming = state.contracts.pre.filter((one) => one.toClubId === buyer.id).length;
  if (buyer.squad.length + incoming >= MAX_SQUAD_SIZE) {
    return { season: state, reply: { kind: 'rejected', reason: 'squad-full' } };
  }
  if (!willJoin(state.world, seller, buyer, player, 'buy')) {
    return { season: state, reply: { kind: 'rejected', reason: 'step-down' } };
  }
  const formal = termsReason(player, buyer, terms, terms.wage);
  if (formal !== undefined) {
    return { season: state, reply: { kind: 'rejected', reason: formal } };
  }
  const answer = playerAnswer(player, buyer, terms);
  if (answer !== undefined) {
    return refused(state, playerId, answer);
  }
  const pre: PreContract = {
    playerId,
    playerName: player.name,
    fromClubId: seller.id,
    toClubId: buyer.id,
    day: state.date,
    wage: terms.wage,
    role: terms.role,
    untilSeason: state.seasonNo + terms.years,
    ...(terms.releaseClause === undefined ? {} : { releaseClause: terms.releaseClause }),
  };
  const paid: SeasonState = {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((one) =>
        one.id === buyer.id ? { ...one, budget: { ...one.budget, transfer: one.budget.transfer - terms.bonus } } : one,
      ),
    },
    contracts: { ...state.contracts, pre: [...state.contracts.pre, pre] },
  };
  return { season: withTalk(paid, undefined, playerId), reply: { kind: 'signed' } };
}

/** Клуб, куда ИИ уводит игрока: сильнейший по репутации среди тех, кого он усиливает. */
function poacherOf(league: League, seller: Club, player: Player): Club | undefined {
  let best: Club | undefined;
  for (const club of league.clubs) {
    if (club.id === seller.id || upgradeGain(club, player) <= 0 || !willJoin(league, seller, club, player, 'buy')) {
      continue;
    }
    if (best === undefined || club.reputation > best.reputation || (club.reputation === best.reputation && club.id < best.id)) {
      best = club;
    }
  }
  return best;
}

/**
 * Понедельник после 1 января: ИИ договаривается с не продлёнными
 * истекающими игроками тренера. Возвращает новые предконтракты.
 */
export function poachDay(state: SeasonState, day: number): PreContract[] {
  if (day < preContractDay(state.seasonNo) || weekday(day) !== 0) {
    return [];
  }
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined) {
    return [];
  }
  const strength = squadStrength(club);
  const result: PreContract[] = [];
  for (const player of club.squad) {
    if (!isExpiring(player, state.seasonNo) || player.retiring === true || preContractOf(state, player.id) !== undefined) {
      continue;
    }
    const chance = player.overall >= strength - POACH_KEY_MARGIN ? POACH_KEY_PCT : POACH_PCT;
    if (seedFromString(`poach:${player.id}:${day}`) % 100 >= chance) {
      continue;
    }
    const poacher = poacherOf(state.world, club, player);
    if (poacher === undefined) {
      continue;
    }
    result.push({
      playerId: player.id,
      playerName: player.name,
      fromClubId: club.id,
      toClubId: poacher.id,
      day,
      wage: wageDemand(player),
      role: expectedRole(player, poacher),
      untilSeason: state.seasonNo + POACH_YEARS,
    });
  }
  return result;
}

/** Истекающие контракты клуба тренера, не закрытые предконтрактом и не уходящие на пенсию. */
export function expiringPlayers(state: SeasonState): Player[] {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  return (club?.squad ?? []).filter(
    (player) => isExpiring(player, state.seasonNo) && player.retiring !== true && preContractOf(state, player.id) === undefined,
  );
}

/** Игрок по предконтракту в новом клубе: условия договора, сыгранность — по приходу. */
export function preContractPlayer(league: League, player: Player, pre: PreContract): Player {
  const moved: Player = {
    ...player,
    contract: {
      wage: pre.wage,
      untilSeason: pre.untilSeason,
      role: pre.role,
      ...(pre.releaseClause === undefined ? {} : { releaseClause: pre.releaseClause }),
    },
  };
  delete (moved as { sellOn?: unknown }).sellOn;
  return withStartIntegration(league, moved, pre.toClubId);
}
