/**
 * Даты еврокубков: главный играет по средам, второй — по четвергам. Восемь
 * туров этапа лиги — с сентября по январь, стыки — в феврале, 1/8 — в марте,
 * 1/4 — в апреле, 1/2 — на рубеже апреля и мая, финалы — в последнюю неделю
 * мая. Кубки стран обходят эти недели (`euroBlockedDays`), поэтому клуб не
 * играет два дня подряд.
 */
import type { World } from '../model/types.ts';
import { NO_DAYS } from '../season/cup.ts';
import type { Weekday } from '../time/date.ts';
import { dayOf, seasonStartYear, THURSDAY, WEDNESDAY, weekday } from '../time/date.ts';
import type { EuroDates, KnockoutStage } from './knockout.ts';

export const EURO_KINDS = ['main', 'second'] as const;

export type EuroKind = (typeof EURO_KINDS)[number];

const WEEKDAY: Readonly<Record<EuroKind, Weekday>> = { main: WEDNESDAY, second: THURSDAY };

/** Месяц и число, после которых берётся ближайший игровой день; январь–май — следующего года. */
type Anchor = readonly [month: number, day: number];

const LEAGUE_ANCHORS: readonly Anchor[] = [
  [9, 16],
  [9, 30],
  [10, 21],
  [11, 4],
  [11, 25],
  [12, 9],
  [1, 20],
  [1, 27],
];

const KNOCKOUT_ANCHORS: Readonly<Record<KnockoutStage, readonly Anchor[]>> = {
  playoff: [
    [2, 10],
    [2, 17],
  ],
  last16: [
    [3, 3],
    [3, 10],
  ],
  quarter: [
    [4, 7],
    [4, 14],
  ],
  semi: [
    [4, 28],
    [5, 5],
  ],
  final: [[5, 24]],
};

function anchorDay(seasonNo: number, [month, day]: Anchor, kind: EuroKind): number {
  const year = seasonStartYear(seasonNo) + (month < 8 ? 1 : 0);
  let date = dayOf({ year, month, day });
  while (weekday(date) !== WEEKDAY[kind]) date += 1;
  return date;
}

/** Дни туров и стадий еврокубка в сезоне. */
export function euroDates(seasonNo: number, kind: EuroKind): EuroDates {
  const days = (anchors: readonly Anchor[]) => anchors.map((anchor) => anchorDay(seasonNo, anchor, kind));
  return {
    league: days(LEAGUE_ANCHORS),
    knockout: {
      playoff: days(KNOCKOUT_ANCHORS.playoff),
      last16: days(KNOCKOUT_ANCHORS.last16),
      quarter: days(KNOCKOUT_ANCHORS.quarter),
      semi: days(KNOCKOUT_ANCHORS.semi),
      final: days(KNOCKOUT_ANCHORS.final),
    },
  };
}

/** Дни еврокубков и соседние с ними: кубки стран и вторничные туры их обходят. */
export function euroBlockedDays(seasonNo: number): Set<number> {
  const days = EURO_KINDS.flatMap((kind) => {
    const dates = euroDates(seasonNo, kind);
    return [...dates.league, ...Object.values(dates.knockout).flat()];
  });
  return new Set(days.flatMap((day) => [day - 1, day, day + 1]));
}

/** Еврокубки есть в мире хотя бы из двух стран. */
export function hasEurope(world: World): boolean {
  return world.countries.length >= 2;
}

/** Дни, которые обходят кубки стран: недели еврокубков, если они есть в мире. */
export function domesticAvoid(world: World, seasonNo: number): ReadonlySet<number> {
  return hasEurope(world) ? euroBlockedDays(seasonNo) : NO_DAYS;
}
