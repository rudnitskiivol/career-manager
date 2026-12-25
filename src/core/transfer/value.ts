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

/** `any` — пойдёт и на покупку, и в аренду; `loan` — только в аренду; `none` — никак. */
export const JOIN_LEVELS = ['any', 'loan', 'none'] as const;

export type JoinLevel = (typeof JOIN_LEVELS)[number];

/** Готов ли игрок перейти к покупателю — то, что переговоры сказали бы после ставки. */
export function joinLevel(league: League, seller: Club, buyer: Club, player: Player): JoinLevel {
  if (willJoin(league, seller, buyer, player, 'buy')) {
    return 'any';
  }
  return willJoin(league, seller, buyer, player, 'loan') ? 'loan' : 'none';
}

export function canAccept(club: Club): boolean {
  return club.squad.length < MAX_SQUAD_SIZE;
}
