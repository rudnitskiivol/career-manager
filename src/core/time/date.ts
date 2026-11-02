/**
 * Игровая дата. В ядре время — целое число дней от начала карьеры (день 0 —
 * 1 августа первого сезона), а не `Date`: так дата сериализуется одним числом,
 * не зависит от часового пояса и одинаково считается на любой платформе.
 * Названия месяцев и дней недели собирает интерфейс.
 */

/** Календарный год, в котором начинается первый сезон карьеры. */
export const CAREER_START_YEAR = 2026;

export const SEASON_START_MONTH = 8;
export const SEASON_START_DAY = 1;
export const SEASON_END_MONTH = 5;
export const SEASON_END_DAY = 31;

/** Календарная дата: месяц 1–12, число 1–31. */
export interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** День недели: 0 — понедельник … 6 — воскресенье. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const SATURDAY: Weekday = 5;
export const WEDNESDAY: Weekday = 2;
export const TUESDAY: Weekday = 1;
export const THURSDAY: Weekday = 3;

const DAYS_IN_400_YEARS = 146097;

// Деление с округлением вниз: для отрицательных дней `Math.trunc` дал бы сдвиг.
const div = (a: number, b: number): number => Math.floor(a / b);
const mod = (a: number, b: number): number => a - div(a, b) * b;

/**
 * Номер дня от 1 января 1970 по пролептическому григорианскому календарю
 * (алгоритм days_from_civil Говарда Хиннанта). Год сдвигается на март, чтобы
 * 29 февраля оказалось последним днём «года» и високосность не ломала формулу.
 */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = div(y, 400);
  const yearOfEra = y - era * 400;
  const shiftedMonth = month > 2 ? month - 3 : month + 9;
  const dayOfYear = div(153 * shiftedMonth + 2, 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + div(yearOfEra, 4) - div(yearOfEra, 100) + dayOfYear;
  return era * DAYS_IN_400_YEARS + dayOfEra - 719468;
}

function civilFromDays(days: number): CalendarDate {
  const z = days + 719468;
  const era = div(z, DAYS_IN_400_YEARS);
  const dayOfEra = z - era * DAYS_IN_400_YEARS;
  const yearOfEra = div(
    dayOfEra - div(dayOfEra, 1460) + div(dayOfEra, 36524) - div(dayOfEra, 146096),
    365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + div(yearOfEra, 4) - div(yearOfEra, 100));
  const shiftedMonth = div(5 * dayOfYear + 2, 153);
  const day = dayOfYear - div(153 * shiftedMonth + 2, 5) + 1;
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

const CAREER_EPOCH = daysFromCivil(CAREER_START_YEAR, SEASON_START_MONTH, SEASON_START_DAY);

export function isLeapYear(year: number): boolean {
  return (mod(year, 4) === 0 && mod(year, 100) !== 0) || mod(year, 400) === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** Игровой день по календарной дате; дата должна существовать. */
export function dayOf(date: CalendarDate): number {
  const { year, month, day } = date;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error(`Дата должна быть из целых чисел: ${year}-${month}-${day}`);
  }
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Несуществующая дата: ${year}-${month}-${day}`);
  }
  return daysFromCivil(year, month, day) - CAREER_EPOCH;
}

export function calendarDate(day: number): CalendarDate {
  if (!Number.isInteger(day)) throw new Error(`Игровой день должен быть целым: ${day}`);
  return civilFromDays(day + CAREER_EPOCH);
}

export function weekday(day: number): Weekday {
  // 1 января 1970 — четверг, то есть 3 при отсчёте от понедельника.
  return mod(day + CAREER_EPOCH + 3, 7) as Weekday;
}

/** Календарный год, в котором начинается сезон с данным номером (с 1). */
export function seasonStartYear(seasonNo: number): number {
  return CAREER_START_YEAR + seasonNo - 1;
}

export function seasonStartDay(seasonNo: number): number {
  return dayOf({
    year: seasonStartYear(seasonNo),
    month: SEASON_START_MONTH,
    day: SEASON_START_DAY,
  });
}

/** Последний день сезона — 31 мая следующего календарного года. */
export function seasonEndDay(seasonNo: number): number {
  return dayOf({
    year: seasonStartYear(seasonNo) + 1,
    month: SEASON_END_MONTH,
    day: SEASON_END_DAY,
  });
}
