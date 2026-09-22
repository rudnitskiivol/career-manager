/**
 * Цена и запросы по зарплате. Все расчёты целочисленные и не зависят от PRNG:
 * одинаковый состав даёт одинаковую цену, поэтому торг воспроизводим.
 */
import type { Club, Player, Position } from '../model/types.ts';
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
  return roundTo(Math.trunc((player.value * (100 + ASK_PREMIUM_PCT + above)) / 100), 25_000);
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
    player.loan === undefined
  );
}

/** Покупатель может взять ещё одного игрока. */
export function canAccept(club: Club): boolean {
  return club.squad.length < MAX_SQUAD_SIZE;
}
