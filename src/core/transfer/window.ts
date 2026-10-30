/**
 * Трансферные окна по календарю: летнее — с июня по 31 августа (в сезоне это
 * первый месяц), зимнее — январь. Окно — свойство даты, а не тура, поэтому
 * дедлайн один для всех клубов, сколько бы туров ни пришлось на месяц.
 */
import { calendarDate, daysInMonth } from '../time/date.ts';

export const SUMMER_WINDOW_FIRST_MONTH = 6;
export const SUMMER_WINDOW_LAST_MONTH = 8;
export const WINTER_WINDOW_MONTH = 1;

export const TRANSFER_WINDOWS = ['summer', 'winter', 'closed'] as const;

export type TransferWindow = (typeof TRANSFER_WINDOWS)[number];

/** Какое окно действует в указанный игровой день. */
export function windowAt(day: number): TransferWindow {
  const { month } = calendarDate(day);
  if (month >= SUMMER_WINDOW_FIRST_MONTH && month <= SUMMER_WINDOW_LAST_MONTH) {
    return 'summer';
  }
  return month === WINTER_WINDOW_MONTH ? 'winter' : 'closed';
}

export function isWindowOpen(day: number): boolean {
  return windowAt(day) !== 'closed';
}

/** Сколько дней окно ещё открыто, считая указанный; 0 — окно закрыто. */
export function daysLeftInWindow(day: number): number {
  const window = windowAt(day);
  if (window === 'closed') {
    return 0;
  }
  const date = calendarDate(day);
  const lastMonth = window === 'summer' ? SUMMER_WINDOW_LAST_MONTH : WINTER_WINDOW_MONTH;
  let left = daysInMonth(date.year, date.month) - date.day + 1;
  for (let month = date.month + 1; month <= lastMonth; month += 1) {
    left += daysInMonth(date.year, month);
  }
  return left;
}
