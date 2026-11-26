/**
 * Модели карьеры тренера. Совет ставит задачу на сезон и ведёт доверие;
 * доверие — целое 0..100, поэтому результат одинаков на любой платформе.
 * Текст для игрока собирает интерфейс: здесь только коды событий.
 */
import type { BoardGoal } from './goals.ts';
import type { ClubId } from '../model/types.ts';
import type { KnockoutStage } from '../europe/knockout.ts';
import type { Manager } from './manager.ts';

export const TRUST_MIN = 0;
export const TRUST_MAX = 100;
/** Доверие при назначении: совет даёт тренеру запас, но не безграничный. */
export const TRUST_START = 60;
/** Ниже этой границы совет увольняет по итогам проваленного сезона. */
export const TRUST_FIRE = 20;
/** Ниже этой границы совет предупреждает тренера. */
export const TRUST_WARNING = 35;

/** Репутация тренера при старте карьеры; шкала та же, что у клубов, 1..100. */
export const MANAGER_REPUTATION_START = 50;

/**
 * `hired` — назначение, `warned` — предупреждение совета, `fired` — увольнение,
 * `objective-met` и `objective-failed` — итог сезонной задачи.
 */
export const CAREER_EVENT_KINDS = [
  'hired',
  'warned',
  'fired',
  'objective-met',
  'objective-failed',
] as const;

export type CareerEventKind = (typeof CAREER_EVENT_KINDS)[number];

export interface CareerEvent {
  readonly seasonNo: number;
  readonly kind: CareerEventKind;
  readonly clubId: ClubId;
  /** Доверие после события: лента читается без пересчёта истории. */
  readonly trust: number;
}

/** Задача совета: место в таблице не ниже targetPlace. */
export interface CareerObjective {
  readonly seasonNo: number;
  readonly clubId: ClubId;
  readonly targetPlace: number;
  /** Стадия еврокубка, до которой нужно дойти; без еврокубка задачи в нём нет. */
  readonly europeStage?: KnockoutStage;
  /** Дополнительные задачи сезона; нет в сейвах до итерации 34. */
  readonly goals?: readonly BoardGoal[];
}

export interface JobOffer {
  readonly id: string;
  readonly clubId: ClubId;
  /** Сезон, с которого тренер приступит к работе. */
  readonly seasonNo: number;
  /** Задача, которую поставит новый совет. */
  readonly targetPlace: number;
}

export interface CareerState {
  /** Тренер игрока: сохраняется при увольнении и переходе в другой клуб. */
  readonly manager: Manager;
  /** false — тренер уволен и ждёт предложения работы. */
  readonly employed: boolean;
  readonly trust: number;
  readonly reputation: number;
  readonly objective: CareerObjective;
  readonly events: readonly CareerEvent[];
  readonly offers: readonly JobOffer[];
  /** Номер следующего предложения работы: идентификаторы обязаны быть воспроизводимы. */
  readonly nextJobNo: number;
}

/** Идентификатор предложения работы по его номеру. */
export function jobOfferId(no: number): string {
  return `job-${String(no).padStart(4, '0')}`;
}
