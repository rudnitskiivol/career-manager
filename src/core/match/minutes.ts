/**
 * Симуляция матча, шаг B: 90 минут, удары и голы с конкретными исполнителями.
 * Ожидаемые голы берутся из шага A, поэтому результативность лиги не съезжает:
 * шанс удара в минуту = xG × SHOTS_PER_GOAL / 90, реализация — около 1 / SHOTS_PER_GOAL.
 * Вероятности в десятитысячных долях, чтобы обойтись целыми числами.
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
} from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { LINEUP_POSITIONS, lineupStrength, selectLineup } from './strength.ts';
import { expectedGoals } from './simulate.ts';

export const MINUTES_PER_MATCH = 90;
/** Ударов на гол: задаёт и число ударов в матче, и базовую реализацию. */
export const SHOTS_PER_GOAL = 9;
const BASE_CONVERSION = Math.trunc(10_000 / SHOTS_PER_GOAL);
/** Пункт превосходства бьющего над вратарём меняет реализацию на столько долей. */
const FINISH_EDGE = 6;
const MIN_CONVERSION = 400;
const MAX_CONVERSION = 2500;
/** Доля голов, у которых есть автор передачи. */
const ASSIST_CHANCE = 7000;

/** Кто бьёт: веса слотов LINEUP_POSITIONS, в сумме 100. */
const SHOT_WEIGHTS: readonly number[] = [0, 3, 3, 2, 2, 3, 9, 9, 19, 19, 31];
/** Кто отдаёт: веса тех же слотов. */
const ASSIST_WEIGHTS: readonly number[] = [0, 2, 2, 6, 6, 8, 14, 14, 16, 16, 16];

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
  /** Статистика стартовых одиннадцати обеих команд. */
  readonly players: readonly PlayerMatchStats[];
  readonly homeShots: number;
  readonly awayShots: number;
  /** Владение хозяев в процентах; у гостей — остаток до 100. */
  readonly homePossession: number;
}

interface Side {
  readonly clubId: ClubId;
  readonly lineup: readonly Player[];
  readonly shotChance: number;
  readonly shotCumulative: readonly number[];
  readonly assistCumulative: readonly number[];
  readonly shots: number[];
  readonly goals: number[];
  readonly assists: number[];
}

function cumulative(
  lineup: readonly Player[],
  weights: readonly number[],
  skill: (player: Player) => number,
): number[] {
  const result: number[] = [];
  let total = 0;
  for (let i = 0; i < lineup.length; i += 1) {
    total += (weights[i] as number) * skill(lineup[i] as Player);
    result.push(total);
  }
  return result;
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

function makeSide(clubId: ClubId, lineup: readonly Player[], xg100: number): Side {
  if (lineup.length !== LINEUP_POSITIONS.length) {
    throw new Error('Поминутная симуляция считается по составу из 11 игроков');
  }
  return {
    clubId,
    lineup,
    shotChance: Math.trunc((xg100 * SHOTS_PER_GOAL * 100) / MINUTES_PER_MATCH),
    shotCumulative: cumulative(lineup, SHOT_WEIGHTS, (player) => player.attributes.shooting),
    assistCumulative: cumulative(lineup, ASSIST_WEIGHTS, (player) => player.attributes.passing),
    shots: new Array<number>(lineup.length).fill(0),
    goals: new Array<number>(lineup.length).fill(0),
    assists: new Array<number>(lineup.length).fill(0),
  };
}

function statsOf(side: Side): PlayerMatchStats[] {
  return side.lineup.map((player, index) => ({
    playerId: player.id,
    clubId: side.clubId,
    minutes: MINUTES_PER_MATCH,
    shots: side.shots[index] as number,
    goals: side.goals[index] as number,
    assists: side.assists[index] as number,
  }));
}

/**
 * Лента матча по стартовым составам. Внутри минуты сначала разыгрывается атака
 * хозяев, затем гостей: порядок фиксирован, иначе результат зависел бы от вызова.
 */
export function simulateMatchMinutes(
  homeId: ClubId,
  homeLineup: readonly Player[],
  awayId: ClubId,
  awayLineup: readonly Player[],
  rng: Rng,
): MatchReport {
  const homeStrength = lineupStrength(homeLineup);
  const awayStrength = lineupStrength(awayLineup);
  const xg = expectedGoals(homeStrength, awayStrength);
  const home = makeSide(homeId, homeLineup, xg.home100);
  const away = makeSide(awayId, awayLineup, xg.away100);
  const events: MatchEvent[] = [];
  let homeGoals = 0;
  let awayGoals = 0;

  const attack = (side: Side, opponent: Side, minute: number, isHome: boolean): void => {
    if (rng.nextInt(1, 10_000) > side.shotChance) {
      return;
    }
    const shooterSlot = pickSlot(rng, side.shotCumulative);
    const shooter = side.lineup[shooterSlot] as Player;
    side.shots[shooterSlot] = (side.shots[shooterSlot] as number) + 1;

    const keeper = opponent.lineup[0] as Player;
    const conversion = clampInt(
      BASE_CONVERSION +
        (shooter.attributes.shooting - keeper.attributes.goalkeeping) * FINISH_EDGE,
      MIN_CONVERSION,
      MAX_CONVERSION,
    );
    if (rng.nextInt(1, 10_000) > conversion) {
      return;
    }

    side.goals[shooterSlot] = (side.goals[shooterSlot] as number) + 1;
    if (isHome) {
      homeGoals += 1;
    } else {
      awayGoals += 1;
    }

    let assistId: PlayerId | undefined;
    if (rng.nextInt(1, 10_000) <= ASSIST_CHANCE) {
      let assistSlot = pickSlot(rng, side.assistCumulative);
      if (assistSlot === shooterSlot) {
        assistSlot = pickSlot(rng, side.assistCumulative);
      }
      if (assistSlot !== shooterSlot) {
        side.assists[assistSlot] = (side.assists[assistSlot] as number) + 1;
        assistId = (side.lineup[assistSlot] as Player).id;
      }
    }

    events.push({
      minute,
      kind: 'goal',
      clubId: side.clubId,
      playerId: shooter.id,
      ...(assistId === undefined ? {} : { assistId }),
      homeGoals,
      awayGoals,
    });
  };

  for (let minute = 1; minute <= MINUTES_PER_MATCH; minute += 1) {
    attack(home, away, minute, true);
    attack(away, home, minute, false);
  }

  const midfieldTotal = homeStrength.midfield + awayStrength.midfield;
  return {
    result: { homeGoals, awayGoals },
    events,
    players: [...statsOf(home), ...statsOf(away)],
    homeShots: home.shots.reduce((sum, value) => sum + value, 0),
    awayShots: away.shots.reduce((sum, value) => sum + value, 0),
    homePossession: Math.trunc((homeStrength.midfield * 100) / midfieldTotal),
  };
}

/** Лента матча двух клубов по сильнейшим доступным составам. */
export function simulateClubMatch(home: Club, away: Club, rng: Rng): MatchReport {
  return simulateMatchMinutes(home.id, selectLineup(home), away.id, selectLineup(away), rng);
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
  const lineups = new Map<ClubId, readonly Player[]>(
    clubs.map((club) => [club.id, selectLineup(club)]),
  );
  return fixtures.map((fixture) => {
    const home = lineups.get(fixture.homeId);
    const away = lineups.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне лиги`);
    }
    const report = simulateMatchMinutes(fixture.homeId, home, fixture.awayId, away, rng);
    return {
      fixture: { ...fixture, result: report.result, events: report.events },
      report,
    };
  });
}
