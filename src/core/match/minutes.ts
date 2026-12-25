/**
 * Симуляция матча: 90 минут, удары и голы с конкретными исполнителями, усталость
 * и замены. Ожидаемые голы берутся из шага A, поэтому результативность лиги
 * не съезжает: шанс удара в минуту = xG × SHOTS_PER_GOAL / 90, реализация —
 * около 1 / SHOTS_PER_GOAL. Вероятности в десятитысячных долях, чтобы обойтись целыми.
 */
import type { Rng } from '../random/rng.ts';
import type {
  Club,
  ClubId,
  Fixture,
  MatchEvent,
  MatchResult,
  Player,
  PlayerId,
  Position,
  TrainingFocusId,
} from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { Formation } from '../tactics/formations.ts';
import { formationById, SLOTS_PER_LINEUP } from '../tactics/formations.ts';
import { resolveBench, resolveLineup } from '../tactics/lineup.ts';
import { ratingWithFitness } from '../tactics/rating.ts';
import type { TeamStrength } from './strength.ts';
import { lineupRatings, ratingsStrength } from './strength.ts';
import { expectedGoals } from './simulate.ts';
import { assistWeight, cardWeight, conversionBonus, drainPerMinute, injuryWeight } from '../model/traits.ts';

export const MINUTES_PER_MATCH = 90;
/** Ударов на гол: задаёт и число ударов в матче, и базовую реализацию. */
export const SHOTS_PER_GOAL = 9;
const BASE_CONVERSION = Math.trunc(10_000 / SHOTS_PER_GOAL);
/** Пункт превосходства бьющего над вратарём меняет реализацию на столько долей. */
const FINISH_EDGE = 6;
const MIN_CONVERSION = 400;
const MAX_CONVERSION = 2500;
/** Доля голов, у которых есть автор передачи. */
export const ASSIST_CHANCE = 7000;

/** Кто бьёт: веса по роли слота. */
export const SHOT_ROLE: Readonly<Record<Position, number>> = {
  GK: 0,
  CB: 3,
  LB: 2,
  RB: 2,
  DM: 3,
  CM: 9,
  AM: 14,
  LW: 19,
  RW: 19,
  ST: 31,
};
/** Кто отдаёт: веса по роли слота. */
export const ASSIST_ROLE: Readonly<Record<Position, number>> = {
  GK: 0,
  CB: 2,
  LB: 6,
  RB: 6,
  DM: 8,
  CM: 14,
  AM: 18,
  LW: 16,
  RW: 16,
  ST: 16,
};

/** Расход фитнеса за минуту в сотых долях: выносливые тратят меньше. */
export const BASE_DRAIN_100 = 45;
/** Рейтинги и шансы пересчитываются блоками, а не каждую минуту. */
const REFRESH_EVERY = 15;
/** Минуты, в которые тренер смотрит на замену, и лимит замен. */
export const SUB_MINUTES: readonly number[] = [60, 70, 80];
export const MAX_SUBS = 3;
/** Замена делается, если запасной сильнее уставшего хотя бы на столько пунктов. */
export const SUB_MARGIN = 2;

/** Кто получает карточку: веса по роли слота, вратарь — редко. */
export const CARD_ROLE: Readonly<Record<Position, number>> = {
  GK: 2,
  CB: 12,
  LB: 10,
  RB: 10,
  DM: 14,
  CM: 12,
  AM: 8,
  LW: 6,
  RW: 6,
  ST: 6,
};
/** Кто получает травму: равные шансы для любого игрока на поле. */
const INJURY_ROLE: Readonly<Record<Position, number>> = {
  GK: 1,
  CB: 1,
  LB: 1,
  RB: 1,
  DM: 1,
  CM: 1,
  AM: 1,
  LW: 1,
  RW: 1,
  ST: 1,
};

/** Шанс карточки за минуту на команду, в десятитысячных долях: ~1.8 карточки на команду за матч. */
export const CARD_CHANCE_10000 = 200;
/** Доля карточек, сразу красных, в десятитысячных долях: ~0.03 прямых удаления за матч. */
export const STRAIGHT_RED_SHARE_10000 = 150;
/**
 * Вес уже предупреждённого слота при выборе получателя карточки, в процентах:
 * игрок с жёлтой играет осторожнее, поэтому вторых жёлтых мало.
 */
export const CARD_REPEAT_PCT = 25;
/** Шанс травмы за минуту на команду при обычном тренировочном акценте, в десятитысячных долях. */
export const INJURY_CHANCE_10000 = 22;
/** Модификатор шанса травмы по акценту тренировок, в процентах от базового. */
export const INJURY_RISK_PCT: Readonly<Record<TrainingFocusId, number>> = {
  balanced: 100,
  attacking: 115,
  defending: 115,
  physical: 115,
  recovery: 60,
};

export interface PlayerMatchStats {
  readonly playerId: PlayerId;
  readonly clubId: ClubId;
  readonly minutes: number;
  readonly shots: number;
  readonly goals: number;
  readonly assists: number;
}

export interface MatchReport {
  readonly result: MatchResult;
  readonly events: readonly MatchEvent[];
  /** Статистика всех, кто был на поле, включая вышедших на замену. */
  readonly players: readonly PlayerMatchStats[];
  readonly homeShots: number;
  readonly awayShots: number;
  /** Владение хозяев в процентах по силе полузащит; у гостей — остаток до 100. */
  readonly homePossession: number;
  /** Удары по минутам: есть только у поминутного движка. */
  readonly shots?: readonly MatchShot[];
}

/** Команда на матч: формация, стартовые одиннадцать и скамейка. */
export interface MatchSide {
  readonly clubId: ClubId;
  readonly formation: Formation;
  readonly lineup: readonly Player[];
  readonly bench: readonly Player[];
  /** Акцент тренировок клуба: влияет на риск травм по ходу матча. */
  readonly trainingFocus: TrainingFocusId;
}

interface SideState {
  readonly clubId: ClubId;
  /** Формация меняется, если тренер перестроил команду по ходу матча. */
  formation: Formation;
  /** Занятые слоты формации: меняются при заменах. */
  readonly slots: Player[];
  /** Фитнес игроков слотов в сотых долях. */
  readonly fitness100: number[];
  readonly ratings: number[];
  /** Минута выхода на поле для каждого слота. */
  readonly enteredAt: number[];
  readonly shots: number[];
  readonly goals: number[];
  readonly assists: number[];
  /** Жёлтые карточки слота в этом матче: вторая означает удаление. */
  readonly yellows: number[];
  /** Слот выбыл (удаление или травма без замены) и не участвует в игре. */
  readonly outOfPlay: boolean[];
  readonly bench: Player[];
  readonly finished: PlayerMatchStats[];
  shotCumulative: number[];
  assistCumulative: number[];
  shotChance: number;
  subsUsed: number;
  /** Шанс травмы за минуту с учётом акцента тренировок, в десятитысячных долях. */
  readonly injuryChance: number;
  /** Матч на нейтральном поле: одинаково у обеих сторон. */
  readonly neutral: boolean;
}

/** Выбывшие из игры (удаление, травма без замены) не участвуют в розыгрыше. */
function cumulativeOf(
  side: SideState,
  role: Readonly<Record<Position, number>>,
  skill: (player: Player) => number,
): number[] {
  const result: number[] = [];
  let total = 0;
  for (let i = 0; i < side.slots.length; i += 1) {
    if (!side.outOfPlay[i]) {
      const position = side.formation.slots[i] as Position;
      total += role[position] * skill(side.slots[i] as Player);
    }
    result.push(total);
  }
  return result;
}

/** Веса получателя карточки: у предупреждённого слота вес занижен. */
function cardCumulative(side: SideState): number[] {
  const result: number[] = [];
  let total = 0;
  for (let i = 0; i < side.slots.length; i += 1) {
    if (!side.outOfPlay[i]) {
      const position = side.formation.slots[i] as Position;
      const weight = cardWeight(side.slots[i] as Player, CARD_ROLE[position] * 100);
      total += (side.yellows[i] as number) >= 1 ? Math.trunc((weight * CARD_REPEAT_PCT) / 100) : weight;
    }
    result.push(total);
  }
  return result;
}

function refreshWeights(side: SideState): void {
  side.shotCumulative = cumulativeOf(side, SHOT_ROLE, (player) => player.attributes.shooting);
  side.assistCumulative = cumulativeOf(side, ASSIST_ROLE, (player) => assistWeight(player, player.attributes.passing));
}

function refreshRatings(side: SideState): void {
  for (let i = 0; i < side.slots.length; i += 1) {
    if (side.outOfPlay[i]) {
      side.ratings[i] = 0;
      continue;
    }
    side.ratings[i] = ratingWithFitness(
      side.slots[i] as Player,
      side.formation.slots[i] as Position,
      Math.trunc((side.fitness100[i] as number) / 100),
    );
  }
}

function refreshChances(home: SideState, away: SideState): void {
  const xg = expectedGoals(
    ratingsStrength(home.ratings, home.formation),
    ratingsStrength(away.ratings, away.formation),
    home.neutral,
  );
  home.shotChance = Math.trunc((xg.home100 * SHOTS_PER_GOAL * 100) / MINUTES_PER_MATCH);
  away.shotChance = Math.trunc((xg.away100 * SHOTS_PER_GOAL * 100) / MINUTES_PER_MATCH);
}

function drain(side: SideState): void {
  for (let i = 0; i < side.slots.length; i += 1) {
    const player = side.slots[i] as Player;
    side.fitness100[i] = Math.max((side.fitness100[i] as number) - drainPerMinute(player, BASE_DRAIN_100), 0);
  }
}

/** Индекс слота по накопленным весам. */
function pickSlot(rng: Rng, cumulativeWeights: readonly number[]): number {
  const total = cumulativeWeights[cumulativeWeights.length - 1] as number;
  const roll = rng.nextInt(1, total);
  for (let i = 0; i < cumulativeWeights.length; i += 1) {
    if (roll <= (cumulativeWeights[i] as number)) {
      return i;
    }
  }
  return cumulativeWeights.length - 1;
}

function makeSide(side: MatchSide, neutral: boolean): SideState {
  if (side.lineup.length !== SLOTS_PER_LINEUP) {
    throw new Error(`Поминутная симуляция считается по составу из ${SLOTS_PER_LINEUP} игроков`);
  }
  const state: SideState = {
    clubId: side.clubId,
    formation: side.formation,
    slots: [...side.lineup],
    fitness100: side.lineup.map((player) => player.fitness * 100),
    ratings: lineupRatings(side.lineup, side.formation),
    enteredAt: side.lineup.map(() => 0),
    shots: new Array<number>(SLOTS_PER_LINEUP).fill(0),
    goals: new Array<number>(SLOTS_PER_LINEUP).fill(0),
    assists: new Array<number>(SLOTS_PER_LINEUP).fill(0),
    yellows: new Array<number>(SLOTS_PER_LINEUP).fill(0),
    outOfPlay: new Array<boolean>(SLOTS_PER_LINEUP).fill(false),
    bench: [...side.bench],
    finished: [],
    shotCumulative: [],
    assistCumulative: [],
    shotChance: 0,
    subsUsed: 0,
    injuryChance: Math.trunc((INJURY_CHANCE_10000 * INJURY_RISK_PCT[side.trainingFocus]) / 100),
    neutral,
  };
  refreshWeights(state);
  return state;
}

/** Записывает статистику покидающего поле и освобождает слот. */
function flushSlot(side: SideState, slot: number, minute: number): void {
  const player = side.slots[slot] as Player;
  side.finished.push({
    playerId: player.id,
    clubId: side.clubId,
    minutes: minute - (side.enteredAt[slot] as number),
    shots: side.shots[slot] as number,
    goals: side.goals[slot] as number,
    assists: side.assists[slot] as number,
  });
  side.shots[slot] = 0;
  side.goals[slot] = 0;
  side.assists[slot] = 0;
}

/** Лучший рейтинг скамейки для позиции: мера того, стоит ли вообще делать замену. */
function bestBenchRatingFor(side: SideState, position: Position): number {
  let best = -1;
  for (const candidate of side.bench) {
    const rating = ratingWithFitness(candidate, position, candidate.fitness);
    if (rating > best) {
      best = rating;
    }
  }
  return best;
}

/** Выводит указанного запасного в указанный слот. */
function bringOnIndex(
  side: SideState,
  slot: number,
  benchIndex: number,
  minute: number,
): MatchEvent | undefined {
  const incoming = side.bench[benchIndex];
  if (incoming === undefined) {
    return undefined;
  }
  const position = side.formation.slots[slot] as Position;
  side.bench.splice(benchIndex, 1);
  const outgoing = side.slots[slot] as Player;
  flushSlot(side, slot, minute);
  side.slots[slot] = incoming;
  side.fitness100[slot] = incoming.fitness * 100;
  side.ratings[slot] = ratingWithFitness(incoming, position, incoming.fitness);
  side.enteredAt[slot] = minute;
  side.subsUsed += 1;
  refreshWeights(side);
  return {
    minute,
    kind: 'substitution',
    clubId: side.clubId,
    playerId: incoming.id,
    replacedId: outgoing.id,
    homeGoals: 0,
    awayGoals: 0,
  };
}

/**
 * Выводит сильнейшего по позиции запасного в указанный слот. Используется и
 * тактической заменой, и вынужденной заменой при травме — слот в обоих случаях
 * уже выбран вызывающим кодом.
 */
function bringOn(side: SideState, slot: number, minute: number): MatchEvent | undefined {
  const position = side.formation.slots[slot] as Position;
  let bestIndex = -1;
  let bestRating = -1;
  for (let i = 0; i < side.bench.length; i += 1) {
    const candidate = side.bench[i] as Player;
    const rating = ratingWithFitness(candidate, position, candidate.fitness);
    if (rating > bestRating) {
      bestRating = rating;
      bestIndex = i;
    }
  }
  if (bestIndex < 0) {
    return undefined;
  }
  return bringOnIndex(side, slot, bestIndex, minute);
}

/** Замена самого слабого в этот момент игрока поля, если на скамейке есть заметно сильнее. */
function substitute(side: SideState, minute: number): MatchEvent | undefined {
  if (side.subsUsed >= MAX_SUBS || side.bench.length === 0) {
    return undefined;
  }
  let worstSlot = -1;
  let worstRating = 100;
  for (let i = 1; i < side.slots.length; i += 1) {
    if (side.outOfPlay[i]) {
      continue;
    }
    const rating = side.ratings[i] as number;
    if (rating < worstRating) {
      worstRating = rating;
      worstSlot = i;
    }
  }
  if (worstSlot < 0) {
    return undefined;
  }
  const position = side.formation.slots[worstSlot] as Position;
  if (bestBenchRatingFor(side, position) < worstRating + SUB_MARGIN) {
    return undefined;
  }
  return bringOn(side, worstSlot, minute);
}

/** Дней вне игры по степени тяжести: лёгкая чаще, тяжёлая — редко. */
export function injurySeverityDays(rng: Rng): number {
  const roll = rng.nextInt(1, 100);
  if (roll <= 60) {
    return rng.nextInt(3, 10);
  }
  if (roll <= 90) {
    return rng.nextInt(14, 28);
  }
  return rng.nextInt(35, 70);
}

/**
 * Карточка за минуту: вторая жёлтая одному игроку в матче становится красной,
 * прямая красная возможна сразу. Удалённый выбывает без замены — так в
 * футболе, поэтому вместо него команда доигрывает вдесятером.
 */
function rollCard(side: SideState, minute: number, rng: Rng): MatchEvent[] {
  if (rng.nextInt(1, 10_000) > CARD_CHANCE_10000) {
    return [];
  }
  const cumulative = cardCumulative(side);
  const total = cumulative[cumulative.length - 1] as number;
  if (total <= 0) {
    return [];
  }
  const slot = pickSlot(rng, cumulative);
  const player = side.slots[slot] as Player;
  const straight = rng.nextInt(1, 10_000) <= STRAIGHT_RED_SHARE_10000;
  const secondYellow = (side.yellows[slot] as number) >= 1;
  if (straight || secondYellow) {
    side.outOfPlay[slot] = true;
    side.ratings[slot] = 0;
    refreshWeights(side);
    return [
      { minute, kind: 'red-card', clubId: side.clubId, playerId: player.id, homeGoals: 0, awayGoals: 0 },
    ];
  }
  side.yellows[slot] = (side.yellows[slot] as number) + 1;
  return [
    { minute, kind: 'yellow-card', clubId: side.clubId, playerId: player.id, homeGoals: 0, awayGoals: 0 },
  ];
}

/**
 * Травма за минуту: выбывший заменяется, если остались лимит замен и скамейка,
 * иначе команда доигрывает без него — так же, как при удалении.
 */
function rollInjury(side: SideState, minute: number, rng: Rng): MatchEvent[] {
  if (rng.nextInt(1, 10_000) > side.injuryChance) {
    return [];
  }
  const cumulative = cumulativeOf(side, INJURY_ROLE, (player) => injuryWeight(player, 100));
  const total = cumulative[cumulative.length - 1] as number;
  if (total <= 0) {
    return [];
  }
  const slot = pickSlot(rng, cumulative);
  const player = side.slots[slot] as Player;
  const daysOut = injurySeverityDays(rng);
  const injuryEvent: MatchEvent = {
    minute,
    kind: 'injury',
    clubId: side.clubId,
    playerId: player.id,
    daysOut,
    homeGoals: 0,
    awayGoals: 0,
  };
  if (side.subsUsed < MAX_SUBS && side.bench.length > 0) {
    const subEvent = bringOn(side, slot, minute);
    if (subEvent !== undefined) {
      return [injuryEvent, subEvent];
    }
  }
  side.outOfPlay[slot] = true;
  side.ratings[slot] = 0;
  refreshWeights(side);
  return [injuryEvent];
}

function statsOf(side: SideState, minute: number): PlayerMatchStats[] {
  const rows = [...side.finished];
  for (let i = 0; i < side.slots.length; i += 1) {
    const player = side.slots[i] as Player;
    rows.push({
      playerId: player.id,
      clubId: side.clubId,
      minutes: minute - (side.enteredAt[i] as number),
      shots: side.shots[i] as number,
      goals: side.goals[i] as number,
      assists: side.assists[i] as number,
    });
  }
  return rows;
}

/** Удар по воротам: чем он кончился, кроме гола, движку не важно (`match/story.ts`). */
export interface MatchShot {
  readonly minute: number;
  readonly clubId: ClubId;
  readonly playerId: PlayerId;
  readonly goal: boolean;
}

/**
 * Матч в процессе: состояние живёт между минутами, поэтому один и тот же матч
 * можно и досчитать целиком, и проигрывать по минуте с вмешательством тренера.
 */
export interface RunningMatch {
  readonly home: SideState;
  readonly away: SideState;
  readonly kickoffHome: TeamStrength;
  readonly kickoffAway: TeamStrength;
  readonly events: MatchEvent[];
  /** Все удары матча, включая голы: в сейв не попадают, лента живого матча их показывает. */
  readonly shots: MatchShot[];
  /** Сторона, чей тренер меняет сам: плановых замен помощника у неё нет. */
  readonly manualSubs: 'home' | 'away' | undefined;
  /** Сыгранных минут: 0 до начального свистка, MINUTES_PER_MATCH после финального. */
  minute: number;
  homeGoals: number;
  awayGoals: number;
}

/** Составы вышли на поле, ни одна минута ещё не сыграна; PRNG не тратится. */
export function beginMatch(home0: MatchSide, away0: MatchSide, neutral = false): RunningMatch {
  const home = makeSide(home0, neutral);
  const away = makeSide(away0, neutral);
  refreshChances(home, away);
  return {
    home,
    away,
    kickoffHome: ratingsStrength(home.ratings, home.formation),
    kickoffAway: ratingsStrength(away.ratings, away.formation),
    events: [],
    shots: [],
    manualSubs: undefined,
    minute: 0,
    homeGoals: 0,
    awayGoals: 0,
  };
}

function sideOf(match: RunningMatch, home: boolean): SideState {
  return home ? match.home : match.away;
}

/** Счёт в ленте пишется на момент события, поэтому дописывается здесь. */
function record(match: RunningMatch, event: MatchEvent): void {
  match.events.push({ ...event, homeGoals: match.homeGoals, awayGoals: match.awayGoals });
}

function attack(match: RunningMatch, home: boolean, rng: Rng): void {
  const side = sideOf(match, home);
  const opponent = sideOf(match, !home);
  if (rng.nextInt(1, 10_000) > side.shotChance) {
    return;
  }
  if ((side.shotCumulative[side.shotCumulative.length - 1] as number) <= 0) {
    return;
  }
  const shooterSlot = pickSlot(rng, side.shotCumulative);
  const shooter = side.slots[shooterSlot] as Player;
  side.shots[shooterSlot] = (side.shots[shooterSlot] as number) + 1;

  const keeper = opponent.slots[0] as Player;
  const conversion = clampInt(
    BASE_CONVERSION +
      (shooter.attributes.shooting - keeper.attributes.goalkeeping) * FINISH_EDGE +
      conversionBonus(shooter, keeper),
    MIN_CONVERSION,
    MAX_CONVERSION,
  );
  const goal = rng.nextInt(1, 10_000) <= conversion;
  match.shots.push({ minute: match.minute, clubId: side.clubId, playerId: shooter.id, goal });
  if (!goal) {
    return;
  }

  side.goals[shooterSlot] = (side.goals[shooterSlot] as number) + 1;
  if (home) {
    match.homeGoals += 1;
  } else {
    match.awayGoals += 1;
  }

  let assistId: PlayerId | undefined;
  if (
    rng.nextInt(1, 10_000) <= ASSIST_CHANCE &&
    (side.assistCumulative[side.assistCumulative.length - 1] as number) > 0
  ) {
    let assistSlot = pickSlot(rng, side.assistCumulative);
    if (assistSlot === shooterSlot) {
      assistSlot = pickSlot(rng, side.assistCumulative);
    }
    if (assistSlot !== shooterSlot) {
      side.assists[assistSlot] = (side.assists[assistSlot] as number) + 1;
      assistId = (side.slots[assistSlot] as Player).id;
    }
  }

  record(match, {
    minute: match.minute,
    kind: 'goal',
    clubId: side.clubId,
    playerId: shooter.id,
    ...(assistId === undefined ? {} : { assistId }),
    homeGoals: 0,
    awayGoals: 0,
  });
}

function trySub(match: RunningMatch, home: boolean): void {
  if (match.manualSubs === (home ? 'home' : 'away')) {
    return;
  }
  const event = substitute(sideOf(match, home), match.minute);
  if (event !== undefined) {
    record(match, event);
  }
}

function tryCard(match: RunningMatch, home: boolean, rng: Rng): boolean {
  const results = rollCard(sideOf(match, home), match.minute, rng);
  for (const event of results) {
    record(match, event);
  }
  return results.some((event) => event.kind === 'red-card');
}

function tryInjury(match: RunningMatch, home: boolean, rng: Rng): boolean {
  const results = rollInjury(sideOf(match, home), match.minute, rng);
  for (const event of results) {
    record(match, event);
  }
  return results.some((event) => event.kind === 'injury');
}

/**
 * Одна минута матча. Внутри минуты сначала разыгрываются карточки и травмы
 * (хозяева, затем гости), затем атака хозяев, затем гостей, после чего тратится
 * фитнес: порядок фиксирован, иначе результат зависел бы от вызова.
 */
export function playMinute(match: RunningMatch, rng: Rng): void {
  if (match.minute >= MINUTES_PER_MATCH) {
    return;
  }
  match.minute += 1;
  const { home, away } = match;
  let changed = tryCard(match, true, rng);
  changed = tryCard(match, false, rng) || changed;
  changed = tryInjury(match, true, rng) || changed;
  changed = tryInjury(match, false, rng) || changed;
  attack(match, true, rng);
  attack(match, false, rng);
  drain(home);
  drain(away);
  if (changed) {
    refreshChances(home, away);
  }
  if (match.minute % REFRESH_EVERY === 0) {
    refreshRatings(home);
    refreshRatings(away);
    refreshChances(home, away);
  }
  if (SUB_MINUTES.includes(match.minute)) {
    trySub(match, true);
    trySub(match, false);
    refreshChances(home, away);
  }
}

/** Итог матча на текущую минуту — после финального свистка окончательный: счёт, лента, статистика игроков. */
export function endMatch(match: RunningMatch): MatchReport {
  const homeStats = statsOf(match.home, match.minute);
  const awayStats = statsOf(match.away, match.minute);
  const midfieldTotal = match.kickoffHome.midfield + match.kickoffAway.midfield;
  return {
    result: { homeGoals: match.homeGoals, awayGoals: match.awayGoals },
    events: match.events,
    players: [...homeStats, ...awayStats],
    homeShots: homeStats.reduce((sum, row) => sum + row.shots, 0),
    awayShots: awayStats.reduce((sum, row) => sum + row.shots, 0),
    homePossession: Math.trunc((match.kickoffHome.midfield * 100) / midfieldTotal),
    shots: match.shots,
  };
}

function cloneSide(side: SideState): SideState {
  return {
    ...side,
    slots: [...side.slots],
    fitness100: [...side.fitness100],
    ratings: [...side.ratings],
    enteredAt: [...side.enteredAt],
    shots: [...side.shots],
    goals: [...side.goals],
    assists: [...side.assists],
    yellows: [...side.yellows],
    outOfPlay: [...side.outOfPlay],
    bench: [...side.bench],
    finished: [...side.finished],
    shotCumulative: [...side.shotCumulative],
    assistCumulative: [...side.assistCumulative],
  };
}

/** Копия матча: шаг минуты меняет состояние на месте, а вызывающий код — чистый. */
export function cloneMatch(match: RunningMatch): RunningMatch {
  return {
    ...match,
    home: cloneSide(match.home),
    away: cloneSide(match.away),
    events: [...match.events],
    shots: [...match.shots],
  };
}

/** Слот на поле: то, что видит тренер по ходу матча. */
export interface PitchSlot {
  readonly slot: number;
  readonly position: Position;
  readonly player: Player;
  /** Фитнес 0..100 на текущую минуту. */
  readonly fitness: number;
  readonly rating: number;
  readonly yellows: number;
  readonly goals: number;
  /** Слот выбыл: удаление или травма без замены. */
  readonly outOfPlay: boolean;
}

export function pitchSlots(match: RunningMatch, home: boolean): PitchSlot[] {
  const side = sideOf(match, home);
  return side.slots.map((player, slot) => ({
    slot,
    position: side.formation.slots[slot] as Position,
    player,
    fitness: Math.trunc((side.fitness100[slot] as number) / 100),
    rating: side.ratings[slot] as number,
    yellows: side.yellows[slot] as number,
    goals: side.goals[slot] as number,
    outOfPlay: side.outOfPlay[slot] === true,
  }));
}

export function benchOf(match: RunningMatch, home: boolean): readonly Player[] {
  return sideOf(match, home).bench;
}

export function subsLeft(match: RunningMatch, home: boolean): number {
  return MAX_SUBS - sideOf(match, home).subsUsed;
}

/** Ручная замена: выбранный запасной выходит вместо игрока слота. */
export function substituteAt(
  match: RunningMatch,
  home: boolean,
  slot: number,
  benchIndex: number,
): boolean {
  const side = sideOf(match, home);
  if (side.subsUsed >= MAX_SUBS || slot <= 0 || slot >= side.slots.length) {
    return false;
  }
  if (side.outOfPlay[slot] === true) {
    return false;
  }
  const event = bringOnIndex(side, slot, benchIndex, match.minute);
  if (event === undefined) {
    return false;
  }
  record(match, event);
  refreshChances(match.home, match.away);
  return true;
}

/** Перестройка по ходу матча: игроки остаются в слотах, меняются роли слотов. */
export function changeFormation(match: RunningMatch, home: boolean, formation: Formation): void {
  const side = sideOf(match, home);
  side.formation = formation;
  refreshRatings(side);
  refreshWeights(side);
  refreshChances(match.home, match.away);
}

/** Лента матча целиком: то же, что 90 вызовов playMinute. */
export function simulateMatchMinutes(home0: MatchSide, away0: MatchSide, rng: Rng, neutral = false): MatchReport {
  const match = beginMatch(home0, away0, neutral);
  while (match.minute < MINUTES_PER_MATCH) {
    playMinute(match, rng);
  }
  return endMatch(match);
}

/** Команда на матч по тактике клуба. */
export function matchSideOf(club: Club): MatchSide {
  const formation = formationById(club.tactics.formation);
  const lineup = resolveLineup(club);
  return {
    clubId: club.id,
    formation,
    lineup,
    bench: resolveBench(club, lineup),
    trainingFocus: club.trainingFocus,
  };
}

/** Лента матча двух клубов по их тактикам. */
export function simulateClubMatch(home: Club, away: Club, rng: Rng, neutral = false): MatchReport {
  return simulateMatchMinutes(matchSideOf(home), matchSideOf(away), rng, neutral);
}

export interface FixtureReport {
  readonly fixture: Fixture;
  readonly report: MatchReport;
}

/**
 * Проигрывает матчи календаря в порядке следования: у каждого появляются счёт и лента.
 * Состав считается один раз на клуб — в пределах вызова он не меняется.
 */
export function simulateFixtureReports(
  clubs: readonly Club[],
  fixtures: readonly Fixture[],
  rng: Rng,
): FixtureReport[] {
  const sides = new Map<ClubId, MatchSide>(clubs.map((club) => [club.id, matchSideOf(club)]));
  return fixtures.map((fixture) => {
    const home = sides.get(fixture.homeId);
    const away = sides.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне лиги`);
    }
    const report = simulateMatchMinutes(home, away, rng);
    return {
      fixture: { ...fixture, result: report.result, events: report.events },
      report,
    };
  });
}
