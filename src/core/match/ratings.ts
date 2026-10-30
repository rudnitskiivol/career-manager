/**
 * Оценки игроков за матч. Считаются после финального свистка из отчёта, а не
 * внутри движка: поток PRNG и калибровка голов не меняются, живой и быстрый
 * матч оцениваются одинаково. Оценка — целое в десятых долях: 64 — это «6,4»,
 * обычный матч без заметных действий.
 */
import type { ClubId, MatchEvent, Player, PlayerId, Position } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import type { MatchReport } from './minutes.ts';

export const RATING_BASE = 64;
export const RATING_MIN = 30;
export const RATING_MAX = 100;

const RESULT_BONUS = 5;
const GOAL_BONUS = 10;
const ASSIST_BONUS = 6;
/** Удар засчитывается в оценку, но не больше SHOTS_COUNTED раз. */
const SHOT_BONUS = 1;
const SHOTS_COUNTED = 3;
const YELLOW_PENALTY = 3;
const RED_PENALTY = 20;
/** Меньше стольких минут — оценка тянется к базе пропорционально времени. */
const FULL_IMPACT_MINUTES = 30;
/** «Сухой» матч засчитывается тем, кто провёл на поле не меньше стольких минут. */
const CLEAN_SHEET_MINUTES = 60;

/** Бонус за «сухой» матч и штраф за каждый пропущенный сверх первого. */
const DEFENSIVE: Partial<Record<Position, { readonly clean: number; readonly conceded: number }>> = {
  GK: { clean: 10, conceded: 3 },
  CB: { clean: 5, conceded: 2 },
  LB: { clean: 5, conceded: 2 },
  RB: { clean: 5, conceded: 2 },
  DM: { clean: 3, conceded: 1 },
};

export interface PlayerRating {
  readonly playerId: PlayerId;
  readonly clubId: ClubId;
  readonly minutes: number;
  readonly goals: number;
  readonly assists: number;
  /** Оценка в десятых долях, RATING_MIN..RATING_MAX. */
  readonly rating: number;
}

function cards(events: readonly MatchEvent[]): { yellows: Map<PlayerId, number>; reds: Set<PlayerId> } {
  const yellows = new Map<PlayerId, number>();
  const reds = new Set<PlayerId>();
  for (const event of events) {
    if (event.kind === 'yellow-card') {
      yellows.set(event.playerId, (yellows.get(event.playerId) ?? 0) + 1);
    } else if (event.kind === 'red-card') {
      reds.add(event.playerId);
    }
  }
  return { yellows, reds };
}

/**
 * Оценки всех сыгравших в матче. `positionOf` — основная позиция игрока: по ней
 * решается, отвечает ли он за пропущенные. Неизвестный игрок считается полевым.
 */
export function matchRatings(
  report: MatchReport,
  homeId: ClubId,
  positionOf: (playerId: PlayerId) => Position | undefined,
): PlayerRating[] {
  const { yellows, reds } = cards(report.events);
  const { homeGoals, awayGoals } = report.result;
  return report.players.map((row) => {
    const home = row.clubId === homeId;
    const scored = home ? homeGoals : awayGoals;
    const conceded = home ? awayGoals : homeGoals;
    const outcome = Math.sign(scored - conceded) * RESULT_BONUS;
    const position = positionOf(row.playerId);
    const defence = position === undefined ? undefined : DEFENSIVE[position];
    let defensive = 0;
    if (defence !== undefined && row.minutes >= CLEAN_SHEET_MINUTES) {
      defensive =
        conceded === 0 ? defence.clean : -defence.conceded * Math.max(conceded - 1, 0);
    }
    const yellowCount = yellows.get(row.playerId) ?? 0;
    const raw =
      outcome +
      row.goals * GOAL_BONUS +
      row.assists * ASSIST_BONUS +
      Math.min(row.shots, SHOTS_COUNTED) * SHOT_BONUS +
      defensive -
      (reds.has(row.playerId) ? RED_PENALTY : yellowCount * YELLOW_PENALTY);
    const scaled =
      row.minutes >= FULL_IMPACT_MINUTES ? raw : Math.trunc((raw * row.minutes) / FULL_IMPACT_MINUTES);
    return {
      playerId: row.playerId,
      clubId: row.clubId,
      minutes: row.minutes,
      goals: row.goals,
      assists: row.assists,
      rating: clampInt(RATING_BASE + scaled, RATING_MIN, RATING_MAX),
    };
  });
}

/** Игрок матча: лучшая оценка, затем голы, передачи, минуты, id. */
export function playerOfMatch(ratings: readonly PlayerRating[]): PlayerRating | undefined {
  let best: PlayerRating | undefined;
  for (const one of ratings) {
    if (
      best === undefined ||
      one.rating > best.rating ||
      (one.rating === best.rating &&
        (one.goals > best.goals ||
          (one.goals === best.goals &&
            (one.assists > best.assists ||
              (one.assists === best.assists &&
                (one.minutes > best.minutes ||
                  (one.minutes === best.minutes && one.playerId < best.playerId)))))))
    ) {
      best = one;
    }
  }
  return best;
}

/** Позиции всех игроков составов: для `matchRatings`. */
export function positionsOf(squads: readonly (readonly Player[])[]): Map<PlayerId, Position> {
  return new Map(squads.flatMap((squad) => squad.map((player) => [player.id, player.position] as const)));
}
