/**
 * Свободные агенты (docs/plan.md, итерация 32): игроки без контракта живут в
 * пуле сезона. Тренер подписывает их в любой день без суммы клубу, ИИ — по
 * понедельникам трансферных окон; запрос падает с каждым месяцем без клуба.
 * Всё без PRNG: жребий ИИ — хеш id клуба и дня.
 */
import { withStartIntegration } from '../chemistry/chemistry.ts';
import { joinSquad } from '../model/numbers.ts';
import { weeklyWage } from '../model/generate.ts';
import type { Club, League, Player, PlayerId, SquadRole } from '../model/types.ts';
import { RETIRE_BENCH, retireChancePct } from '../offseason/contracts.ts';
import { developPlayer } from '../offseason/progress.ts';
import type { Rng } from '../random/rng.ts';
import { createRng, seedFromString } from '../random/rng.ts';
import { weekday } from '../time/date.ts';
import { upgradeGain } from '../transfer/market.ts';
import type { ContractOffer } from '../transfer/talks.ts';
import { acceptsRole, BONUS_COVER_PCT, bonusNeeded, CONTRACT_YEARS_MAX, CONTRACT_YEARS_MIN, expectedRole, playerDemand, TALK_PATIENCE } from '../transfer/talks.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';
import { isWindowOpen } from '../transfer/window.ts';
import type { RenewalReply, RenewalStep } from './renewal.ts';
import { isRenewalBlocked, RENEWAL_BLOCK_DAYS, renewalTalkOf } from './renewal.ts';
import type { SeasonState } from './season.ts';

export interface FreeAgent {
  readonly player: Player;
  /** День, с которого игрок без клуба. */
  readonly since: number;
}

/** Сколько агентов держит пул: слабейшие сверх него уходят из футбола. */
export const FREE_AGENT_CAP = 300;
/** С какого возраста отпущенный игрок не ищет клуб, а заканчивает. */
export const FREE_AGENT_MAX_AGE = 34;
/** Сколько дней без клуба игрок ждёт, прежде чем уйти из футбола. */
export const FREE_AGENT_MAX_DAYS = 365;
/** Скидка запроса за каждые 30 дней без клуба и её предел, проценты. */
export const FREE_DISCOUNT_PER_MONTH = 5;
export const FREE_DISCOUNT_FLOOR = 60;
/** Фитнес агента без тренировок с командой. */
export const FREE_AGENT_FITNESS = 70;
/** Шанс ИИ-клуба подписать подходящего агента в понедельник окна, проценты. */
export const AI_FREE_SIGN_PCT = 25;
/** Срок контракта агента у ИИ, сезонов после текущего. */
export const AI_FREE_YEARS = 2;
/** Знание скаутской сети об агенте без скаута, проценты. */
export const FREE_AGENT_KNOWLEDGE = 30;

/** Соль потока свободных агентов. */
const FREE_SALT = 0x46524545;

/** Поток PRNG для старения пула: межсезонье остального мира не сдвигается. */
export function freeAgentStream(rngState: number): Rng {
  return createRng((rngState ^ FREE_SALT) >>> 0);
}

export function freeAgentOf(state: SeasonState, playerId: PlayerId): FreeAgent | undefined {
  return state.freeAgents.find((agent) => agent.player.id === playerId);
}

/** Доля запроса агента в процентах: падает на 5% за каждые полные 30 дней без клуба. */
export function freeDemandPct(agent: FreeAgent, day: number): number {
  const months = Math.max(Math.trunc((day - agent.since) / 30), 0);
  return Math.max(100 - months * FREE_DISCOUNT_PER_MONTH, FREE_DISCOUNT_FLOOR);
}

/** Запрос агента: рыночная зарплата по роли со скидкой за время без клуба. */
export function freeAgentDemand(agent: FreeAgent, role: SquadRole, withClause: boolean, day: number): number {
  const market: Player = {
    ...agent.player,
    contract: { ...agent.player.contract, wage: weeklyWage(agent.player.value, agent.player.overall) },
  };
  const full = playerDemand(market, role, withClause);
  return Math.max(Math.ceil((full * freeDemandPct(agent, day)) / 100 / 500) * 500, 500);
}

/** Пул по силе, при равенстве — по id: порядок воспроизводим. */
function ranked(pool: readonly FreeAgent[]): FreeAgent[] {
  return [...pool].sort((a, b) => b.player.overall - a.player.overall || (a.player.id < b.player.id ? -1 : 1));
}

/** Игрок, подписанный из пула: контракт заново, без аренды и процента, не в игровой форме. */
function signedAgent(league: League, agent: FreeAgent, clubId: string, contract: Player['contract']): Player {
  const player: Player = { ...agent.player, contract, fitness: FREE_AGENT_FITNESS, form: 0 };
  delete (player as { loan?: unknown }).loan;
  delete (player as { sellOn?: unknown }).sellOn;
  delete (player as { retiring?: unknown }).retiring;
  return withStartIntegration(league, player, clubId);
}

function rejected(reason: RenewalReply['reason']): RenewalReply {
  return reason === undefined ? { kind: 'rejected' } : { kind: 'rejected', reason };
}

/** Отказ съедает терпение: третий — перерыв, как у продления. */
function refused(state: SeasonState, playerId: PlayerId, reply: RenewalReply): RenewalStep {
  const rounds = (renewalTalkOf(state, playerId)?.rounds ?? 0) + 1;
  const talks = state.contracts.talks.filter((one) => one.playerId !== playerId);
  if (rounds >= TALK_PATIENCE) {
    return {
      season: { ...state, contracts: { ...state.contracts, talks: [...talks, { playerId, rounds: 0, blockedUntil: state.date + RENEWAL_BLOCK_DAYS }] } },
      reply: { ...reply, kind: 'walked-away' },
    };
  }
  return { season: { ...state, contracts: { ...state.contracts, talks: [...talks, { playerId, rounds }] } }, reply };
}

/** Подписание агента тренером: в любой день, без суммы клубу. */
export function signFreeAgent(state: SeasonState, playerId: PlayerId, terms: ContractOffer): RenewalStep {
  const agent = freeAgentOf(state, playerId);
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (agent === undefined || club === undefined) {
    return { season: state, reply: rejected('missing') };
  }
  if (isRenewalBlocked(renewalTalkOf(state, playerId), state.date)) {
    return { season: state, reply: { kind: 'blocked' } };
  }
  if (club.squad.length >= MAX_SQUAD_SIZE) {
    return { season: state, reply: rejected('squad-full') };
  }
  if (!Number.isInteger(terms.years) || terms.years < CONTRACT_YEARS_MIN || terms.years > CONTRACT_YEARS_MAX) {
    return { season: state, reply: rejected('years') };
  }
  if (terms.releaseClause !== undefined && (!Number.isInteger(terms.releaseClause) || terms.releaseClause < agent.player.value)) {
    return { season: state, reply: rejected('clause') };
  }
  if (!Number.isInteger(terms.bonus) || terms.bonus < 0 || terms.bonus > club.budget.transfer) {
    return { season: state, reply: rejected('budget') };
  }
  if (!Number.isInteger(terms.wage) || terms.wage > club.budget.wage) {
    return { season: state, reply: rejected('wage') };
  }
  if (!acceptsRole(agent.player, club, terms.role)) {
    return refused(state, playerId, rejected('role'));
  }
  const demand = freeAgentDemand(agent, terms.role, terms.releaseClause !== undefined, state.date);
  const covered =
    terms.wage * 100 >= demand * (100 - BONUS_COVER_PCT) && terms.bonus >= bonusNeeded(demand, terms.wage, terms.years);
  if (terms.wage < demand && !covered) {
    return refused(state, playerId, { kind: 'rejected', reason: 'salary', amount: demand });
  }
  const player = signedAgent(state.world, agent, club.id, {
    wage: terms.wage,
    untilSeason: state.seasonNo + terms.years,
    role: terms.role,
    ...(terms.releaseClause === undefined ? {} : { releaseClause: terms.releaseClause }),
  });
  const joined: Club = {
    ...club,
    squad: [...club.squad, joinSquad(club.squad, player)],
    budget: { transfer: club.budget.transfer - terms.bonus, wage: club.budget.wage - terms.wage },
  };
  return {
    season: {
      ...state,
      world: { ...state.world, clubs: state.world.clubs.map((one) => (one.id === club.id ? joined : one)) },
      freeAgents: state.freeAgents.filter((one) => one !== agent),
      contracts: { ...state.contracts, talks: state.contracts.talks.filter((one) => one.playerId !== playerId) },
    },
    reply: { kind: 'signed' },
  };
}

export interface FreeSigning {
  readonly clubId: string;
  readonly player: Player;
}

/**
 * Понедельник трансферного окна: ИИ-клубы по убыванию репутации берут
 * лучшего агента, который их усиливает и помещается в ведомость.
 */
export function aiFreeSignings<T extends League>(
  league: T,
  pool: readonly FreeAgent[],
  managedClubId: string,
  day: number,
  seasonNo: number,
): { readonly league: T; readonly pool: readonly FreeAgent[]; readonly signed: readonly FreeSigning[] } {
  if (pool.length === 0 || !isWindowOpen(day) || weekday(day) !== 0) {
    return { league, pool, signed: [] };
  }
  const order = league.clubs
    .filter((club) => club.id !== managedClubId)
    .sort((a, b) => b.reputation - a.reputation || (a.id < b.id ? -1 : 1));
  let left = ranked(pool);
  const updated = new Map<string, Club>();
  const signed: FreeSigning[] = [];
  for (const club of order) {
    if (club.squad.length >= MAX_SQUAD_SIZE || seedFromString(`free:${club.id}:${day}`) % 100 >= AI_FREE_SIGN_PCT) {
      continue;
    }
    const pick = left.find((agent) => {
      const wage = freeAgentDemand(agent, expectedRole(agent.player, club), false, day);
      return upgradeGain(club, agent.player) > 0 && wage <= club.budget.wage;
    });
    if (pick === undefined) {
      continue;
    }
    const role = expectedRole(pick.player, club);
    const wage = freeAgentDemand(pick, role, false, day);
    const player = signedAgent(league, pick, club.id, { wage, untilSeason: seasonNo + AI_FREE_YEARS, role });
    updated.set(club.id, {
      ...club,
      squad: [...club.squad, joinSquad(club.squad, player)],
      budget: { ...club.budget, wage: club.budget.wage - wage },
    });
    signed.push({ clubId: club.id, player });
    left = left.filter((agent) => agent !== pick);
  }
  if (signed.length === 0) {
    return { league, pool, signed };
  }
  const kept = new Set(left);
  return {
    league: { ...league, clubs: league.clubs.map((club) => updated.get(club.id) ?? club) },
    pool: pool.filter((agent) => kept.has(agent)),
    signed,
  };
}

/** Объявляет ли агент 1 марта о завершении: как ветеран со скамейки, без роли в составе. */
export function agentRetires(agent: FreeAgent, seasonNo: number): boolean {
  const base = retireChancePct(agent.player.age + 1);
  const chance = base === 0 || base === 100 ? base : Math.min(base + RETIRE_BENCH, 100);
  return chance > 0 && seedFromString(`retire:${agent.player.id}:${seasonNo}`) % 100 < chance;
}

/** Ищет ли оставшийся без клуба новый: ветераны и объявившие о завершении — нет. */
export function seeksClub(player: Player): boolean {
  return player.age < FREE_AGENT_MAX_AGE && player.retiring !== true;
}

function freeAgent(player: Player, since: number): FreeAgent {
  const free: Player = { ...player, form: 0 };
  delete (free as { integration?: unknown }).integration;
  return { player: free, since };
}

/** Пул с отпущенным посреди сезона игроком: порядок и предел — как у межсезонья. */
export function joinPool(pool: readonly FreeAgent[], player: Player, day: number): readonly FreeAgent[] {
  return seeksClub(player) ? ranked([...pool, freeAgent(player, day)]).slice(0, FREE_AGENT_CAP) : pool;
}

/**
 * Пул в межсезонье: агенты стареют как игроки без минут, объявившие о
 * завершении и ждавшие дольше года уходят, отпущенные клубами приходят.
 */
export function freeAgentsOffseason(
  pool: readonly FreeAgent[],
  released: readonly Player[],
  startDay: number,
  rng: Rng,
): FreeAgent[] {
  const aged = pool
    .filter((agent) => agent.player.retiring !== true && startDay - agent.since <= FREE_AGENT_MAX_DAYS)
    .map((agent) => ({ ...agent, player: developPlayer(agent.player, 0, 'balanced', rng) }));
  const fresh = released
    .filter((player) => seeksClub(player) && player.loan === undefined)
    .map((player) => freeAgent(player, startDay));
  return ranked([...aged, ...fresh]).slice(0, FREE_AGENT_CAP);
}

/** 1 марта: агенты пула решают, заканчивать ли. */
export function announceFreeAgents(pool: readonly FreeAgent[], seasonNo: number): FreeAgent[] {
  return pool.map((agent) =>
    agent.player.retiring !== true && agentRetires(agent, seasonNo) ? { ...agent, player: { ...agent.player, retiring: true } } : agent,
  );
}

