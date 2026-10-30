/**
 * Раскладка туров по датам сезона. Туры встают на субботы, равномерно по всему
 * сезону: свободные субботы расходятся паузами между турами, а не копятся в мае.
 * Если суббот не хватает, лишние туры уходят на среды. PRNG не нужен —
 * раскладка зависит только от числа туров и номера сезона.
 */
import { SATURDAY, seasonEndDay, seasonStartDay, WEDNESDAY, weekday } from '../time/date.ts';
import type { Weekday } from '../time/date.ts';

function weekdaysOfSeason(seasonNo: number, target: Weekday): number[] {
  const days: number[] = [];
  const last = seasonEndDay(seasonNo);
  for (let day = seasonStartDay(seasonNo); day <= last; day += 1) {
    if (weekday(day) === target) days.push(day);
  }
  return days;
}

/** `count` дней из `days` с первым и последним, промежутки различаются не больше чем на шаг. */
function spread(days: readonly number[], count: number): number[] {
  if (count === 0) return [];
  if (count === 1) return [days[0] as number];
  const picked: number[] = [];
  for (let index = 0; index < count; index += 1) {
    picked.push(days[Math.floor((index * (days.length - 1)) / (count - 1))] as number);
  }
  return picked;
}

/** Даты туров сезона по порядку: элемент i — день тура i + 1. */
export function roundDates(rounds: number, seasonNo: number): number[] {
  const saturdays = weekdaysOfSeason(seasonNo, SATURDAY);
  if (rounds <= saturdays.length) {
    return spread(saturdays, rounds);
  }
  const wednesdays = weekdaysOfSeason(seasonNo, WEDNESDAY);
  const extra = rounds - saturdays.length;
  if (extra > wednesdays.length) {
    throw new Error(`${rounds} туров не помещаются в сезон ${seasonNo}`);
  }
  return [...saturdays, ...spread(wednesdays, extra)].sort((a, b) => a - b);
}
