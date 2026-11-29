/**
 * Развитие игрока между сезонами. Молодой растёт к потенциалу тем быстрее, чем
 * больше играл; после DECLINE_AGE сила падает. Итог целочислен и зависит только
 * от состояния игрока, его минут и переданного PRNG.
 */
import type { AttributeKey, Attributes, Player, TrainingFocusId } from '../model/types.ts';
import { ATTRIBUTE_KEYS } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { clampInt, computeOverall, POSITION_WEIGHTS } from '../model/rating.ts';
import { marketValue } from '../model/generate.ts';
import {
  EARLY_DECLINE_AGE,
  EARLY_GROWTH_BONUS,
  EARLY_PEAK_AGE,
  hasTrait,
  LATE_DECLINE_AGE,
  LATE_PEAK_AGE,
} from '../model/traits.ts';

/** Возраст, до которого игрок ещё способен расти. */
export const PEAK_AGE = 27;

/** Возраст, с которого начинается спад. */
export const DECLINE_AGE = 31;

/** Минуты, при которых игрок считается полностью заигранным за сезон. */
export const FULL_SEASON_MINUTES = 2400;

/** Предел роста за один сезон в пунктах силы. */
export const MAX_GROWTH = 6;

/** Предел спада за один сезон в пунктах силы. */
export const MAX_DECLINE = 5;

/** Мораль на старте сезона: сборы выравнивают настроение состава. */
export const PRESEASON_MORALE = 70;

/**
 * Скорость старения атрибутов в четвертях пункта на пункт спада: скорость и
 * физика уходят первыми, затем дриблинг; удар, пас, отбор и вратарская игра
 * держатся дольше всего и стареют наравне. Атрибут теряет
 * `спад × скорость / 4` с округлением, поэтому позиции, где важны скорость и
 * дриблинг, стареют быстрее. Удар и вратарская игра выровнены с отбором
 * (итерация 37): при быстром ударе и медленных вратарях возрастная лига
 * забивала меньше 2,5 за матч.
 */
export const AGING_RATE: Readonly<Record<AttributeKey, number>> = {
  pace: 6,
  physical: 4,
  dribbling: 4,
  shooting: 2,
  passing: 2,
  defending: 2,
  goalkeeping: 2,
};

/** Доля минут, с которой ветеран сдаёт на пункт меньше, и ниже которой — на пункт больше. */
export const VETERAN_PLAYED_PCT = 50;
export const VETERAN_BENCH_PCT = 10;

/** Прибавка к фокусным атрибутам за сезон тренировок сверх обычного роста. */
export const TRAINING_FOCUS_BONUS = 1;

/** Какие атрибуты подтягивает акцент тренировок клуба. */
export const TRAINING_FOCUS_ATTRIBUTES: Readonly<Record<TrainingFocusId, readonly AttributeKey[]>> = {
  balanced: [],
  attacking: ['pace', 'shooting', 'dribbling', 'passing'],
  defending: ['defending', 'physical'],
  physical: ['physical', 'pace'],
  recovery: [],
};

/** Возраст, до которого растёт именно этот игрок: черты развития сдвигают пик. */
export function peakAge(player: Pick<Player, 'traits'>): number {
  if (hasTrait(player, 'early-bloomer')) return EARLY_PEAK_AGE;
  return hasTrait(player, 'late-bloomer') ? LATE_PEAK_AGE : PEAK_AGE;
}

/** Возраст начала спада этого игрока. */
export function declineAge(player: Pick<Player, 'traits'>): number {
  if (hasTrait(player, 'early-bloomer')) return EARLY_DECLINE_AGE;
  return hasTrait(player, 'late-bloomer') ? LATE_DECLINE_AGE : DECLINE_AGE;
}

/** Доля игрового времени в процентах, 0..100. */
export function playtimePct(minutes: number): number {
  return clampInt(Math.trunc((minutes * 100) / FULL_SEASON_MINUTES), 0, 100);
}

/**
 * Рост силы: запас до потенциала, умноженный на игровое время. Без минут игрок
 * прибавляет минимум — тренировки дают меньше, чем матчи.
 */
function growth(player: Player, minutes: number): number {
  const headroom = player.potential - player.overall;
  if (headroom <= 0) {
    return 0;
  }
  const youth = (player.age <= 21 ? (hasTrait(player, 'late-bloomer') ? 1 : 2) : 1) +
    (hasTrait(player, 'early-bloomer') && player.age <= 22 ? EARLY_GROWTH_BONUS : 0);
  const fromMinutes = Math.trunc((headroom * playtimePct(minutes)) / 100);
  return Math.min(Math.trunc((fromMinutes + youth) / 2) + youth, headroom, MAX_GROWTH);
}

/** Спад силы: тем сильнее, чем дальше возраст ушёл от DECLINE_AGE. */
function decline(player: Player): number {
  const years = player.age - declineAge(player) + 1;
  return Math.min(years, MAX_DECLINE);
}

/**
 * Сила спада ветерана за межсезонье: годы после возраста спада с шумом;
 * игра в основе держит форму, скамейка ускоряет спад.
 */
function declineAmount(player: Player, minutes: number, noise: number): number {
  const played = playtimePct(minutes);
  const base = decline(player);
  // Игра смягчает уже заметный спад, а не отменяет первый год: иначе основной
  // ветеран не старел бы вовсе.
  const shift = played >= VETERAN_PLAYED_PCT && base >= 2 ? -1 : played < VETERAN_BENCH_PCT ? 1 : 0;
  return clampInt(base + noise + shift, 0, MAX_DECLINE);
}

/** Атрибуты после года спада: каждый стареет со своей скоростью. */
export function agedAttributes(attributes: Attributes, amount: number): Attributes {
  if (amount === 0) {
    return attributes;
  }
  const next = {} as Record<AttributeKey, number>;
  for (const key of ATTRIBUTE_KEYS) {
    const loss = Math.trunc((amount * AGING_RATE[key] + 2) / 4);
    next[key] = clampInt(attributes[key] - loss, 1, 99);
  }
  return next;
}

/**
 * Изменение силы за межсезонье. Возраст берётся прошлогодний: решение принимается
 * по тому сезону, который игрок отыграл. Для ветерана — величина спада в
 * пунктах (со знаком минус); сила затем считается из постаревших атрибутов.
 */
export function overallDelta(player: Player, minutes: number, rng: Rng): number {
  const noise = rng.nextInt(-1, 1);
  if (player.age >= declineAge(player)) {
    return -declineAmount(player, minutes, noise);
  }
  if (player.age > peakAge(player)) {
    return noise;
  }
  return clampInt(growth(player, minutes) + noise, 0, MAX_GROWTH);
}

/**
 * Атрибуты со сдвигом: меняются только значимые для позиции, поэтому базовая сила
 * двигается ровно на delta; фокусные атрибуты акцента тренировок получают сверху
 * небольшую прибавку.
 */
function shiftAttributes(
  player: Player,
  delta: number,
  focusAttributes: readonly AttributeKey[],
): Attributes {
  if (delta === 0 && focusAttributes.length === 0) {
    return player.attributes;
  }
  const weights = POSITION_WEIGHTS[player.position];
  const next = {} as Record<AttributeKey, number>;
  for (const key of ATTRIBUTE_KEYS) {
    const value = player.attributes[key];
    if (weights[key] === 0) {
      next[key] = value;
      continue;
    }
    const bonus = focusAttributes.includes(key) ? TRAINING_FOCUS_BONUS : 0;
    next[key] = clampInt(value + delta + bonus, 1, 99);
  }
  return next;
}

/**
 * Игрок на год старше: сила и стоимость пересчитаны, форма и фитнес обнулены
 * к предсезонным значениям, дисциплинарные отметки — тоже. Потенциал не меняется —
 * это врождённый потолок.
 */
export function developPlayer(
  player: Player,
  minutes: number,
  trainingFocus: TrainingFocusId,
  rng: Rng,
): Player {
  const delta = overallDelta(player, minutes, rng);
  const focus = TRAINING_FOCUS_ATTRIBUTES[trainingFocus];
  const veteran = player.age >= declineAge(player);
  // Ветеран стареет по атрибутам, акцент тренировок по-прежнему подтягивает свои.
  const attributes = veteran
    ? shiftAttributes({ ...player, attributes: agedAttributes(player.attributes, -delta) }, 0, focus)
    : shiftAttributes(player, delta, focus);
  const overall = computeOverall(attributes, player.position);
  const age = player.age + 1;
  // После пика запаса роста нет: потенциал идёт вниз вместе с силой.
  const potential = player.age > peakAge(player) ? overall : Math.max(player.potential, overall);
  return {
    ...player,
    age,
    attributes,
    overall,
    potential,
    form: 0,
    fitness: 100,
    morale: PRESEASON_MORALE,
    value: marketValue(overall, potential, age),
    injuryDaysLeft: 0,
    yellowCards: 0,
    suspendedMatches: 0,
  };
}
