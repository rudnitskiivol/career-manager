/**
 * Черты игроков: 0–3 у каждого, на всю карьеру. Влияние скромное и
 * целочисленное — веса и шансы в процентах. Черты выбираются по позиции,
 * атрибутам и возрасту из отдельного потока PRNG, как нации: их появление не
 * сдвигает остальную генерацию.
 */
import type { Rng } from '../random/rng.ts';
import { createRng } from '../random/rng.ts';
import type { Player, Position } from './types.ts';

export const TRAITS = [
  'finisher',
  'playmaker',
  'shot-stopper',
  'hothead',
  'composed',
  'fragile',
  'iron',
  'tireless',
  'leader',
  'professional',
  'early-bloomer',
  'late-bloomer',
] as const;

export type Trait = (typeof TRAITS)[number];

/** Больше черт у игрока не бывает. */
export const MAX_TRAITS = 3;

/** «Бомбардир»: реализация удара выше на столько десятитысячных. */
export const FINISHER_CONVERSION = 250;
/** «Мастер реакции»: реализация ударов по вратарю ниже на столько десятитысячных. */
export const SHOT_STOPPER_CONVERSION = 200;
/** «Бомбардир» чаще оказывается автором гола в быстрой симуляции, проценты веса. */
export const FINISHER_SCORER_PCT = 125;
/** «Плеймейкер»: вес автора передачи, проценты. */
export const PLAYMAKER_ASSIST_PCT = 140;
/** «Горячая голова» и «Хладнокровный»: вес получателя карточки, проценты. */
export const HOTHEAD_CARD_PCT = 170;
export const COMPOSED_CARD_PCT = 50;
/** «Хрупкий» и «Железный»: вес получателя травмы, проценты. */
export const FRAGILE_INJURY_PCT = 200;
export const IRON_INJURY_PCT = 40;
/** «Неутомимый»: расход фитнеса за минуту, проценты. */
export const TIRELESS_DRAIN_PCT = 75;
/** «Лидер»: поражение бьёт по морали команды слабее — на столько пунктов. */
export const LEADER_LOSS_CUSHION = 1;
/** «Раннее развитие»: растёт до 25 лет с прибавкой, спад — с 30. */
export const EARLY_PEAK_AGE = 25;
export const EARLY_DECLINE_AGE = 30;
export const EARLY_GROWTH_BONUS = 1;
/** «Позднее развитие»: в юности без прибавки, растёт до 29, спад — с 33. */
export const LATE_PEAK_AGE = 29;
export const LATE_DECLINE_AGE = 33;

/** Черты, что не бывают вместе. */
const CONFLICTS: readonly (readonly [Trait, Trait])[] = [
  ['hothead', 'composed'],
  ['fragile', 'iron'],
  ['early-bloomer', 'late-bloomer'],
];

/** Первая несовместимая пара среди черт, если есть. */
export function traitsConflict(traits: readonly Trait[]): readonly [Trait, Trait] | undefined {
  return CONFLICTS.find(([a, b]) => traits.includes(a) && traits.includes(b));
}

export function hasTrait(player: Pick<Player, 'traits'>, trait: Trait): boolean {
  return player.traits.includes(trait);
}

/** Вес с поправкой черты в процентах: без черты — как есть. */
function scaled(weight: number, pct: number): number {
  return Math.trunc((weight * pct) / 100);
}

export function scorerWeight(player: Player, weight: number): number {
  return hasTrait(player, 'finisher') ? scaled(weight, FINISHER_SCORER_PCT) : weight;
}

export function assistWeight(player: Player, weight: number): number {
  return hasTrait(player, 'playmaker') ? scaled(weight, PLAYMAKER_ASSIST_PCT) : weight;
}

export function cardWeight(player: Player, weight: number): number {
  if (hasTrait(player, 'hothead')) return scaled(weight, HOTHEAD_CARD_PCT);
  if (hasTrait(player, 'composed')) return scaled(weight, COMPOSED_CARD_PCT);
  return weight;
}

export function injuryWeight(player: Player, weight: number): number {
  if (hasTrait(player, 'fragile')) return scaled(weight, FRAGILE_INJURY_PCT);
  if (hasTrait(player, 'iron')) return scaled(weight, IRON_INJURY_PCT);
  return weight;
}

/** Расход фитнеса за минуту в сотых долях. */
export function drainPerMinute(player: Player, base: number): number {
  const spent = base - Math.trunc(player.attributes.physical / 5);
  return hasTrait(player, 'tireless') ? scaled(spent, TIRELESS_DRAIN_PCT) : spent;
}

/** Поправка реализации удара от черт бьющего и вратаря, десятитысячные. */
export function conversionBonus(shooter: Player, keeper: Player): number {
  return (
    (hasTrait(shooter, 'finisher') ? FINISHER_CONVERSION : 0) -
    (hasTrait(keeper, 'shot-stopper') ? SHOT_STOPPER_CONVERSION : 0)
  );
}

const ATTACKERS: readonly Position[] = ['ST', 'LW', 'RW', 'AM'];
const CREATORS: readonly Position[] = ['CM', 'AM', 'DM', 'LW', 'RW'];
const DUELLERS: readonly Position[] = ['CB', 'DM', 'CM', 'LB', 'RB'];

/** Что черте важно в игроке. */
export type TraitCandidate = Pick<Player, 'attributes' | 'position' | 'age'>;

/** Вес черты для игрока; 0 — черта ему не положена. */
function traitWeight(trait: Trait, player: TraitCandidate): number {
  const { attributes, position, age } = player;
  const above = (value: number, floor: number) => Math.max(value - floor, 0);
  switch (trait) {
    case 'finisher':
      return ATTACKERS.includes(position) ? above(attributes.shooting, 60) : 0;
    case 'playmaker':
      return CREATORS.includes(position) ? above(attributes.passing, 60) : 0;
    case 'shot-stopper':
      return position === 'GK' ? above(attributes.goalkeeping, 60) : 0;
    case 'hothead':
      return DUELLERS.includes(position) ? 8 : 0;
    case 'composed':
      return 6;
    case 'fragile':
      return 6;
    case 'iron':
      return 2 + Math.trunc(above(attributes.physical, 55) / 2);
    case 'tireless':
      return position === 'GK' ? 0 : above(attributes.physical, 60);
    case 'leader':
      return age >= 28 ? 4 : 0;
    case 'professional':
      return age >= 25 ? 8 : 0;
    case 'early-bloomer':
    case 'late-bloomer':
      return age <= 21 ? 10 : 0;
  }
}

/** Сколько черт у игрока: 35% — ни одной, 40% — одна, 20% — две, 5% — три. */
function traitCount(rng: Rng): number {
  const roll = rng.nextInt(1, 100);
  return roll <= 35 ? 0 : roll <= 75 ? 1 : roll <= 95 ? 2 : 3;
}

/** Черты нового игрока: по весам без повторов и без несовместимых пар. */
export function pickTraits(rng: Rng, player: TraitCandidate): Trait[] {
  const count = traitCount(rng);
  const chosen: Trait[] = [];
  while (chosen.length < count) {
    const candidates = TRAITS.filter(
      (trait) =>
        !chosen.includes(trait) &&
        !CONFLICTS.some(([a, b]) => (trait === a && chosen.includes(b)) || (trait === b && chosen.includes(a))),
    ).map((trait) => [trait, traitWeight(trait, player)] as const);
    const total = candidates.reduce((sum, [, weight]) => sum + weight, 0);
    if (total <= 0) {
      break;
    }
    let roll = rng.nextInt(1, total);
    for (const [trait, weight] of candidates) {
      roll -= weight;
      if (roll <= 0) {
        chosen.push(trait);
        break;
      }
    }
  }
  // Порядок черт — порядок списка: так их и показывать, и сравнивать.
  return TRAITS.filter((trait) => chosen.includes(trait));
}

/** Соль потока черт. */
const TRAIT_SALT = 0x54524954;

export function traitStream(seed: number): Rng {
  return createRng((seed ^ TRAIT_SALT) >>> 0);
}
