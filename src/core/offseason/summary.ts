/**
 * Итоги сезона: чемпион, награды, ушедшие игроки и движение репутации.
 * Сводка считается по состоянию до межсезонья и остаётся в истории карьеры,
 * поэтому имена игроков сохраняются строкой: сам игрок мог уже уйти.
 */
import type { BoardGoal } from '../career/goals.ts';
import type { ClubId, CompetitionId, League, MatchResult, PlayerId } from '../model/types.ts';
import type { PenaltyScore } from '../season/cup.ts';
import type { TableRow } from '../league/table.ts';
import type { PlayerSeasonStats } from '../season/stats.ts';
import { topScorers } from '../season/stats.ts';

/** Сколько клубов сверху и снизу таблицы меняют репутацию. */
export const REPUTATION_MOVERS = 3;

export const DEPARTURE_REASONS = ['retired', 'released', 'free-transfer'] as const;

export type DepartureReason = (typeof DEPARTURE_REASONS)[number];

export interface Departure {
  readonly playerId: PlayerId;
  readonly playerName: string;
  readonly clubId: ClubId;
  readonly age: number;
  readonly reason: DepartureReason;
}

export interface AwardEntry {
  readonly playerId: PlayerId;
  readonly playerName: string;
  readonly clubId: ClubId;
  /** Голы для бомбардира, сила для лучшего игрока. */
  readonly value: number;
}

/** Как клуб сменил дивизион: напрямую вверх, через плей-офф или вниз. */
export const DIVISION_MOVE_KINDS = ['promoted', 'playoff', 'relegated'] as const;

export type DivisionMoveKind = (typeof DIVISION_MOVE_KINDS)[number];

export interface DivisionMove {
  readonly clubId: ClubId;
  readonly fromDivisionId: CompetitionId;
  readonly toDivisionId: CompetitionId;
  readonly kind: DivisionMoveKind;
}

export const PLAYOFF_STAGES = ['semi', 'final'] as const;

export type PlayoffStage = (typeof PLAYOFF_STAGES)[number];

/** Матч плей-офф за последнюю путёвку наверх. */
export interface PlayoffMatch {
  readonly divisionId: CompetitionId;
  readonly stage: PlayoffStage;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly result: MatchResult;
  readonly penalties?: PenaltyScore;
  readonly winnerId: ClubId;
}

/** Как изменился игрок клуба тренера за межсезонье. */
export interface GrowthEntry {
  readonly playerId: PlayerId;
  readonly playerName: string;
  /** Возраст после межсезонья. */
  readonly age: number;
  readonly before: number;
  readonly after: number;
}

export interface SeasonSummary {
  readonly seasonNo: number;
  readonly championClubId: ClubId;
  readonly championPoints: number;
  readonly managedClubId: ClubId;
  /** Место управляемого клуба, начиная с 1. */
  readonly managedPlace: number;
  /** Отсутствует, если за сезон не забито ни одного мяча. */
  readonly topScorer?: AwardEntry;
  readonly bestPlayer?: AwardEntry;
  readonly departures: readonly Departure[];
  /** Клубы, прибавившие репутацию по итогам сезона. */
  readonly reputationUp: readonly ClubId[];
  readonly reputationDown: readonly ClubId[];
  /** Сколько молодых игроков лига набрала взамен ушедших. */
  readonly recruits: number;
  /** Обладатель кубка; отсутствует, если кубок не разыгран (сейв до кубка). */
  readonly cupWinnerId?: ClubId;
  /** Переходы между дивизионами по итогам сезона. */
  readonly moves: readonly DivisionMove[];
  /** Матчи плей-офф всех дивизионов в порядке игры. */
  readonly playoffs: readonly PlayoffMatch[];
  /** Рост и спад игроков клуба тренера за межсезонье; нет в сейвах до итерации 30. */
  readonly growth?: readonly GrowthEntry[];
  /** Дополнительные задачи совета и их итог; нет в сейвах до итерации 34. */
  readonly goals?: readonly GoalResult[];
}

/** Задача совета по итогам сезона. */
export interface GoalResult {
  readonly goal: BoardGoal;
  readonly met: boolean;
}

/**
 * Сила игроков клуба до и после межсезонья: только оставшиеся. Сортировка —
 * от лучшего роста к худшему спаду, при равенстве по имени.
 */
export function growthOf(before: League, after: League, clubId: ClubId): GrowthEntry[] {
  const was = new Map(
    (before.clubs.find((club) => club.id === clubId)?.squad ?? []).map((player) => [player.id, player.overall] as const),
  );
  const now = after.clubs.find((club) => club.id === clubId)?.squad ?? [];
  return now
    .flatMap((player) => {
      const old = was.get(player.id);
      return old === undefined
        ? []
        : [{ playerId: player.id, playerName: player.name, age: player.age, before: old, after: player.overall }];
    })
    .sort((a, b) => b.after - b.before - (a.after - a.before) || a.playerName.localeCompare(b.playerName));
}

function nameOf(league: League, playerId: PlayerId): string {
  for (const club of league.clubs) {
    for (const player of club.squad) {
      if (player.id === playerId) {
        return player.name;
      }
    }
  }
  return playerId;
}

/** Лучший бомбардир лиги. */
export function topScorerAward(
  league: League,
  stats: readonly PlayerSeasonStats[],
): AwardEntry | undefined {
  const best = topScorers(stats, 1)[0];
  if (best === undefined) {
    return undefined;
  }
  return {
    playerId: best.playerId,
    playerName: nameOf(league, best.playerId),
    clubId: best.clubId,
    value: best.goals,
  };
}

/** Сильнейший игрок среди клубов `league`; при равенстве силы берётся меньший id. */
export function bestPlayerAward(league: Pick<League, 'clubs'>): AwardEntry | undefined {
  let best: AwardEntry | undefined;
  for (const club of league.clubs) {
    for (const player of club.squad) {
      if (
        best === undefined ||
        player.overall > best.value ||
        (player.overall === best.value && player.id < best.playerId)
      ) {
        best = {
          playerId: player.id,
          playerName: player.name,
          clubId: club.id,
          value: player.overall,
        };
      }
    }
  }
  return best;
}

/** Клубы верхней и нижней части таблицы: им меняется репутация. */
export function reputationMovers(table: readonly TableRow[]): {
  readonly up: ClubId[];
  readonly down: ClubId[];
} {
  const ids = table.map((row) => row.clubId);
  return {
    up: ids.slice(0, REPUTATION_MOVERS),
    down: ids.slice(-REPUTATION_MOVERS),
  };
}
