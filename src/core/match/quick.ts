/**
 * Быстрая симуляция чужих матчей: счёт по той же модели xG → Пуассон, что и у
 * поминутного движка, а последствия для состава — по тем же ставкам, но без
 * прогона 90 минут. Вместо розыгрыша каждой минуты заранее разыгрываются
 * события матча (голы, карточки, травмы, плановые замены), затем они
 * проигрываются по порядку минут с учётом того, кто на поле.
 *
 * Отчёт того же вида, что у движка: усталость, травмы, дисквалификации, форма
 * и мораль считаются по нему без особых случаев. Хранится от такого матча
 * только счёт — лента и статистика нужны лишь в турнирах клуба игрока.
 */
import type { Rng } from '../random/rng.ts';
import { samplePoisson } from '../random/poisson.ts';
import type { Club, ClubId, Fixture, MatchEvent, Player, Position } from '../model/types.ts';
import { ratingWithFitness } from '../tactics/rating.ts';
import { ratingsStrength } from './strength.ts';
import { expectedGoals } from './simulate.ts';
import { assistWeight, cardWeight, drainPerMinute, injuryWeight, scorerWeight } from '../model/traits.ts';
import type { FixtureReport, MatchReport, MatchSide, PlayerMatchStats } from './minutes.ts';
import {
  ASSIST_CHANCE,
  ASSIST_ROLE,
  BASE_DRAIN_100,
  CARD_CHANCE_10000,
  CARD_REPEAT_PCT,
  CARD_ROLE,
  INJURY_CHANCE_10000,
  INJURY_RISK_PCT,
  injurySeverityDays,
  matchSideOf,
  MAX_SUBS,
  MINUTES_PER_MATCH,
  SHOT_ROLE,
  SHOTS_PER_GOAL,
  STRAIGHT_RED_SHARE_10000,
  SUB_MARGIN,
  SUB_MINUTES,
} from './minutes.ts';

/** Игрок, побывавший на поле: слот и отрезок минут [from, to). */
interface Stint {
  readonly player: Player;
  readonly position: Position;
  readonly from: number;
  to: number;
  goals: number;
  assists: number;
  yellows: number;
}

interface QuickSide {
  readonly clubId: ClubId;
  /** Текущий игрок каждого слота; undefined — слот выбыл без замены. */
  readonly onPitch: (Stint | undefined)[];
  readonly stints: Stint[];
  readonly bench: Player[];
  subsUsed: number;
}

type Incident =
  | { readonly kind: 'goal'; readonly minute: number; readonly home: boolean }
  | { readonly kind: 'card'; readonly minute: number; readonly home: boolean }
  | { readonly kind: 'injury'; readonly minute: number; readonly home: boolean }
  | { readonly kind: 'sub'; readonly minute: number; readonly home: boolean };

/** Порядок событий одной минуты: замена раньше, чтобы вышедший мог отличиться. */
const INCIDENT_ORDER: Readonly<Record<Incident['kind'], number>> = { sub: 0, goal: 1, card: 2, injury: 3 };

function fitnessAt(player: Player, minute: number): number {
  return Math.max(player.fitness - Math.trunc((drainPerMinute(player, BASE_DRAIN_100) * minute) / 100), 0);
}

function makeSide(side: MatchSide): QuickSide {
  const stints = side.lineup.map(
    (player, slot): Stint => ({
      player,
      position: side.formation.slots[slot] as Position,
      from: 0,
      to: MINUTES_PER_MATCH,
      goals: 0,
      assists: 0,
      yellows: 0,
    }),
  );
  return { clubId: side.clubId, onPitch: [...stints], stints, bench: [...side.bench], subsUsed: 0 };
}

/** Слот по весам находящихся на поле; веса нулевые — undefined. */
function pickSlot(
  rng: Rng,
  side: QuickSide,
  weight: (stint: Stint) => number,
): number | undefined {
  let total = 0;
  const cumulative = side.onPitch.map((stint) => {
    total += stint === undefined ? 0 : weight(stint);
    return total;
  });
  if (total <= 0) {
    return undefined;
  }
  const roll = rng.nextInt(1, total);
  const index = cumulative.findIndex((value) => roll <= value);
  return index;
}

/** Лучший запасной для позиции, если он сильнее уставшего на поле. */
function bestReplacement(side: QuickSide, position: Position, minute: number, against?: Stint): number {
  let best = -1;
  let bestRating = -1;
  side.bench.forEach((candidate, index) => {
    const rating = ratingWithFitness(candidate, position, candidate.fitness);
    if (rating > bestRating) {
      best = index;
      bestRating = rating;
    }
  });
  if (best < 0 || against === undefined) {
    return best;
  }
  const tired = ratingWithFitness(against.player, position, fitnessAt(against.player, minute));
  return bestRating >= tired + SUB_MARGIN ? best : -1;
}

function bringOn(side: QuickSide, slot: number, benchIndex: number, minute: number): MatchEvent {
  const leaving = side.onPitch[slot] as Stint;
  const [incoming] = side.bench.splice(benchIndex, 1) as [Player];
  leaving.to = minute;
  const stint: Stint = {
    player: incoming,
    position: leaving.position,
    from: minute,
    to: MINUTES_PER_MATCH,
    goals: 0,
    assists: 0,
    yellows: 0,
  };
  side.onPitch[slot] = stint;
  side.stints.push(stint);
  side.subsUsed += 1;
  return {
    minute,
    kind: 'substitution',
    clubId: side.clubId,
    playerId: incoming.id,
    replacedId: leaving.player.id,
    homeGoals: 0,
    awayGoals: 0,
  };
}

/**
 * Плановая замена — как в поминутном движке: самый слабый в эту минуту полевой
 * (рейтинг с усталостью), если скамейка даёт прибавку. Выбор самого уставшего
 * расходился с эталоном, когда автосостав ставит слабейшего в слот с малым весом.
 */
function tacticalSub(side: QuickSide, minute: number): MatchEvent[] {
  if (side.subsUsed >= MAX_SUBS) {
    return [];
  }
  let slot = -1;
  let lowest = Number.MAX_SAFE_INTEGER;
  side.onPitch.forEach((stint, index) => {
    if (stint === undefined || stint.position === 'GK') {
      return;
    }
    const rating = ratingWithFitness(stint.player, stint.position, fitnessAt(stint.player, minute - stint.from));
    if (rating < lowest) {
      lowest = rating;
      slot = index;
    }
  });
  if (slot < 0) {
    return [];
  }
  const stint = side.onPitch[slot] as Stint;
  const benchIndex = bestReplacement(side, stint.position, minute - stint.from, stint);
  return benchIndex < 0 ? [] : [bringOn(side, slot, benchIndex, minute)];
}

function playGoal(side: QuickSide, minute: number, rng: Rng): MatchEvent[] {
  // Реализации удара здесь нет: «Бомбардир» и «Мастер реакции» сказываются
  // только на авторе гола — сам счёт уже разыгран по xG.
  const scorerSlot = pickSlot(rng, side, (stint) =>
    scorerWeight(stint.player, SHOT_ROLE[stint.position] * stint.player.attributes.shooting),
  );
  if (scorerSlot === undefined) {
    return [];
  }
  const scorer = side.onPitch[scorerSlot] as Stint;
  scorer.goals += 1;
  let assistId: string | undefined;
  if (rng.nextInt(1, 10_000) <= ASSIST_CHANCE) {
    const assistSlot = pickSlot(rng, side, (stint) =>
      stint === scorer ? 0 : assistWeight(stint.player, ASSIST_ROLE[stint.position] * stint.player.attributes.passing),
    );
    if (assistSlot !== undefined) {
      const assistant = side.onPitch[assistSlot] as Stint;
      assistant.assists += 1;
      assistId = assistant.player.id;
    }
  }
  return [
    {
      minute,
      kind: 'goal',
      clubId: side.clubId,
      playerId: scorer.player.id,
      ...(assistId === undefined ? {} : { assistId }),
      homeGoals: 0,
      awayGoals: 0,
    },
  ];
}

function playCard(side: QuickSide, minute: number, rng: Rng): MatchEvent[] {
  const slot = pickSlot(rng, side, (stint) => {
    const weight = cardWeight(stint.player, CARD_ROLE[stint.position] * 100);
    return stint.yellows >= 1 ? Math.trunc((weight * CARD_REPEAT_PCT) / 100) : weight;
  });
  if (slot === undefined) {
    return [];
  }
  const stint = side.onPitch[slot] as Stint;
  const straight = rng.nextInt(1, 10_000) <= STRAIGHT_RED_SHARE_10000;
  if (straight || stint.yellows >= 1) {
    stint.to = minute;
    side.onPitch[slot] = undefined;
    return [{ minute, kind: 'red-card', clubId: side.clubId, playerId: stint.player.id, homeGoals: 0, awayGoals: 0 }];
  }
  stint.yellows += 1;
  return [{ minute, kind: 'yellow-card', clubId: side.clubId, playerId: stint.player.id, homeGoals: 0, awayGoals: 0 }];
}

function playInjury(side: QuickSide, minute: number, rng: Rng): MatchEvent[] {
  const slot = pickSlot(rng, side, (stint) => injuryWeight(stint.player, 100));
  if (slot === undefined) {
    return [];
  }
  const stint = side.onPitch[slot] as Stint;
  const injury: MatchEvent = {
    minute,
    kind: 'injury',
    clubId: side.clubId,
    playerId: stint.player.id,
    daysOut: injurySeverityDays(rng),
    homeGoals: 0,
    awayGoals: 0,
  };
  if (side.subsUsed < MAX_SUBS && side.bench.length > 0) {
    const benchIndex = bestReplacement(side, stint.position, minute);
    return [injury, bringOn(side, slot, benchIndex, minute)];
  }
  stint.to = minute;
  side.onPitch[slot] = undefined;
  return [injury];
}

/** Сколько раз за матч случается событие с шансом за минуту chance10000. */
function perMatch(rng: Rng, chance10000: number): number {
  return samplePoisson(rng, Math.trunc((chance10000 * MINUTES_PER_MATCH) / 100));
}

function plan(rng: Rng, home: boolean, goals: number, injuryChance: number): Incident[] {
  const minute = () => rng.nextInt(1, MINUTES_PER_MATCH);
  const incidents: Incident[] = [];
  for (let i = 0; i < goals; i += 1) incidents.push({ kind: 'goal', minute: minute(), home });
  const cards = perMatch(rng, CARD_CHANCE_10000);
  for (let i = 0; i < cards; i += 1) incidents.push({ kind: 'card', minute: minute(), home });
  const injuries = perMatch(rng, injuryChance);
  for (let i = 0; i < injuries; i += 1) incidents.push({ kind: 'injury', minute: minute(), home });
  for (const at of SUB_MINUTES) incidents.push({ kind: 'sub', minute: at, home });
  return incidents;
}

function stats(side: QuickSide): PlayerMatchStats[] {
  return side.stints.map((stint) => ({
    playerId: stint.player.id,
    clubId: side.clubId,
    minutes: stint.to - stint.from,
    shots: stint.goals,
    goals: stint.goals,
    assists: stint.assists,
  }));
}

/** Матч двух составов быстрым путём. */
export function simulateQuickMatch(homeSide: MatchSide, awaySide: MatchSide, rng: Rng, neutral = false): MatchReport {
  const strength = (side: MatchSide) =>
    ratingsStrength(
      side.lineup.map((player, slot) =>
        ratingWithFitness(player, side.formation.slots[slot] as Position, player.fitness),
      ),
      side.formation,
    );
  const xg = expectedGoals(strength(homeSide), strength(awaySide), neutral);
  const injuryChance = (side: MatchSide) =>
    Math.trunc((INJURY_CHANCE_10000 * INJURY_RISK_PCT[side.trainingFocus]) / 100);
  const incidents = [
    ...plan(rng, true, samplePoisson(rng, xg.home100), injuryChance(homeSide)),
    ...plan(rng, false, samplePoisson(rng, xg.away100), injuryChance(awaySide)),
  ].sort(
    (a, b) =>
      a.minute - b.minute ||
      INCIDENT_ORDER[a.kind] - INCIDENT_ORDER[b.kind] ||
      Number(b.home) - Number(a.home),
  );

  const home = makeSide(homeSide);
  const away = makeSide(awaySide);
  const events: MatchEvent[] = [];
  let homeGoals = 0;
  let awayGoals = 0;
  for (const incident of incidents) {
    const side = incident.home ? home : away;
    const produced =
      incident.kind === 'goal'
        ? playGoal(side, incident.minute, rng)
        : incident.kind === 'card'
          ? playCard(side, incident.minute, rng)
          : incident.kind === 'injury'
            ? playInjury(side, incident.minute, rng)
            : tacticalSub(side, incident.minute);
    for (const event of produced) {
      if (event.kind === 'goal') {
        if (incident.home) homeGoals += 1;
        else awayGoals += 1;
      }
      events.push({ ...event, homeGoals, awayGoals });
    }
  }

  return {
    result: { homeGoals, awayGoals },
    events,
    players: [...stats(home), ...stats(away)],
    homeShots: Math.trunc((xg.home100 * SHOTS_PER_GOAL) / 100),
    awayShots: Math.trunc((xg.away100 * SHOTS_PER_GOAL) / 100),
    homePossession: 50,
  };
}

/** Матчи быстрым путём: в календарь попадает только счёт. */
export function simulateQuickFixtures(
  clubs: readonly Club[],
  fixtures: readonly Fixture[],
  rng: Rng,
): FixtureReport[] {
  const byId = new Map(clubs.map((club) => [club.id, club]));
  return fixtures.map((fixture) => {
    const home = byId.get(fixture.homeId);
    const away = byId.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне лиги`);
    }
    const report = simulateQuickMatch(matchSideOf(home), matchSideOf(away), rng);
    return { fixture: { ...fixture, result: report.result }, report };
  });
}
