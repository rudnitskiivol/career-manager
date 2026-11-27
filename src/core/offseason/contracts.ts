/**
 * Контракты в межсезонье: кто заканчивает карьеру, кому клуб продлевает договор,
 * кто уходит свободным агентом. Решения принимаются по уже постаревшему игроку,
 * поэтому порядок в межсезонье такой: развитие, затем контракты.
 */
import type { Club, Player } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { Rng } from '../random/rng.ts';
import { seedFromString } from '../random/rng.ts';
import { squadStrength } from '../model/generate.ts';
import { positionCount, wageDemand, MIN_SQUAD_SIZE } from '../transfer/value.ts';

/** Возраст, с которого игрок может завершить карьеру. */
export const RETIRE_AGE_MIN = 33;

/** Возраст, в котором карьера заканчивается наверняка. */
export const RETIRE_AGE_MAX = 40;

/** Срок нового контракта в сезонах. */
export const RENEW_YEARS_MIN = 1;
export const RENEW_YEARS_MAX = 4;

/** На сколько пунктов ниже среднего по составу клуб терпит игрока при продлении. */
export const RENEW_TOLERANCE = 4;

/** Шанс завершить карьеру в процентах: растёт с возрастом. */
export function retireChancePct(age: number): number {
  if (age < RETIRE_AGE_MIN) {
    return 0;
  }
  if (age >= RETIRE_AGE_MAX) {
    return 100;
  }
  // С 33 лет: 20%, 40%, 60%… — волна ветеранов не копится (итерация 36).
  return clampInt((age - RETIRE_AGE_MIN + 1) * RETIRE_STEP_PCT, 0, 100);
}

/** Прибавка шанса завершить карьеру за каждый год после RETIRE_AGE_MIN, п. п. */
export const RETIRE_STEP_PCT = 20;

/** Поправки шанса завершить карьеру, процентные пункты. */
export const RETIRE_KEY_PLAYER = -15;
export const RETIRE_BENCH = 15;
export const RETIRE_UNDER_CONTRACT = -10;
/** Доля минут сезона, ниже которой ветеран считается сидящим на скамейке. */
export const RETIRE_BENCH_PCT = 25;

/**
 * Шанс объявить о завершении карьеры весной. Возраст — следующего сезона:
 * решение о нём. Игрок не слабее состава держится дольше, сидящий на
 * скамейке уходит раньше, действующий контракт удерживает.
 */
export function announceChancePct(player: Player, club: Club, playedPct: number, seasonNo: number): number {
  const age = player.age + 1;
  const base = retireChancePct(age);
  if (base === 0 || base === 100) {
    return base;
  }
  const key = player.overall >= squadStrength(club) ? RETIRE_KEY_PLAYER : 0;
  const bench = playedPct < RETIRE_BENCH_PCT ? RETIRE_BENCH : 0;
  const contract = player.contract.untilSeason > seasonNo ? RETIRE_UNDER_CONTRACT : 0;
  return clampInt(base + key + bench + contract, 0, 100);
}

/** Объявляет ли игрок о завершении: жребий — хеш id и сезона, без PRNG. */
export function announcesRetirement(player: Player, club: Club, playedPct: number, seasonNo: number): boolean {
  const chance = announceChancePct(player, club, playedPct, seasonNo);
  return chance > 0 && seedFromString(`retire:${player.id}:${seasonNo}`) % 100 < chance;
}

/** Завершает ли игрок карьеру. */
export function retires(player: Player, rng: Rng): boolean {
  const chance = retireChancePct(player.age);
  return chance > 0 && rng.nextInt(1, 100) <= chance;
}

/** Истёк ли контракт к началу нового сезона. */
export function contractExpired(player: Player, seasonNo: number): boolean {
  return player.contract.untilSeason < seasonNo;
}

/**
 * Продлевает ли клуб контракт. Молодых с запасом потенциала держат всегда,
 * остальных — если не слабее состава. Пока состав на грани минимума,
 * клуб не отпускает никого: играть сезон было бы некем.
 */
export function willRenew(club: Club, player: Player): boolean {
  if (club.squad.length <= MIN_SQUAD_SIZE || positionCount(club, player.position) <= 1) {
    return true;
  }
  if (player.age <= 23 && player.potential > player.overall) {
    return true;
  }
  return player.overall + RENEW_TOLERANCE >= squadStrength(club);
}

/** Игрок с новым контрактом: зарплата по запросу, срок случаен в допустимых пределах. */
export function renewed(player: Player, seasonNo: number, rng: Rng): Player {
  const years = rng.nextInt(RENEW_YEARS_MIN, RENEW_YEARS_MAX);
  return {
    ...player,
    contract: { wage: wageDemand(player), untilSeason: seasonNo + years - 1 },
  };
}
