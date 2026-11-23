/**
 * Планы развития (docs/plan.md, итерация 28): тренер выбирает своему игроку
 * акцентный атрибут, нагрузку и позицию для переучивания. Опыт и прогресс
 * копятся каждый день целыми очками без PRNG; планы живут в сезоне, а не в
 * игроке, — ИИ-клубам они не нужны.
 */
import { marketValue } from '../model/generate.ts';
import { clampInt, computeOverall, POSITION_WEIGHTS } from '../model/rating.ts';
import type { AttributeKey, Player, PlayerId, Position } from '../model/types.ts';
import { ATTRIBUTE_KEYS } from '../model/types.ts';

export const DEV_INTENSITIES = ['light', 'normal', 'hard'] as const;

export type DevIntensity = (typeof DEV_INTENSITIES)[number];

export interface DevPlan {
  readonly playerId: PlayerId;
  /** Акцентный атрибут: только значимый для основной позиции. */
  readonly focus: AttributeKey;
  readonly intensity: DevIntensity;
  /** Очки опыта к следующему пункту атрибута. */
  readonly xp: number;
  /** Позиция, на которую игрок переучивается. */
  readonly position?: Position;
  /** Очки переучивания на позицию-цель. */
  readonly retrain: number;
}

export interface DevelopmentState {
  readonly plans: readonly DevPlan[];
}

export const EMPTY_DEVELOPMENT: DevelopmentState = { plans: [] };

/** Очков опыта на пункт атрибута. */
export const XP_PER_POINT = 600;

/** Множитель нагрузки для опыта и переучивания. */
export const INTENSITY_FACTOR: Readonly<Record<DevIntensity, number>> = { light: 1, normal: 2, hard: 3 };

/** Доля дневного восстановления фитнеса при нагрузке, проценты. */
export const INTENSITY_RECOVERY_PCT: Readonly<Record<DevIntensity, number>> = { light: 100, normal: 75, hard: 50 };

/** Очков переучивания на соседнюю позицию; на дальнюю — вдвое больше. */
export const RETRAIN_NEAR = 480;
export const RETRAIN_FAR = 960;

/** Соседние позиции: на них переучиваются вдвое быстрее. */
const NEIGHBOURS: Readonly<Record<Position, readonly Position[]>> = {
  GK: [],
  CB: ['DM', 'LB', 'RB'],
  LB: ['CB', 'RB', 'LW'],
  RB: ['CB', 'LB', 'RW'],
  DM: ['CB', 'CM'],
  CM: ['DM', 'AM'],
  AM: ['CM', 'LW', 'RW', 'ST'],
  LW: ['LB', 'RW', 'AM', 'ST'],
  RW: ['RB', 'LW', 'AM', 'ST'],
  ST: ['AM', 'LW', 'RW'],
};

/** Дневная база опыта по возрасту: ветераны в тренировках не растут. */
export function xpBase(age: number): number {
  if (age <= 21) return 4;
  if (age <= 24) return 3;
  if (age <= 28) return 2;
  return age <= 31 ? 1 : 0;
}

/** Дневная скорость переучивания по возрасту. */
export function retrainSpeed(age: number): number {
  if (age <= 23) return 3;
  return age <= 29 ? 2 : 1;
}

/** Атрибуты, которые можно сделать акцентом: значимые для основной позиции. */
export function focusOptions(position: Position): AttributeKey[] {
  return ATTRIBUTE_KEYS.filter((key) => POSITION_WEIGHTS[position][key] > 0);
}

/** Акцент по умолчанию — самый весомый атрибут позиции. */
export function defaultFocus(position: Position): AttributeKey {
  const weights = POSITION_WEIGHTS[position];
  return focusOptions(position).reduce((best, key) => (weights[key] > weights[best] ? key : best));
}

/** Можно ли переучивать на позицию: не на основную, не на знакомую и не через линию вратаря. */
export function canRetrain(player: Player, target: Position): boolean {
  if (target === player.position || player.altPositions.includes(target)) {
    return false;
  }
  return (target === 'GK') === (player.position === 'GK');
}

/** Сколько очков нужно на переучивание. */
export function retrainNeeded(from: Position, to: Position): number {
  return NEIGHBOURS[from].includes(to) ? RETRAIN_NEAR : RETRAIN_FAR;
}

/** Дней до освоения позиции при текущей нагрузке; undefined — не растёт. */
export function retrainDaysLeft(player: Player, plan: DevPlan): number | undefined {
  if (plan.position === undefined) {
    return undefined;
  }
  const daily = retrainSpeed(player.age) * INTENSITY_FACTOR[plan.intensity];
  return Math.ceil((retrainNeeded(player.position, plan.position) - plan.retrain) / daily);
}

export function planOf(state: DevelopmentState, playerId: PlayerId): DevPlan | undefined {
  return state.plans.find((plan) => plan.playerId === playerId);
}

export const DEV_ERRORS = ['unknown', 'focus', 'position'] as const;

export type DevError = (typeof DEV_ERRORS)[number];

export type DevResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: DevError };

/** Что тренер задаёт в плане; опыт и прогресс считает ядро. */
export interface DevChoice {
  readonly focus: AttributeKey;
  readonly intensity: DevIntensity;
  readonly position?: Position | undefined;
}

/**
 * Назначить или изменить план. Смена акцента не сбрасывает опыт — тренируется
 * тот же игрок; смена позиции-цели обнуляет переучивание.
 */
export function setPlan(state: DevelopmentState, player: Player, choice: DevChoice): DevResult<DevelopmentState> {
  if (!focusOptions(player.position).includes(choice.focus)) {
    return { ok: false, error: 'focus' };
  }
  if (choice.position !== undefined && !canRetrain(player, choice.position)) {
    return { ok: false, error: 'position' };
  }
  const old = planOf(state, player.id);
  const plan: DevPlan = {
    playerId: player.id,
    focus: choice.focus,
    intensity: choice.intensity,
    xp: old?.xp ?? 0,
    ...(choice.position === undefined ? {} : { position: choice.position }),
    retrain: old !== undefined && old.position === choice.position ? old.retrain : 0,
  };
  return {
    ok: true,
    value: {
      plans: old === undefined ? [...state.plans, plan] : state.plans.map((one) => (one === old ? plan : one)),
    },
  };
}

export function removePlan(state: DevelopmentState, playerId: PlayerId): DevelopmentState {
  return { plans: state.plans.filter((plan) => plan.playerId !== playerId) };
}

/** Игрок с новыми атрибутами: сила и стоимость пересчитаны, потенциал не ниже силы. */
function withAttributes(player: Player, attributes: Player['attributes']): Player {
  const overall = computeOverall(attributes, player.position);
  const potential = Math.max(player.potential, overall);
  return { ...player, attributes, overall, potential, value: marketValue(overall, potential, player.age) };
}

/**
 * Знакомую позицию сделать основной: сила считается по её весам, потенциал
 * сдвигается на ту же разницу — потолок тот же, меняется только мерка.
 */
export function makeMainPosition(player: Player, position: Position): Player | undefined {
  if (!player.altPositions.includes(position)) {
    return undefined;
  }
  const overall = computeOverall(player.attributes, position);
  const potential = clampInt(Math.max(player.potential + overall - player.overall, overall), 1, 99);
  return {
    ...player,
    position,
    altPositions: [player.position, ...player.altPositions.filter((one) => one !== position)],
    overall,
    potential,
    value: marketValue(overall, potential, player.age),
  };
}

export interface DevDay {
  readonly squad: readonly Player[];
  readonly development: DevelopmentState;
  /** Освоенные за день позиции — для писем. */
  readonly learned: readonly { readonly player: Player; readonly position: Position }[];
}

/**
 * День тренировок клуба тренера: опыт растит акцентный атрибут, переучивание
 * копит прогресс. Планы ушедших из клуба игроков снимаются.
 */
export function developmentDay(squad: readonly Player[], state: DevelopmentState): DevDay {
  if (state.plans.length === 0) {
    return { squad, development: state, learned: [] };
  }
  const byId = new Map(squad.map((player) => [player.id, player]));
  const updated = new Map<PlayerId, Player>();
  const learned: { player: Player; position: Position }[] = [];
  const plans: DevPlan[] = [];
  for (const plan of state.plans) {
    const player = byId.get(plan.playerId);
    if (player === undefined) {
      continue;
    }
    let next = player;
    let xp = plan.xp;
    // Травмированный не тренируется; дошедший до потолка не копит опыт впустую.
    const trains = player.injuryDaysLeft === 0;
    if (trains && player.overall < player.potential && player.attributes[plan.focus] < 99) {
      xp += xpBase(player.age) * INTENSITY_FACTOR[plan.intensity];
      if (xp >= XP_PER_POINT) {
        xp -= XP_PER_POINT;
        next = withAttributes(next, { ...next.attributes, [plan.focus]: next.attributes[plan.focus] + 1 });
      }
    }
    let position = plan.position;
    let retrain = plan.retrain;
    if (trains && position !== undefined) {
      retrain += retrainSpeed(player.age) * INTENSITY_FACTOR[plan.intensity];
      if (retrain >= retrainNeeded(player.position, position)) {
        next = { ...next, altPositions: [...next.altPositions, position] };
        learned.push({ player: next, position });
        position = undefined;
        retrain = 0;
      }
    }
    if (next !== player) {
      updated.set(player.id, next);
    }
    plans.push({
      playerId: plan.playerId,
      focus: plan.focus,
      intensity: plan.intensity,
      xp,
      ...(position === undefined ? {} : { position }),
      retrain,
    });
  }
  return {
    squad: updated.size === 0 ? squad : squad.map((player) => updated.get(player.id) ?? player),
    development: { plans },
    learned,
  };
}

/** Доля дневного восстановления по планам клуба: игроки без плана отдыхают полностью. */
export function recoveryShares(state: DevelopmentState): ReadonlyMap<PlayerId, number> {
  return new Map(
    state.plans
      .filter((plan) => INTENSITY_RECOVERY_PCT[plan.intensity] < 100)
      .map((plan) => [plan.playerId, INTENSITY_RECOVERY_PCT[plan.intensity]] as const),
  );
}
