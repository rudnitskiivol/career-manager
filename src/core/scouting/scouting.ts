/**
 * Скаутская сеть (docs/plan.md, итерация 27): что тренер знает о чужих
 * игроках. Знание 0–100% задаёт ширину диапазонов силы и потенциала;
 * положение истины в диапазоне — постоянная доля от хеша id игрока, поэтому
 * оценка детерминирована и не хранится. Хранится только знание, накопленное
 * скаутами сверх базового.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import { generateName, marketValue } from '../model/generate.ts';
import { clampInt } from '../model/rating.ts';
import { LATE_PEAK_AGE } from '../model/traits.ts';
import type { Club, ClubId, Player, PlayerId, World } from '../model/types.ts';
import { createRng, seedFromString } from '../random/rng.ts';

export const MAX_MARKET_SCOUTS = 3;

export const MARKET_SCOUT_FEE_PER_LEVEL = 60_000;

/** Знание игроков своего дивизиона и своей страны без скаутов, проценты. */
export const DIVISION_KNOWLEDGE = 50;
export const COUNTRY_KNOWLEDGE = 30;

/** Ширина диапазона при нулевом знании. */
export const OVERALL_RANGE = 16;
export const POTENTIAL_RANGE = 24;

/** Прирост знания за день: база плюс прибавка за уровень скаута. */
export const GAIN_BASE = 5;
export const GAIN_PER_LEVEL = 3;

export const FULL_KNOWLEDGE = 100;

export interface MarketScout {
  readonly id: string;
  readonly name: string;
  readonly nationality: string;
  /** 1..5: скорость разведки. */
  readonly level: number;
  /** Игрок, которого скаут сейчас изучает. */
  readonly playerId?: PlayerId;
}

export interface Knowledge {
  readonly playerId: PlayerId;
  readonly pct: number;
}

export interface ScoutingState {
  readonly scouts: readonly MarketScout[];
  /** Знание, накопленное скаутами, по id игрока. */
  readonly knowledge: readonly Knowledge[];
  readonly nextNo: number;
}

export const EMPTY_SCOUTING: ScoutingState = { scouts: [], knowledge: [], nextNo: 1 };

export const SCOUTING_ERRORS = ['scouts-full', 'budget', 'unknown', 'own-player'] as const;

export type ScoutingError = (typeof SCOUTING_ERRORS)[number];

export type ScoutingResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ScoutingError };

const ok = <T>(value: T): ScoutingResult<T> => ({ ok: true, value });
const fail = <T>(error: ScoutingError): ScoutingResult<T> => ({ ok: false, error });

export interface Range {
  readonly low: number;
  readonly high: number;
}

export interface Estimate {
  /** Знание 0–100. */
  readonly pct: number;
  readonly overall: Range;
  readonly potential: Range;
  readonly value: Range;
}

export function dailyGain(level: number): number {
  return GAIN_BASE + GAIN_PER_LEVEL * clampInt(level, 1, 5);
}

/** Дней до полного отчёта скаута этого уровня при текущем знании. */
export function reportDaysLeft(level: number, pct: number): number {
  const gain = dailyGain(level);
  return Math.trunc((Math.max(FULL_KNOWLEDGE - pct, 0) + gain - 1) / gain);
}

export function marketScoutFee(level: number): number {
  return clampInt(level, 1, 5) * MARKET_SCOUT_FEE_PER_LEVEL;
}

function placeOf(world: World, clubId: ClubId): { country: string; division: string } | undefined {
  for (const country of world.countries) {
    for (const division of country.divisions) {
      if (division.clubIds.includes(clubId)) {
        return { country: country.id, division: division.id };
      }
    }
  }
  return undefined;
}

/** Знание без скаутов: своё — полностью, соседи по дивизиону и стране — частично. */
export function baseKnowledge(world: World, managedClubId: ClubId, clubId: ClubId): number {
  if (clubId === managedClubId) {
    return FULL_KNOWLEDGE;
  }
  const own = placeOf(world, managedClubId);
  const other = placeOf(world, clubId);
  if (own === undefined || other === undefined) {
    return 0;
  }
  if (own.division === other.division) {
    return DIVISION_KNOWLEDGE;
  }
  return own.country === other.country ? COUNTRY_KNOWLEDGE : 0;
}

export function scoutedKnowledge(scouting: ScoutingState, playerId: PlayerId): number {
  return scouting.knowledge.find((one) => one.playerId === playerId)?.pct ?? 0;
}

export function knowledgeOf(
  world: World,
  managedClubId: ClubId,
  scouting: ScoutingState,
  playerId: PlayerId,
  clubId: ClubId,
): number {
  return Math.max(baseKnowledge(world, managedClubId, clubId), scoutedKnowledge(scouting, playerId));
}

/** С этого рейтинга игроки встречаются всё реже: вверх от него диапазон тянется вниз. */
export const COMMON_RATING = 58;
/** Чем меньше, тем сильнее диапазон редкого игрока вытянут вниз; подобрано тестом выдачи. */
export const RARITY_SCALE = 120;

/**
 * Доля 0..999 от id игрока: где внутри диапазона лежит истина. Для обычного
 * игрока — где угодно поровну. Сильных мало, и при равном размещении верх любой
 * выдачи занимали бы середняки, которым повезло с диапазоном: из первых трёхсот
 * истина лежала у самого дна. Поэтому у редкого игрока истина чаще ближе к
 * верху: берётся наибольшая из нескольких долей, тем больше, чем он сильнее и
 * чем шире полный диапазон. Тогда «72–88» — в среднем и правда 80. Доля не
 * зависит от знания: с отчётом диапазон только сужается внутрь прежнего.
 */
function placement(truth: number, fullWidth: number, playerId: PlayerId, salt: string): number {
  const draws = 1 + Math.trunc((Math.max(truth - COMMON_RATING, 0) * fullWidth) / RARITY_SCALE);
  let best = 0;
  for (let draw = 0; draw < draws; draw += 1) {
    best = Math.max(best, seedFromString(`${salt}${draw === 0 ? '' : draw}:${playerId}`) % 1000);
  }
  return best;
}

/** Диапазон вокруг истины: ширина сужается со знанием, при 100% — точное значение. */
export function ratingRange(truth: number, fullWidth: number, pct: number, playerId: PlayerId, salt: string): Range {
  const width = Math.trunc((fullWidth * (FULL_KNOWLEDGE - clampInt(pct, 0, FULL_KNOWLEDGE))) / FULL_KNOWLEDGE);
  const below = Math.trunc((width * placement(truth, fullWidth, playerId, salt)) / 1000);
  const low = clampInt(truth - below, 1, truth);
  return { low, high: clampInt(low + width, truth, 99) };
}

/** Середина диапазона: по ней ищут и сортируют. */
export function midpoint(range: Range): number {
  return Math.trunc((range.low + range.high) / 2);
}

/** Оценка игрока при данном знании. */
export function estimateOf(player: Player, pct: number): Estimate {
  const overall = ratingRange(player.overall, OVERALL_RANGE, pct, player.id, 'ovr');
  // После самого позднего пика расти некуда, и это знает любой: потенциал — та же сила.
  const grown = player.age > LATE_PEAK_AGE;
  const potentialRaw = grown ? overall : ratingRange(player.potential, POTENTIAL_RANGE, pct, player.id, 'pot');
  // Потенциал не может казаться ниже силы: нижний край подтягивается.
  const potential = {
    low: Math.min(Math.max(potentialRaw.low, overall.low), player.potential),
    high: Math.max(potentialRaw.high, overall.high, player.potential),
  };
  const value =
    pct >= FULL_KNOWLEDGE
      ? { low: player.value, high: player.value }
      : {
          low: Math.min(marketValue(overall.low, potential.low, player.age), player.value),
          high: Math.max(marketValue(overall.high, potential.high, player.age), player.value),
        };
  return { pct, overall, potential: pct >= FULL_KNOWLEDGE ? { low: player.potential, high: player.potential } : potential, value };
}

/** Нанять скаута рынка: плата из трансферного бюджета клуба. */
export function hireMarketScout(
  club: Club,
  scouting: ScoutingState,
  clubs: readonly Club[],
  dataset: LeagueDataset,
  nationality: string,
  level: number,
  rngState: number,
): ScoutingResult<{ readonly club: Club; readonly scouting: ScoutingState }> {
  if (scouting.scouts.length >= MAX_MARKET_SCOUTS) {
    return fail('scouts-full');
  }
  const fee = marketScoutFee(level);
  if (club.budget.transfer < fee) {
    return fail('budget');
  }
  const used = new Set(clubs.flatMap((one) => one.squad.map((player) => player.name)));
  for (const scout of scouting.scouts) {
    used.add(scout.name);
  }
  // Поток от состояния сезона и номера записи: найм не сдвигает симуляцию.
  const rng = createRng(((rngState ^ 0x53434f55) + Math.imul(scouting.nextNo, 0x9e3779b1)) >>> 0);
  const scout: MarketScout = {
    id: `market-scout-${String(scouting.nextNo).padStart(4, '0')}`,
    name: generateName(rng, dataset, nationality, used),
    nationality,
    level: clampInt(level, 1, 5),
  };
  return ok({
    club: { ...club, budget: { ...club.budget, transfer: club.budget.transfer - fee } },
    scouting: { ...scouting, scouts: [...scouting.scouts, scout], nextNo: scouting.nextNo + 1 },
  });
}

export function fireMarketScout(scouting: ScoutingState, scoutId: string): ScoutingResult<ScoutingState> {
  if (!scouting.scouts.some((scout) => scout.id === scoutId)) {
    return fail('unknown');
  }
  return ok({ ...scouting, scouts: scouting.scouts.filter((scout) => scout.id !== scoutId) });
}

/** Назначить скаута на игрока; undefined снимает назначение. */
export function assignScout(
  scouting: ScoutingState,
  scoutId: string,
  playerId: PlayerId | undefined,
): ScoutingResult<ScoutingState> {
  if (!scouting.scouts.some((scout) => scout.id === scoutId)) {
    return fail('unknown');
  }
  return ok({
    ...scouting,
    scouts: scouting.scouts.map((scout) => {
      if (scout.id !== scoutId) {
        return scout;
      }
      const free: MarketScout = { ...scout };
      delete (free as { playerId?: PlayerId }).playerId;
      return playerId === undefined ? free : { ...scout, playerId };
    }),
  });
}

export interface ScoutingDay {
  readonly scouting: ScoutingState;
  /** Игроки, по которым сегодня пришёл полный отчёт. */
  readonly reports: readonly PlayerId[];
}

/**
 * Шаг дня сети: каждый назначенный скаут прибавляет знание. Игрок, ушедший
 * из мира или в клуб тренера, снимается с разведки без отчёта.
 */
/** Знание о свободном агенте без скаута, проценты: как об игроке своей страны. */
export const FREE_AGENT_BASE_KNOWLEDGE = 30;

export function scoutDay(
  scouting: ScoutingState,
  world: World,
  managedClubId: ClubId,
  freeAgents: ReadonlySet<PlayerId> = new Set(),
): ScoutingDay {
  if (!scouting.scouts.some((scout) => scout.playerId !== undefined)) {
    return { scouting, reports: [] };
  }
  const owners = new Map<PlayerId, ClubId>();
  for (const club of world.clubs) {
    for (const player of club.squad) {
      owners.set(player.id, club.id);
    }
  }
  const knowledge = new Map(scouting.knowledge.map((one) => [one.playerId, one.pct]));
  const reports: PlayerId[] = [];
  const scouts = scouting.scouts.map((scout) => {
    const playerId = scout.playerId;
    if (playerId === undefined) {
      return scout;
    }
    const clubId = owners.get(playerId);
    const free: MarketScout = { ...scout };
    delete (free as { playerId?: PlayerId }).playerId;
    const agent = clubId === undefined && freeAgents.has(playerId);
    if ((clubId === undefined && !agent) || clubId === managedClubId) {
      return free;
    }
    const base = clubId === undefined ? FREE_AGENT_BASE_KNOWLEDGE : baseKnowledge(world, managedClubId, clubId);
    const start = Math.max(base, knowledge.get(playerId) ?? 0);
    const pct = Math.min(start + dailyGain(scout.level), FULL_KNOWLEDGE);
    knowledge.set(playerId, pct);
    if (pct >= FULL_KNOWLEDGE) {
      reports.push(playerId);
      return free;
    }
    return scout;
  });
  const sorted = [...knowledge.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([playerId, pct]) => ({ playerId, pct }));
  return { scouting: { ...scouting, scouts, knowledge: sorted }, reports };
}

/** Межсезонье: игроки изменились, накопленное знание устаревает вдвое. */
export function scoutingOffseason(scouting: ScoutingState): ScoutingState {
  return {
    ...scouting,
    knowledge: scouting.knowledge
      .map((one) => ({ playerId: one.playerId, pct: Math.trunc(one.pct / 2) }))
      .filter((one) => one.pct > 0),
  };
}
