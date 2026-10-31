import { describe, expect, it } from 'vitest';
import { createRng } from '../random/rng.ts';
import {
  calendarDate,
  SATURDAY,
  seasonEndDay,
  seasonStartDay,
  TUESDAY,
  weekday,
} from '../time/date.ts';
import { lastSaturdays, roundDates } from './dates.ts';
import { fixturesOfRound, generateSchedule, roundCount } from './schedule.ts';

const clubIds = Array.from({ length: 20 }, (_, index) => `c${index + 1}`);

describe('roundDates', () => {
  it('38 туров встают на субботы с 1 августа по 31 мая', () => {
    for (let seasonNo = 1; seasonNo <= 10; seasonNo += 1) {
      const dates = roundDates(38, seasonNo);
      expect(dates).toHaveLength(38);
      for (const day of dates) {
        expect(weekday(day), `сезон ${seasonNo}`).toBe(SATURDAY);
        expect(day).toBeGreaterThanOrEqual(seasonStartDay(seasonNo));
        expect(day).toBeLessThanOrEqual(seasonEndDay(seasonNo));
      }
      expect(calendarDate(dates[37] as number).month, `сезон ${seasonNo}`).toBe(5);
    }
  });

  it('туры идут по порядку, между соседними — от недели до двух', () => {
    const dates = roundDates(38, 1);
    for (let index = 1; index < dates.length; index += 1) {
      const gap = (dates[index] as number) - (dates[index - 1] as number);
      expect([7, 14], `тур ${index + 1}`).toContain(gap);
    }
  });

  it('первый тур — в первую субботу сезона', () => {
    // 1 августа 2026 — суббота, 1 августа 2027 — воскресенье.
    expect(roundDates(38, 1)[0]).toBe(seasonStartDay(1));
    expect(calendarDate(roundDates(38, 2)[0] as number)).toEqual({ year: 2027, month: 8, day: 7 });
  });

  it('при нехватке суббот лишние туры уходят на вторники', () => {
    const dates = roundDates(50, 1);
    expect(dates).toHaveLength(50);
    expect(new Set(dates).size).toBe(50);
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
    const tuesdays = dates.filter((day) => weekday(day) === TUESDAY);
    const saturdays = dates.filter((day) => weekday(day) === SATURDAY);
    expect(tuesdays.length + saturdays.length).toBe(50);
    expect(tuesdays.length).toBeGreaterThan(0);
  });

  it('занятые кубками дни пропускаются, зарезервированные субботы свободны', () => {
    const free = roundDates(46, 1);
    const blocked = new Set(free.filter((day) => weekday(day) === TUESDAY));
    const moved = roundDates(46, 1, { blocked });
    expect(moved.some((day) => blocked.has(day))).toBe(false);
    expect(moved).toHaveLength(46);

    const reserved = lastSaturdays(1, 2);
    const withPlayoff = roundDates(38, 1, { reserveSaturdays: 2 });
    expect(withPlayoff.some((day) => reserved.includes(day))).toBe(false);
    expect(Math.max(...withPlayoff)).toBeLessThan(reserved[0] as number);
  });

  it('слишком много туров не помещается', () => {
    expect(() => roundDates(200, 1)).toThrow(/не помещаются/);
  });
});

describe('даты в календаре', () => {
  it('все матчи тура в один день, раскладка не зависит от seed', () => {
    const one = generateSchedule(clubIds, createRng(1), 1, 'test');
    const other = generateSchedule(clubIds, createRng(2), 1, 'test');
    for (let round = 1; round <= roundCount(20); round += 1) {
      const days = new Set(fixturesOfRound(one, round).map((fixture) => fixture.date));
      expect(days.size, `тур ${round}`).toBe(1);
      expect(fixturesOfRound(other, round)[0]?.date).toBe(fixturesOfRound(one, round)[0]?.date);
    }
  });
});
