/**
 * Цена и запросы по зарплате. Все расчёты целочисленные и не зависят от PRNG:
 * одинаковый состав даёт одинаковую цену, поэтому торг воспроизводим.
 */
import { TRANSFER_REQUEST_MORALE } from '../season/morale.ts';
import type { Club, ClubId, League, Player, Position, World } from '../model/types.ts';
import { clubPrestige, countryOf, divisionOf } from '../world/world.ts';
import { clampInt } from '../model/rating.ts';
import { squadStrength } from '../model/generate.ts';

/** Базовая наценка к рыночной стоимости в процентах. */
export const ASK_PREMIUM_PCT = 20;

/** Добавка к цене за каждый пункт превосходства над средним составом, в процентах. */
export const ASK_KEY_PLAYER_PCT = 3;

/** Предел добавки за ключевого игрока в процентах. */
export const ASK_KEY_PLAYER_MAX_PCT = 60;

/** Плата за аренду в процентах от стоимости игрока. */
export const LOAN_FEE_PCT = 8;

/** Надбавка к текущей зарплате, на которую согласится игрок, в процентах. */
export const WAGE_DEMAND_PCT = 115;

/** Минимальный состав: меньше клуб не отпускает игроков. */
export const MIN_SQUAD_SIZE = 20;

/** Максимальный состав: больше клуб не покупает. */
export const MAX_SQUAD_SIZE = 30;

function roundTo(value: number, step: number): number {
  return Math.max(Math.trunc(value / step) * step, step);
}

/**
 * Цена, за которую владелец готов отпустить игрока: стоимость плюс наценка,
 * тем больше, чем сильнее игрок относительно своего же состава.
 */
export function askingPrice(player: Player, club: Club): number {
  const above = clampInt(
    (player.overall - squadStrength(club)) * ASK_KEY_PLAYER_PCT,
    0,
    ASK_KEY_PLAYER_MAX_PCT,
  );
  // Игрок, просящий трансфер, клуб продаёт дешевле.
  const unwanted = player.morale < TRANSFER_REQUEST_MORALE ? -UNHAPPY_DISCOUNT_PCT : 0;
  return roundTo(Math.trunc((player.value * (100 + ASK_PREMIUM_PCT + above + unwanted)) / 100), 25_000);
}

/** Скидка за игрока, который просит трансфер, процентные пункты. */
export const UNHAPPY_DISCOUNT_PCT = 20;

/**
 * Предложение за выставленного на продажу, проценты стоимости. Клуб сам хочет
 * продать, поэтому наценки владельца здесь нет: быстрее, но дешевле, чем
 * дождаться, пока покупатель придёт сам.
 */
export const LISTED_FEE_MIN_PCT = 85;
export const LISTED_FEE_MAX_PCT = 105;

/** Сумма за выставленного игрока; отступных хватает без согласия, дороже них не платят. */
export function listedFee(player: Player, pct: number): number {
  const fee = roundTo(Math.trunc((player.value * pct) / 100), 25_000);
  const clause = player.contract.releaseClause;
  return clause === undefined ? fee : Math.min(fee, clause);
}

/** Плата за аренду: доля от стоимости игрока. */
export function loanFee(player: Player): number {
  return roundTo(Math.trunc((player.value * LOAN_FEE_PCT) / 100), 25_000);
}

/** Зарплата, на которую игрок согласится при переходе. */
export function wageDemand(player: Player): number {
  return roundTo(Math.trunc((player.contract.wage * WAGE_DEMAND_PCT) / 100), 500);
}

/** Запрашиваемая сумма по виду сделки. */
export function priceOf(kind: 'buy' | 'loan', player: Player, club: Club): number {
  return kind === 'buy' ? askingPrice(player, club) : loanFee(player);
}

/** Сколько игроков клуба играют на этой позиции как на основной. */
export function positionCount(club: Club, position: Position): number {
  return club.squad.filter((player) => player.position === position).length;
}

/** Сила клуба на позиции: лучший overall среди игроков позиции, 0 — никого нет. */
export function positionBest(club: Club, position: Position): number {
  let best = 0;
  for (const player of club.squad) {
    if (player.position === position && player.overall > best) {
      best = player.overall;
    }
  }
  return best;
}

/** Владелец может отпустить игрока: состав не опустеет и позиция не останется без людей. */
export function canRelease(club: Club, player: Player): boolean {
  return (
    club.squad.length > MIN_SQUAD_SIZE &&
    positionCount(club, player.position) > 1 &&
    player.loan === undefined &&
    player.retiring !== true
  );
}

/** Покупатель может взять ещё одного игрока. */
/** На сколько репутация клуба ниже может быть у покупателя из дивизиона пониже. */
export const STEP_DOWN_GAP = 10;

/** До какого возраста игрок соглашается на аренду в низший дивизион ради игры. */
export const STEP_DOWN_LOAN_AGE = 23;

/** Уровень дивизиона клуба; у лиги без дивизионов все на одном уровне. */
function tierOf(league: League, clubId: ClubId): number {
  return 'countries' in league ? divisionOf(league as World, clubId).tier : 1;
}

/** Соперники по дивизиону; лига без дивизионов — один дивизион. */
function sameDivision(league: League, a: ClubId, b: ClubId): boolean {
  return !('countries' in league) || divisionOf(league as World, a).id === divisionOf(league as World, b).id;
}

/**
 * Согласен ли игрок перейти: вниз по пирамиде он идёт только в клуб, репутация
 * которого не сильно ниже нынешнего. Молодые соглашаются на аренду вниз ради
 * игровой практики. Внутри одного дивизиона ограничения нет. Между странами
 * сравнивается вес клубов с учётом силы страны (`clubPrestige`) по тому же
 * правилу.
 */
export function willJoin(
  league: League,
  seller: Club,
  buyer: Club,
  player: Player,
  kind: 'buy' | 'loan',
): boolean {
  const world = 'countries' in league ? (league as World) : undefined;
  const abroad = world !== undefined && countryOf(world, buyer.id).id !== countryOf(world, seller.id).id;
  if (!abroad && tierOf(league, buyer.id) <= tierOf(league, seller.id)) {
    return true;
  }
  if (kind === 'loan' && player.age <= STEP_DOWN_LOAN_AGE) {
    return true;
  }
  if (abroad) {
    return clubPrestige(world, buyer.id) + STEP_DOWN_GAP >= clubPrestige(world, seller.id);
  }
  return buyer.reputation + STEP_DOWN_GAP >= seller.reputation;
}

/** Клубу из своего дивизиона отдают в аренду только резерв: слабее состава хотя бы на столько. */
export const LOAN_RIVAL_GAP = 7;

/** На сколько игрок может быть сильнее состава арендатора: выше клуб ищет ему уровень получше. */
export const LOAN_LEVEL_GAP = 8;

export const LOAN_REFUSALS = ['loan-key', 'loan-rival', 'loan-level'] as const;

export type LoanRefusal = (typeof LOAN_REFUSALS)[number];

/**
 * Почему владелец не отдаст игрока в аренду; undefined — отдаст. Основу и тех,
 * кто не слабее состава, не отдают никому. Плата за аренду мала, поэтому
 * держит именно это правило, а не цена. Тренера оно не касается: своих
 * игроков он отдаёт сам.
 */
export function loanRefusal(league: League, seller: Club, buyer: Club, player: Player): LoanRefusal | undefined {
  const below = squadStrength(seller) - player.overall;
  const role = player.contract.role;
  if (below <= 0 || role === 'crucial' || role === 'important' || seller.tactics.lineup.includes(player.id)) {
    return 'loan-key';
  }
  if (below < LOAN_RIVAL_GAP && sameDivision(league, seller.id, buyer.id)) {
    return 'loan-rival';
  }
  return player.overall - squadStrength(buyer) > LOAN_LEVEL_GAP ? 'loan-level' : undefined;
}

/** `any` — можно и купить, и арендовать; `buy` и `loan` — только одно из двух; `none` — никак. */
export const JOIN_LEVELS = ['any', 'buy', 'loan', 'none'] as const;

export type JoinLevel = (typeof JOIN_LEVELS)[number];

/** Как игрока можно получить: согласие игрока и, для аренды, владельца — то, что сказали бы переговоры. */
export function joinLevel(league: League, seller: Club, buyer: Club, player: Player): JoinLevel {
  const buy = willJoin(league, seller, buyer, player, 'buy');
  const loan =
    willJoin(league, seller, buyer, player, 'loan') && loanRefusal(league, seller, buyer, player) === undefined;
  return buy ? (loan ? 'any' : 'buy') : loan ? 'loan' : 'none';
}

export function canAccept(club: Club): boolean {
  return club.squad.length < MAX_SQUAD_SIZE;
}
