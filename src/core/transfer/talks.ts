/**
 * Переговоры тренера в два шага (docs/plan.md, итерация 26): сначала сумма с
 * клубом-владельцем, затем контракт с игроком. Ответы детерминированы — они
 * зависят только от состояния лиги и ставок, PRNG не трогается.
 */
import { squadStrength } from '../model/generate.ts';
import type { Club, ClubId, League, Player, PlayerId, SquadRole } from '../model/types.ts';
import { checkOffer, HAGGLE_FLOOR_PCT, partiesOf } from './offer.ts';
import type { DealTerms, OfferReason, TransferDeal, TransferKind, TransferOffer } from './types.ts';
import { askingPrice, loanFee, wageDemand } from './value.ts';

/** Сколько ставок клуб или игрок выслушивают, прежде чем прервать разговор. */
export const TALK_PATIENCE = 3;

/** На сколько дней сорванные переговоры закрывают дорогу к игроку. */
export const TALK_BLOCK_DAYS = 7;

/** Допустимые проценты от перепродажи. */
export const SELL_ON_OPTIONS = [0, 10, 20, 30] as const;

/** Каждые 10% от перепродажи снижают запрос владельца на столько процентов. */
export const SELL_ON_DISCOUNT_PER_10 = 5;

/** Запрос зарплаты по роли, проценты от базового запроса игрока. */
export const ROLE_WAGE_PCT: Readonly<Record<SquadRole, number>> = {
  crucial: 130,
  important: 115,
  rotation: 100,
  sporadic: 90,
  prospect: 85,
};

/** Отступные снижают запрос зарплаты на столько процентов. */
export const CLAUSE_WAGE_DISCOUNT_PCT = 5;

/** До какого возраста игрок согласен на роль перспективного. */
export const PROSPECT_AGE_MAX = 21;

/** Подъёмные закрывают нехватку зарплаты не больше этой доли запроса, проценты. */
export const BONUS_COVER_PCT = 10;

export const WEEKS_PER_SEASON = 52;

export const CONTRACT_YEARS_MIN = 1;
export const CONTRACT_YEARS_MAX = 5;

/** Насколько сила игрока выше силы состава покупателя для каждой роли. */
const ROLE_THRESHOLDS: readonly (readonly [SquadRole, number])[] = [
  ['crucial', 5],
  ['important', 0],
  ['rotation', -6],
];

/** Чем больше, тем скромнее роль; перспективный стоит наравне с резервом. */
const ROLE_RANK: Readonly<Record<SquadRole, number>> = {
  crucial: 0,
  important: 1,
  rotation: 2,
  sporadic: 3,
  prospect: 3,
};

export const TALK_STAGES = ['club', 'player', 'failed'] as const;

export type TalkStage = (typeof TALK_STAGES)[number];

export interface Talk {
  readonly id: string;
  readonly kind: TransferKind;
  readonly playerId: PlayerId;
  readonly fromClubId: ClubId;
  readonly stage: TalkStage;
  /** Сколько ставок уже выслушано на текущем шаге. */
  readonly rounds: number;
  /** Последнее встречное предложение клуба и процент, при котором оно сделано. */
  readonly counterFee?: number;
  readonly counterSellOnPct?: number;
  /** Сумма и процент, на которых сошлись с клубом. */
  readonly agreedFee?: number;
  readonly sellOnPct: number;
  /** До какого дня (не включая) переговоры закрыты после срыва. */
  readonly blockedUntil?: number;
  /** Последний запрос игрока по зарплате — подсказка после отказа. */
  readonly demand?: number;
}

/** Ответ на ставку. `walked-away` — терпение кончилось сейчас, `blocked` — ещё раньше. */
export const TALK_REPLIES = ['agreed', 'countered', 'rejected', 'walked-away', 'blocked', 'signed'] as const;

export type TalkReplyKind = (typeof TALK_REPLIES)[number];

/**
 * Почему отказ. Кроме кодов формальной проверки: `role` — роль ниже
 * ожидаемой, `years` — срок вне 1–5, `clause` — отступные ниже стоимости,
 * `stage` — шаг переговоров не тот.
 */
export type TalkReason = OfferReason | 'role' | 'years' | 'clause' | 'stage';

export interface TalkReply {
  readonly kind: TalkReplyKind;
  readonly reason?: TalkReason;
  /** Встречная сумма клуба или запрос игрока по зарплате. */
  readonly amount?: number;
}

export interface TalkStep {
  readonly talk: Talk;
  readonly reply: TalkReply;
  /** Есть, если сделка состоялась. */
  readonly deal?: TransferDeal;
}

function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/** Запрос владельца с учётом процента от перепродажи. */
export function clubAsk(kind: TransferKind, player: Player, seller: Club, sellOnPct: number): number {
  if (kind === 'loan') {
    return loanFee(player);
  }
  const discount = (sellOnPct / 10) * SELL_ON_DISCOUNT_PER_10;
  return roundUp(Math.trunc((askingPrice(player, seller) * (100 - discount)) / 100), 25_000);
}

/** Роль, на которую игрок рассчитывает в составе покупателя. */
export function expectedRole(player: Player, buyer: Club): SquadRole {
  const gap = player.overall - squadStrength(buyer);
  for (const [role, threshold] of ROLE_THRESHOLDS) {
    if (gap >= threshold) {
      return role;
    }
  }
  return 'sporadic';
}

/** Согласен ли игрок на роль: не скромнее ожидаемой, перспективный — только молодым. */
export function acceptsRole(player: Player, buyer: Club, role: SquadRole): boolean {
  if (role === 'prospect' && player.age > PROSPECT_AGE_MAX) {
    return false;
  }
  return ROLE_RANK[role] <= ROLE_RANK[expectedRole(player, buyer)];
}

/** Запрос зарплаты игрока при данной роли и наличии отступных. */
export function playerDemand(player: Player, role: SquadRole, withClause: boolean): number {
  const byRole = Math.trunc((wageDemand(player) * ROLE_WAGE_PCT[role]) / 100);
  const pct = withClause ? 100 - CLAUSE_WAGE_DISCOUNT_PCT : 100;
  return roundUp(Math.trunc((byRole * pct) / 100), 500);
}

/** Подъёмные, которыми закрывается нехватка зарплаты на весь срок. */
export function bonusNeeded(demand: number, wage: number, years: number): number {
  return Math.max(demand - wage, 0) * WEEKS_PER_SEASON * years;
}

export function newTalk(id: string, kind: TransferKind, player: Player, seller: Club): Talk {
  return { id, kind, playerId: player.id, fromClubId: seller.id, stage: 'club', rounds: 0, sellOnPct: 0 };
}

export function isBlocked(talk: Talk, day: number): boolean {
  return talk.stage === 'failed' && talk.blockedUntil !== undefined && day < talk.blockedUntil;
}

function patience(talk: Talk, day: number, reply: TalkReply, extra: Partial<Talk> = {}): TalkStep {
  const rounds = talk.rounds + 1;
  if (rounds >= TALK_PATIENCE) {
    return {
      talk: { ...talk, ...extra, rounds, stage: 'failed', blockedUntil: day + TALK_BLOCK_DAYS },
      reply: { ...reply, kind: 'walked-away' },
    };
  }
  return { talk: { ...talk, ...extra, rounds }, reply };
}

function offerOf(talk: Talk, buyerId: ClubId, fee: number, wage: number, day: number): TransferOffer {
  return { id: talk.id, kind: talk.kind, playerId: talk.playerId, fromClubId: talk.fromClubId, toClubId: buyerId, fee, wage, day };
}

/**
 * Ставка клубу. Сумма не ниже запроса или последнего встречного — согласие;
 * не ниже HAGGLE_FLOOR_PCT запроса — встречное посередине; ниже — отказ.
 */
export function bidToClub(
  league: League,
  talk: Talk,
  buyerId: ClubId,
  fee: number,
  sellOnPct: number,
  day: number,
): TalkStep {
  if (isBlocked(talk, day)) {
    return { talk, reply: { kind: 'blocked' } };
  }
  const fresh: Talk = talk.stage === 'failed' ? { ...talk, stage: 'club', rounds: 0 } : talk;
  if (fresh.stage !== 'club') {
    return { talk, reply: { kind: 'rejected', reason: 'stage' } };
  }
  const pct = talk.kind === 'loan' ? 0 : sellOnPct;
  if (!(SELL_ON_OPTIONS as readonly number[]).includes(pct) || !Number.isInteger(fee) || fee < 0) {
    return { talk: fresh, reply: { kind: 'rejected', reason: 'missing' } };
  }
  const probe = offerOf(fresh, buyerId, fee, 0, day);
  const parties = partiesOf(league, probe);
  if (parties === undefined) {
    return { talk: fresh, reply: { kind: 'rejected', reason: 'missing' } };
  }
  // Зарплату на этом шаге не обсуждают.
  const reason = checkOffer(league, probe, false);
  if (reason !== 'ok') {
    return { talk: fresh, reply: { kind: 'rejected', reason } };
  }
  const ask = clubAsk(talk.kind, parties.player, parties.seller, pct);
  const counter = fresh.counterSellOnPct === pct ? fresh.counterFee : undefined;
  if (fee >= Math.min(ask, counter ?? ask)) {
    return {
      talk: { ...fresh, stage: 'player', rounds: 0, agreedFee: fee, sellOnPct: pct },
      reply: { kind: 'agreed', amount: fee },
    };
  }
  if (fee * 100 >= ask * HAGGLE_FLOOR_PCT) {
    const middle = roundUp(Math.trunc((fee + ask) / 2), 25_000);
    const next = Math.min(middle, counter ?? middle);
    return patience(fresh, day, { kind: 'countered', reason: 'price', amount: next }, {
      counterFee: next,
      counterSellOnPct: pct,
    });
  }
  return patience(fresh, day, { kind: 'rejected', reason: 'price' });
}

export interface ContractOffer {
  /** Зарплата в евро в неделю. */
  readonly wage: number;
  /** Срок в сезонах; у аренды не учитывается. */
  readonly years: number;
  readonly role: SquadRole;
  /** Подъёмные в евро. */
  readonly bonus: number;
  /** Отступные в евро; у аренды не учитываются. */
  readonly releaseClause?: number;
}

/**
 * Контракт игроку после согласия клуба. Согласие исполняет сделку: условия
 * уходят в неё целиком, деньги считает applyDeal.
 */
export function offerContract(
  league: League,
  talk: Talk,
  buyerId: ClubId,
  terms: ContractOffer,
  day: number,
  seasonNo: number,
): TalkStep {
  if (isBlocked(talk, day)) {
    return { talk, reply: { kind: 'blocked' } };
  }
  if (talk.stage !== 'player' || talk.agreedFee === undefined) {
    return { talk, reply: { kind: 'rejected', reason: 'stage' } };
  }
  const fee = talk.agreedFee;
  const probe = offerOf(talk, buyerId, fee, terms.wage, day);
  const parties = partiesOf(league, probe);
  if (parties === undefined) {
    return { talk, reply: { kind: 'rejected', reason: 'missing' } };
  }
  const loan = talk.kind === 'loan';
  const clause = loan ? undefined : terms.releaseClause;
  if (!loan && (!Number.isInteger(terms.years) || terms.years < CONTRACT_YEARS_MIN || terms.years > CONTRACT_YEARS_MAX)) {
    return { talk, reply: { kind: 'rejected', reason: 'years' } };
  }
  if (clause !== undefined && (!Number.isInteger(clause) || clause < parties.player.value)) {
    return { talk, reply: { kind: 'rejected', reason: 'clause' } };
  }
  if (!Number.isInteger(terms.bonus) || terms.bonus < 0 || fee + terms.bonus > parties.buyer.budget.transfer) {
    return { talk, reply: { kind: 'rejected', reason: 'budget' } };
  }
  // Формальная проверка без запроса по зарплате: его здесь решает роль.
  const formal = checkOffer(league, probe, false);
  if (formal !== 'ok') {
    return { talk, reply: { kind: 'rejected', reason: formal } };
  }
  if (terms.wage > parties.buyer.budget.wage) {
    return { talk, reply: { kind: 'rejected', reason: 'wage' } };
  }
  if (!acceptsRole(parties.player, parties.buyer, terms.role)) {
    return patience(talk, day, { kind: 'rejected', reason: 'role' });
  }
  const years = loan ? 1 : terms.years;
  const demand = playerDemand(parties.player, terms.role, clause !== undefined);
  const covered =
    terms.wage * 100 >= demand * (100 - BONUS_COVER_PCT) && terms.bonus >= bonusNeeded(demand, terms.wage, years);
  if (terms.wage < demand && !covered) {
    return patience(talk, day, { kind: 'rejected', reason: 'salary', amount: demand }, { demand });
  }
  const dealTerms: DealTerms = {
    // Срок — сезоны после текущего, как у продления и свободных агентов; аренда — до лета.
    untilSeason: loan ? seasonNo : seasonNo + years,
    role: terms.role,
    ...(clause === undefined ? {} : { releaseClause: clause }),
    sellOnPct: talk.sellOnPct,
    bonus: terms.bonus,
  };
  const deal: TransferDeal = {
    day,
    kind: talk.kind,
    playerId: talk.playerId,
    playerName: parties.player.name,
    fromClubId: talk.fromClubId,
    toClubId: buyerId,
    fee,
    wage: terms.wage,
    terms: dealTerms,
  };
  return { talk, reply: { kind: 'signed' }, deal };
}
