import { describe, expect, it } from 'vitest';
import {
  CAREER_START_YEAR,
  calendarDate,
  dayOf,
  daysInMonth,
  isLeapYear,
  SATURDAY,
  seasonEndDay,
  seasonStartDay,
  weekday,
} from './date.ts';

const MS_PER_DAY = 86_400_000;

// Эталон — встроенный Date в UTC: в ядре он запрещён, в тесте служит независимой проверкой.
const utcEpoch = Date.UTC(CAREER_START_YEAR, 7, 1);
const reference = (day: number) => {
  const date = new Date(utcEpoch + day * MS_PER_DAY);
  return {
    date: { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() },
    weekday: (date.getUTCDay() + 6) % 7,
  };
};

describe('игровая дата', () => {
  it('день 0 — 1 августа первого сезона', () => {
    expect(calendarDate(0)).toEqual({ year: CAREER_START_YEAR, month: 8, day: 1 });
    expect(dayOf({ year: CAREER_START_YEAR, month: 8, day: 1 })).toBe(0);
  });

  it('совпадает с григорианским календарём на 200 лет в обе стороны', () => {
    for (let day = -73_000; day <= 73_000; day += 1) {
      const expected = reference(day);
      const actual = calendarDate(day);
      if (actual.year !== expected.date.year || actual.month !== expected.date.month
        || actual.day !== expected.date.day) {
        expect(actual, `день ${day}`).toEqual(expected.date);
      }
      if (weekday(day) !== expected.weekday) expect(weekday(day), `день ${day}`).toBe(expected.weekday);
      if (dayOf(actual) !== day) expect(dayOf(actual), `день ${day}`).toBe(day);
    }
  });

  it('проходит переходы месяцев, лет и 29 февраля', () => {
    const dec31 = dayOf({ year: 2026, month: 12, day: 31 });
    expect(calendarDate(dec31 + 1)).toEqual({ year: 2027, month: 1, day: 1 });
    const feb28 = dayOf({ year: 2028, month: 2, day: 28 });
    expect(calendarDate(feb28 + 1)).toEqual({ year: 2028, month: 2, day: 29 });
    expect(calendarDate(feb28 + 2)).toEqual({ year: 2028, month: 3, day: 1 });
    const feb28NoLeap = dayOf({ year: 2027, month: 2, day: 28 });
    expect(calendarDate(feb28NoLeap + 1)).toEqual({ year: 2027, month: 3, day: 1 });
  });

  it('високосность по правилам 4/100/400', () => {
    expect([2024, 2028, 2000, 2400].map(isLeapYear)).toEqual([true, true, true, true]);
    expect([2026, 2100, 2200, 1900].map(isLeapYear)).toEqual([false, false, false, false]);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
  });

  it('отвергает несуществующие и нецелые даты', () => {
    expect(() => dayOf({ year: 2027, month: 2, day: 29 })).toThrow();
    expect(() => dayOf({ year: 2026, month: 13, day: 1 })).toThrow();
    expect(() => dayOf({ year: 2026, month: 4, day: 31 })).toThrow();
    expect(() => dayOf({ year: 2026, month: 8, day: 1.5 })).toThrow();
    expect(() => calendarDate(0.5)).toThrow();
  });

  it('1 августа 2026 — суббота', () => {
    expect(weekday(0)).toBe(SATURDAY);
  });

  it('сезон идёт с 1 августа по 31 мая следующего года', () => {
    expect(seasonStartDay(1)).toBe(0);
    expect(calendarDate(seasonEndDay(1))).toEqual({ year: CAREER_START_YEAR + 1, month: 5, day: 31 });
    expect(calendarDate(seasonStartDay(3))).toEqual({ year: CAREER_START_YEAR + 2, month: 8, day: 1 });
    expect(seasonEndDay(1) - seasonStartDay(1)).toBe(303);
    // Межсезонье — июнь и июль.
    expect(seasonStartDay(2) - seasonEndDay(1)).toBe(62);
  });
});
