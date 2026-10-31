/**
 * Раскладка туров по датам сезона. Туры встают на субботы, равномерно по всему
 * сезону: свободные субботы расходятся паузами между турами, а не копятся в мае.
 * Если суббот не хватает, лишние туры уходят на свободные от кубков вторники. PRNG не нужен — раскладка зависит только от числа туров, номера
 * сезона и занятых дней.
 */
import { SATURDAY, seasonEndDay, seasonStartDay, TUESDAY, weekday } from '../time/date.ts';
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

/** Ограничения раскладки туров дивизиона. */
export interface RoundDateOptions {
  /** Дни, занятые другими турнирами клубов дивизиона и соседние с ними. */
  readonly blocked?: ReadonlySet<number>;
  /** Сколько последних суббот оставить свободными — под плей-офф. */
  readonly reserveSaturdays?: number;
}

/**
 * Даты туров сезона по порядку: элемент i — день тура i + 1. Туры встают на
 * субботы; если их не хватает, лишние уходят на вторники, не занятые кубками
 * и не соседние с их днями.
 */
export function roundDates(rounds: number, seasonNo: number, options: RoundDateOptions = {}): number[] {
  const all = weekdaysOfSeason(seasonNo, SATURDAY);
  const saturdays = all.slice(0, all.length - (options.reserveSaturdays ?? 0));
  if (rounds <= saturdays.length) {
    return spread(saturdays, rounds);
  }
  const blocked = options.blocked ?? new Set<number>();
  const last = saturdays[saturdays.length - 1] as number;
  // Только вторники: со средами соседние дни могли бы достаться двум турам подряд.
  const midweek = weekdaysOfSeason(seasonNo, TUESDAY).filter((day) => !blocked.has(day) && day < last);
  const extra = rounds - saturdays.length;
  if (extra > midweek.length) {
    throw new Error(`${rounds} туров не помещаются в сезон ${seasonNo}`);
  }
  return [...saturdays, ...spread(midweek, extra)].sort((a, b) => a - b);
}

/** Последние субботы сезона: под плей-офф, по порядку. */
export function lastSaturdays(seasonNo: number, count: number): number[] {
  const all = weekdaysOfSeason(seasonNo, SATURDAY);
  return all.slice(all.length - count);
}
