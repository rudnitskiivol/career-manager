/**
 * Кубки на выбывание: кубок страны для всех клубов по средам и кубок лиги для
 * двух верхних дивизионов по вторникам. Один матч на пару, ничья решается
 * серией пенальти. Лишние до степени двойки клубы играют
 * предварительный раунд, остальные проходят дальше без игры. Следующий раунд
 * тянется жребием, когда сыгран предыдущий. Кубковый день играется сам в шаге
 * дня: случайность — только PRNG сезона, поэтому кубок детерминирован.
 */
import type { Club, ClubId, League, MatchResult, PenaltyScore } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import type { MatchReport } from '../match/minutes.ts';
import { matchSideOf, simulateClubMatch } from '../match/minutes.ts';
import { simulateQuickMatch } from '../match/quick.ts';
import type { Weekday } from '../time/date.ts';
import { dayOf, seasonEndDay, seasonStartYear, TUESDAY, WEDNESDAY, weekday } from '../time/date.ts';
import type { LetterDraft } from './mail.ts';

export type { PenaltyScore } from '../model/types.ts';

export interface CupTie {
  readonly id: string;
  /** Номер раунда с 1: последний — финал. */
  readonly round: number;
  readonly date: number;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly result?: MatchResult;
  readonly penalties?: PenaltyScore;
  readonly winnerId?: ClubId;
}

/** Кубок страны и кубок лиги. */
export const CUP_KINDS = ['cup', 'league-cup'] as const;

export type CupKind = (typeof CUP_KINDS)[number];

export interface CupState {
  readonly kind: CupKind;
  /** Страна кубка: в нём играют только её клубы. */
  readonly countryId: string;
  /** Число участников жребия: по нему считаются раунды и их даты. */
  readonly entrants: number;
  readonly ties: readonly CupTie[];
  /** Прошли в следующий раунд без игры: ждут жребия вместе с победителями. */
  readonly byes: readonly ClubId[];
  /** Победитель финала; отсутствует, пока кубок не разыгран. */
  readonly winnerId?: ClubId;
}

export const EMPTY_CUP: CupState = { kind: 'cup', countryId: '', entrants: 0, ties: [], byes: [] };

interface Anchor {
  readonly month: number;
  readonly day: number;
  readonly nextYear: boolean;
}

/**
 * Месяц и число, после которых берётся ближайший игровой день раунда; последний
 * якорь — финал. Кубок страны доигрывается в мае, кубок лиги — в феврале.
 */
const CUP_FORMATS: Readonly<Record<CupKind, { readonly weekday: Weekday; readonly anchors: readonly Anchor[]; readonly prefix: string }>> = {
  cup: {
    weekday: WEDNESDAY,
    prefix: 'cup',
    // Ранние якоря нужны только большим кубкам: кубок на 20 клубов берёт последние пять.
    anchors: [
      { month: 8, day: 26, nextYear: false },
      { month: 9, day: 8, nextYear: false },
      { month: 9, day: 15, nextYear: false },
      { month: 10, day: 20, nextYear: false },
      { month: 12, day: 1, nextYear: false },
      { month: 3, day: 2, nextYear: true },
      { month: 5, day: 18, nextYear: true },
    ],
  },
  'league-cup': {
    weekday: TUESDAY,
    prefix: 'lcup',
    anchors: [
      { month: 8, day: 18, nextYear: false },
      { month: 9, day: 1, nextYear: false },
      { month: 9, day: 22, nextYear: false },
      { month: 10, day: 27, nextYear: false },
      { month: 12, day: 8, nextYear: false },
      { month: 1, day: 19, nextYear: true },
      { month: 2, day: 23, nextYear: true },
    ],
  },
};

/** Дней нет: мир без еврокубков ставит кубки ровно на якоря. */
export const NO_DAYS: ReadonlySet<number> = new Set();

/**
 * Игровые дни якорей. Дни из `avoid` (недели еврокубков) обходятся сдвигом на
 * неделю вперёд, и раунд не встаёт раньше чем через неделю после предыдущего.
 * Если вперёд сезон кончился (финал в конце мая), раунд уходит на ближайшую
 * свободную неделю назад.
 */
function anchorDays(kind: CupKind, seasonNo: number, avoid: ReadonlySet<number>): number[] {
  const format = CUP_FORMATS[kind];
  const year = seasonStartYear(seasonNo);
  const last = seasonEndDay(seasonNo);
  let previous = Number.NEGATIVE_INFINITY;
  return format.anchors.map((anchor) => {
    let base = dayOf({ year: anchor.nextYear ? year + 1 : year, month: anchor.month, day: anchor.day });
    while (weekday(base) !== format.weekday) base += 1;
    let day = base;
    while (avoid.has(day) || day < previous + 7) day += 7;
    if (day > last) {
      day = base - 7;
      while (avoid.has(day)) day -= 7;
      if (day < previous + 7) {
        throw new Error(`Кубку ${kind} не хватает свободных недель в сезоне ${seasonNo}`);
      }
    }
    previous = day;
    return day;
  });
}

/**
 * Даты раундов кубка: последние раунды берут последние якоря, финал — всегда
 * последний. Вторник кубка лиги накануне среды кубка страны сдвигается на
 * неделю, пока не окажется вдали от неё: участник обоих кубков не играет два
 * дня подряд.
 */
export function cupRoundDates(
  rounds: number,
  seasonNo: number,
  kind: CupKind = 'cup',
  avoid: ReadonlySet<number> = NO_DAYS,
): number[] {
  const all = anchorDays(kind, seasonNo, avoid);
  if (rounds > all.length) {
    throw new Error(`Кубку на ${rounds} раундов не хватает дат: их ${all.length}`);
  }
  const days = all.slice(all.length - rounds);
  if (kind === 'cup') {
    return days;
  }
  const cupDays = new Set(anchorDays('cup', seasonNo, avoid));
  return days.map((day) => {
    let moved = day;
    // Соседние недели тоже бывают кубковыми: сдвигаем, пока рядом не станет свободно.
    while (cupDays.has(moved + 1) || cupDays.has(moved - 1) || avoid.has(moved)) moved += 7;
    return moved;
  });
}

/** Сколько раундов у кубка на `clubs` участников, включая предварительный. */
export function cupRounds(clubs: number): number {
  let size = 1;
  let rounds = 0;
  while (size * 2 <= clubs) {
    size *= 2;
    rounds += 1;
  }
  return rounds + (size < clubs ? 1 : 0);
}

function pair(kind: CupKind, round: number, date: number, clubs: readonly ClubId[]): CupTie[] {
  const ties: CupTie[] = [];
  for (let i = 0; i + 1 < clubs.length; i += 2) {
    const homeId = clubs[i] as ClubId;
    const awayId = clubs[i + 1] as ClubId;
    ties.push({ id: `${CUP_FORMATS[kind].prefix}-${round}-${homeId}-${awayId}`, round, date, homeId, awayId });
  }
  return ties;
}

/** Жребий первого раунда: лишние до степени двойки играют предварительный. */
export function drawCup(
  clubIds: readonly ClubId[],
  rng: Rng,
  seasonNo: number,
  kind: CupKind,
  countryId: string,
  avoid: ReadonlySet<number> = NO_DAYS,
): CupState {
  const rounds = cupRounds(clubIds.length);
  const empty: CupState = { kind, countryId, entrants: clubIds.length, ties: [], byes: [] };
  if (rounds === 0) {
    return empty;
  }
  const dates = cupRoundDates(rounds, seasonNo, kind, avoid);
  const order = shuffle(rng, clubIds);
  const size = 2 ** Math.floor(Math.log2(clubIds.length));
  const extra = clubIds.length - size;
  if (extra === 0) {
    return { ...empty, ties: pair(kind, 1, dates[0] as number, order) };
  }
  const playing = order.slice(0, extra * 2);
  return { ...empty, ties: pair(kind, 1, dates[0] as number, playing), byes: order.slice(extra * 2) };
}

/** Удар забит с шансом 75%, сильный вратарь соперника его снижает. */
export function shootout(keeperHome: number, keeperAway: number, rng: Rng): PenaltyScore {
  const chance = (keeper: number) => Math.min(Math.max(75 - Math.trunc((keeper - 50) / 3), 55), 90);
  let home = 0;
  let away = 0;
  for (let kick = 0; kick < 5 || home === away; kick += 1) {
    if (rng.nextInt(1, 100) <= chance(keeperAway)) home += 1;
    if (rng.nextInt(1, 100) <= chance(keeperHome)) away += 1;
    // Серия досрочно решена: отстающий уже не догонит за оставшиеся удары.
    if (kick < 4 && Math.abs(home - away) > 4 - kick) break;
  }
  return { home, away };
}

export function keeperOf(club: Club): number {
  return Math.max(0, ...club.squad.filter((player) => player.position === 'GK').map((player) => player.attributes.goalkeeping));
}

export interface CupDay {
  readonly cup: CupState;
  /** Отчёты сыгранных матчей: по ним считается усталость. */
  readonly reports: readonly MatchReport[];
  /** Сыгранные сегодня пары с итогом. */
  readonly played: readonly CupTie[];
}

/**
 * Матчи кубка в указанный день и, если раунд закончен, жребий следующего.
 * День без кубка возвращает кубок как есть.
 */
export function playCupDay(
  cup: CupState,
  league: League,
  day: number,
  rng: Rng,
  seasonNo: number,
  managedClubId: ClubId,
  avoid: ReadonlySet<number> = NO_DAYS,
): CupDay {
  const today = cup.ties.filter((tie) => tie.date === day && tie.winnerId === undefined);
  if (today.length === 0) {
    return { cup, reports: [], played: [] };
  }
  const clubs = new Map(league.clubs.map((club) => [club.id, club]));
  const reports: MatchReport[] = [];
  const played = new Map<string, CupTie>();
  for (const tie of today) {
    const home = clubs.get(tie.homeId);
    const away = clubs.get(tie.awayId);
    if (home === undefined || away === undefined) {
      continue;
    }
    // Чужие пары — быстрым путём: от них нужны только счёт и усталость.
    const own = tie.homeId === managedClubId || tie.awayId === managedClubId;
    const report = own
      ? simulateClubMatch(home, away, rng)
      : simulateQuickMatch(matchSideOf(home), matchSideOf(away), rng);
    reports.push(report);
    const { homeGoals, awayGoals } = report.result;
    const penalties = homeGoals === awayGoals ? shootout(keeperOf(home), keeperOf(away), rng) : undefined;
    const homeWins = homeGoals > awayGoals || (penalties !== undefined && penalties.home > penalties.away);
    played.set(tie.id, {
      ...tie,
      result: report.result,
      ...(penalties === undefined ? {} : { penalties }),
      winnerId: homeWins ? tie.homeId : tie.awayId,
    });
  }
  const ties = cup.ties.map((tie) => played.get(tie.id) ?? tie);
  const round = today[0]?.round ?? 1;
  const roundTies = ties.filter((tie) => tie.round === round);
  const next: CupState = { ...cup, ties };
  if (roundTies.some((tie) => tie.winnerId === undefined)) {
    return { cup: next, reports, played: [...played.values()] };
  }
  const winners = roundTies.map((tie) => tie.winnerId as ClubId);
  if (winners.length === 1 && cup.byes.length === 0) {
    return { cup: { ...next, winnerId: winners[0] as ClubId }, reports, played: [...played.values()] };
  }
  const dates = cupRoundDates(cupRounds(cup.entrants), seasonNo, cup.kind, avoid);
  const drawn = shuffle(rng, [...winners, ...cup.byes]);
  return {
    cup: { ...next, ties: [...ties, ...pair(cup.kind, round + 1, dates[round] as number, drawn)], byes: [] },
    reports,
    played: [...played.values()],
  };
}

/** Ближайшая несыгранная пара клуба; выбыл или кубок разыгран — undefined. */
export function nextCupTie(cup: CupState, clubId: ClubId): CupTie | undefined {
  return cup.ties.find(
    (tie) => tie.winnerId === undefined && (tie.homeId === clubId || tie.awayId === clubId),
  );
}

export type CupStanding =
  | { readonly state: 'absent' | 'waiting' | 'out' | 'winner' }
  | { readonly state: 'playing'; readonly round: number };

/**
 * Где клуб в кубке: ждёт назначенной пары, свободен от раунда и ждёт жребия,
 * выбыл, взял трофей или не участвует. Нет пары — ещё не вылет: первый раунд
 * многие пропускают.
 */
export function cupStanding(cup: CupState, clubId: ClubId): CupStanding {
  if (cup.winnerId === clubId) {
    return { state: 'winner' };
  }
  const tie = nextCupTie(cup, clubId);
  if (tie !== undefined) {
    return { state: 'playing', round: tie.round };
  }
  const own = cup.ties.filter((one) => one.homeId === clubId || one.awayId === clubId);
  if (own.some((one) => one.winnerId !== clubId)) {
    return { state: 'out' };
  }
  return { state: own.length > 0 || cup.byes.includes(clubId) ? 'waiting' : 'absent' };
}

/**
 * Письма о кубке клубу тренера: итог его пары сегодня и соперник следующего
 * раунда, если жребий уже брошен.
 */
export function cupLetters(before: CupState, after: CupDay, clubId: ClubId, day: number): LetterDraft[] {
  const drafts: LetterDraft[] = [];
  for (const tie of after.played) {
    if (tie.homeId !== clubId && tie.awayId !== clubId) continue;
    drafts.push({
      day,
      kind: 'cup-result',
      fixtureId: tie.id,
      clubId: tie.homeId === clubId ? tie.awayId : tie.homeId,
      value: tie.winnerId === clubId ? 1 : 0,
    });
  }
  const known = new Set(before.ties.map((tie) => tie.id));
  for (const tie of after.cup.ties) {
    if (known.has(tie.id) || (tie.homeId !== clubId && tie.awayId !== clubId)) continue;
    drafts.push({
      day,
      kind: 'cup-draw',
      fixtureId: tie.id,
      clubId: tie.homeId === clubId ? tie.awayId : tie.homeId,
      value: tie.round,
    });
  }
  return drafts;
}
