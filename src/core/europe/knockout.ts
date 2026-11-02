/**
 * Еврокубок целиком: этап лиги (или сразу выбывание, если клубов меньше 16),
 * стыки, сетка и финал. Здесь только правила турнира — кто с кем и когда
 * играет и кто прошёл дальше; сами матчи играет сезон.
 *
 * Сетка — B клубов, где B — наибольшая степень двойки не больше половины
 * участников этапа лиги (16 при 32–36 клубах, 8 при 16–28). Места 1…B/2
 * выходят в сетку сразу, следующие B мест играют стыки, остальные выбывают:
 * при 36 клубах это нынешний формат УЕФА (1–8, 9–24, 25–36). Без этапа лиги
 * сетка — наибольшая степень двойки не больше числа клубов, а слабейшие клубы
 * сверх неё играют квалификацию теми же стыками.
 *
 * Стыки и раунды сетки — два матча, ответный — на поле посеянного выше,
 * при равенстве по сумме — пенальти после ответного. Финал — один матч на
 * нейтральном поле. Пары сетки фиксированы посевом: сильнейшие посеянные
 * встречаются как можно позже.
 */
import type { ClubId, CompetitionId, Fixture } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import type { TableEntrant } from '../league/table.ts';
import type { EuroEntrant } from './leaguePhase.ts';
import { drawLeaguePhase, LEAGUE_PHASE_MATCHDAYS, LEAGUE_PHASE_MIN, leaguePhaseTable } from './leaguePhase.ts';

export const KNOCKOUT_STAGES = ['playoff', 'last16', 'quarter', 'semi', 'final'] as const;

export type KnockoutStage = (typeof KNOCKOUT_STAGES)[number];

/** Стадия по числу клубов в раунде сетки. */
const STAGE_OF_SIZE: Readonly<Record<number, KnockoutStage>> = { 16: 'last16', 8: 'quarter', 4: 'semi', 2: 'final' };

export interface EuroFormat {
  readonly leaguePhase: boolean;
  /** Сколько лучших посеянных выходят в сетку сразу. */
  readonly direct: number;
  /** Сколько следующих посеянных играют стыки; остальные выбывают. */
  readonly playoff: number;
  /** Клубов в первом раунде сетки. */
  readonly bracket: number;
}

function powerAtMost(limit: number): number {
  let size = 1;
  while (size * 2 <= limit) size *= 2;
  return size;
}

/** Формат турнира на `size` участников; меньше двух — турнира нет. */
export function euroFormat(size: number): EuroFormat {
  if (size < 2) {
    throw new Error(`Еврокубок: нужно хотя бы 2 клуба, а их ${size}`);
  }
  if (size >= LEAGUE_PHASE_MIN) {
    const bracket = Math.min(16, powerAtMost(size / 2));
    return { leaguePhase: true, direct: bracket / 2, playoff: bracket, bracket };
  }
  const bracket = powerAtMost(size);
  const extra = size - bracket;
  return { leaguePhase: false, direct: size - extra * 2, playoff: extra * 2, bracket };
}

/** Даты турнира: восемь туров этапа лиги и дни матчей каждой стадии. */
export interface EuroDates {
  readonly league: readonly number[];
  /** Два дня у стадий в два матча, один — у финала. */
  readonly knockout: Readonly<Record<KnockoutStage, readonly number[]>>;
}

export interface EuroCup {
  readonly id: CompetitionId;
  /** Участники по силе: по этому порядку корзины этапа лиги или посев без него. */
  readonly entrants: readonly EuroEntrant[];
  readonly dates: EuroDates;
  /** Матчи всех стадий в порядке появления. */
  readonly fixtures: readonly Fixture[];
  /** Посев сетки: итоговая таблица этапа лиги или участники без него; до того — нет. */
  readonly seeds?: readonly ClubId[];
  readonly winnerId?: ClubId;
}

export function stageCompetitionId(cupId: CompetitionId, stage: KnockoutStage): CompetitionId {
  return `${cupId}/${stage}`;
}

/** Стадия матча; у матча этапа лиги — undefined. */
export function stageOf(cup: EuroCup, fixture: Fixture): KnockoutStage | undefined {
  return KNOCKOUT_STAGES.find((stage) => fixture.competitionId === stageCompetitionId(cup.id, stage));
}

function leg(competitionId: CompetitionId, round: number, date: number, homeId: ClubId, awayId: ClubId, neutral = false): Fixture {
  return {
    id: `${competitionId}-${round}-${homeId}-${awayId}`,
    competitionId,
    round,
    date,
    homeId,
    awayId,
    ...(neutral ? { neutral: true as const } : {}),
  };
}

/**
 * Пары стадии: в каждой паре сначала посеянный выше. Первый матч — у
 * посеянного ниже, ответный — у посеянного выше; финал — один матч.
 */
function stageFixtures(cup: EuroCup, stage: KnockoutStage, pairs: readonly (readonly [ClubId, ClubId])[]): Fixture[] {
  const id = stageCompetitionId(cup.id, stage);
  const [first, second] = cup.dates.knockout[stage] as [number, number | undefined];
  if (stage === 'final') {
    return pairs.map(([better, worse]) => leg(id, 1, first, better, worse, true));
  }
  return pairs.flatMap(([better, worse]) => [leg(id, 1, first, worse, better), leg(id, 2, second as number, better, worse)]);
}

/**
 * Новый турнир: жеребьёвка этапа лиги или, без него, первая стадия по посеву
 * участников. PRNG расходуется только на жеребьёвку этапа лиги.
 */
export function createEuroCup(
  id: CompetitionId,
  entrants: readonly EuroEntrant[],
  rng: Rng,
  dates: EuroDates,
): EuroCup {
  const format = euroFormat(entrants.length);
  if (format.leaguePhase) {
    if (dates.league.length !== LEAGUE_PHASE_MATCHDAYS) {
      throw new Error(`Еврокубку нужно ${LEAGUE_PHASE_MATCHDAYS} дат туров этапа лиги`);
    }
    return { id, entrants, dates, fixtures: drawLeaguePhase(entrants, rng, id, dates.league) };
  }
  const seeds = entrants.map((entrant) => entrant.clubId);
  return advanceEuroCup({ id, entrants, dates, fixtures: [], seeds });
}

/** Матчи пары: оба матча стадии с одними и теми же клубами. */
export function tieLegs(cup: EuroCup, fixture: Fixture): Fixture[] {
  return cup.fixtures.filter(
    (one) =>
      one.competitionId === fixture.competitionId &&
      ((one.homeId === fixture.homeId && one.awayId === fixture.awayId) ||
        (one.homeId === fixture.awayId && one.awayId === fixture.homeId)),
  );
}

/**
 * Матч решает пару: финал или ответный матч стадии. Если после него сумма
 * равна, сезон бьёт серию пенальти и записывает её в этот матч.
 */
export function isDecidingLeg(cup: EuroCup, fixture: Fixture): boolean {
  const stage = stageOf(cup, fixture);
  return stage !== undefined && (stage === 'final' || fixture.round === 2);
}

/** Голы клубов пары по сумме двух матчей (или одного в финале). */
export function aggregate(legs: readonly Fixture[], clubId: ClubId): number {
  let goals = 0;
  for (const one of legs) {
    if (one.result !== undefined) {
      goals += one.homeId === clubId ? one.result.homeGoals : one.awayId === clubId ? one.result.awayGoals : 0;
    }
  }
  return goals;
}

/** Победитель пары; пара не доиграна или ничья без пенальти — undefined. */
export function tieWinner(legs: readonly Fixture[]): ClubId | undefined {
  const last = legs[legs.length - 1];
  if (last === undefined || legs.some((one) => one.result === undefined)) {
    return undefined;
  }
  const home = aggregate(legs, last.homeId);
  const away = aggregate(legs, last.awayId);
  if (home !== away) {
    return home > away ? last.homeId : last.awayId;
  }
  if (last.penalties === undefined || last.penalties.home === last.penalties.away) {
    return undefined;
  }
  return last.penalties.home > last.penalties.away ? last.homeId : last.awayId;
}

/** Пары стадии в порядке сетки: каждая — матчи одной пары клубов. */
export function stageTies(cup: EuroCup, stage: KnockoutStage): Fixture[][] {
  const id = stageCompetitionId(cup.id, stage);
  return cup.fixtures
    .filter((fixture) => fixture.competitionId === id && fixture.round === 1)
    .map((first) => tieLegs(cup, first));
}

/** Пары по посеву: лучший с худшим, второй с предпоследним и так далее. */
function seededPairs(clubs: readonly ClubId[], rank: ReadonlyMap<ClubId, number>): [ClubId, ClubId][] {
  const pairs: [ClubId, ClubId][] = [];
  for (let index = 0; index < clubs.length / 2; index += 1) {
    const a = clubs[index] as ClubId;
    const b = clubs[clubs.length - 1 - index] as ClubId;
    pairs.push((rank.get(a) as number) < (rank.get(b) as number) ? [a, b] : [b, a]);
  }
  return pairs;
}

function withStage(cup: EuroCup, stage: KnockoutStage, clubs: readonly ClubId[]): EuroCup {
  const rank = new Map((cup.seeds ?? []).map((id, index) => [id, index]));
  return { ...cup, fixtures: [...cup.fixtures, ...stageFixtures(cup, stage, seededPairs(clubs, rank))] };
}

/**
 * Следующий шаг турнира, когда текущая стадия доиграна: посев по таблице
 * этапа лиги, стыки, раунды сетки, победитель финала. Шаг повторяется, пока
 * есть что добавить; доигранный турнир возвращается как есть.
 */
export function advanceEuroCup(cup: EuroCup, names?: readonly TableEntrant[]): EuroCup {
  if (cup.winnerId !== undefined) {
    return cup;
  }
  const format = euroFormat(cup.entrants.length);
  if (cup.seeds === undefined) {
    const league = cup.fixtures.filter((fixture) => fixture.competitionId === cup.id);
    if (league.some((fixture) => fixture.result === undefined)) {
      return cup;
    }
    const clubs = names ?? cup.entrants.map((entrant) => ({ id: entrant.clubId, name: entrant.clubId }));
    const seeds = leaguePhaseTable(clubs, league).map((row) => row.clubId);
    return advanceEuroCup({ ...cup, seeds }, names);
  }
  const seeds = cup.seeds;
  const started = KNOCKOUT_STAGES.filter((stage) => stageTies(cup, stage).length > 0);
  const current = started[started.length - 1];
  if (current === undefined) {
    if (format.playoff > 0) {
      return withStage(cup, 'playoff', seeds.slice(format.direct, format.direct + format.playoff));
    }
    return withStage(cup, STAGE_OF_SIZE[format.bracket] as KnockoutStage, seeds.slice(0, format.bracket));
  }
  const winners = stageTies(cup, current).map(tieWinner);
  if (winners.some((winner) => winner === undefined)) {
    return cup;
  }
  const passed = winners as ClubId[];
  if (current === 'final') {
    return { ...cup, winnerId: passed[0] as ClubId };
  }
  // После стыков в сетку входят посеянные напрямую и победители стыков по
  // порядку пар: лучший посеянный получает победителя самой слабой пары.
  // Дальше победитель первой пары играет с победителем последней, второй — с
  // предпоследней: сильнейшие посеянные встречаются только в финале.
  const field = current === 'playoff' ? [...seeds.slice(0, format.direct), ...passed] : passed;
  const next = STAGE_OF_SIZE[field.length];
  if (next === undefined) {
    throw new Error(`Еврокубок: в раунд вышли ${field.length} клубов`);
  }
  return advanceEuroCup(withStage(cup, next, field), names);
}

/** Клубы, ещё не выбывшие из турнира. */
export function euroAlive(cup: EuroCup): ClubId[] {
  if (cup.winnerId !== undefined) {
    return [cup.winnerId];
  }
  const format = euroFormat(cup.entrants.length);
  if (cup.seeds === undefined) {
    return cup.entrants.map((entrant) => entrant.clubId);
  }
  const out = new Set(cup.seeds.slice(format.direct + format.playoff));
  for (const stage of KNOCKOUT_STAGES) {
    for (const legs of stageTies(cup, stage)) {
      const winner = tieWinner(legs);
      const first = legs[0] as Fixture;
      if (winner !== undefined) {
        out.add(winner === first.homeId ? first.awayId : first.homeId);
      }
    }
  }
  return cup.seeds.filter((id) => !out.has(id));
}
