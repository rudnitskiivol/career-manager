/**
 * Травмы и дисквалификации между турами. Симметрично fitness.ts: та же лига,
 * те же отчёты о матчах, только источник — не минуты, а события ленты.
 * Заживление считается турами, а не календарными днями: настоящего дневного
 * тика в игре ещё нет (см. docs/plan.md, раздел 4, пункт 7).
 */
import type { Club, League, Player, PlayerId } from '../model/types.ts';
import type { MatchReport } from '../match/minutes.ts';

/** Сколько дней травмы снимает один сыгранный тур. */
export const INJURY_HEAL_PER_ROUND = 7;
/** Сколько жёлтых карточек за сезон превращаются в дисквалификацию. */
export const YELLOW_SUSPENSION_THRESHOLD = 5;
/** Туров дисквалификации за удаление. */
export const RED_CARD_SUSPENSION = 1;
/** Туров дисквалификации за набранные жёлтые карточки. */
export const YELLOW_SUSPENSION_MATCHES = 1;

interface RoundCards {
  readonly yellows: Map<PlayerId, number>;
  readonly reds: Set<PlayerId>;
  readonly injuries: Map<PlayerId, number>;
}

function collectCards(reports: readonly MatchReport[]): RoundCards {
  const yellows = new Map<PlayerId, number>();
  const reds = new Set<PlayerId>();
  const injuries = new Map<PlayerId, number>();
  for (const report of reports) {
    for (const event of report.events) {
      if (event.kind === 'yellow-card') {
        yellows.set(event.playerId, (yellows.get(event.playerId) ?? 0) + 1);
      } else if (event.kind === 'red-card') {
        reds.add(event.playerId);
      } else if (event.kind === 'injury') {
        injuries.set(event.playerId, event.daysOut ?? 0);
      }
    }
  }
  return { yellows, reds, injuries };
}

function nextPlayerHealth(player: Player, cards: RoundCards): Player {
  const servedSuspension = Math.max(player.suspendedMatches - 1, 0);
  const newYellowTotal = player.yellowCards + (cards.yellows.get(player.id) ?? 0);
  const crossedThreshold = newYellowTotal >= YELLOW_SUSPENSION_THRESHOLD;
  const yellowCards = crossedThreshold ? newYellowTotal - YELLOW_SUSPENSION_THRESHOLD : newYellowTotal;
  const banFromCards =
    (crossedThreshold ? YELLOW_SUSPENSION_MATCHES : 0) +
    (cards.reds.has(player.id) ? RED_CARD_SUSPENSION : 0);
  const suspendedMatches = servedSuspension + banFromCards;

  const freshInjury = cards.injuries.get(player.id);
  const injuryDaysLeft =
    freshInjury !== undefined ? freshInjury : Math.max(player.injuryDaysLeft - INJURY_HEAL_PER_ROUND, 0);

  if (
    yellowCards === player.yellowCards &&
    suspendedMatches === player.suspendedMatches &&
    injuryDaysLeft === player.injuryDaysLeft
  ) {
    return player;
  }
  return { ...player, yellowCards, suspendedMatches, injuryDaysLeft };
}

/** Лига с обновлёнными травмами и дисквалификациями; вход не меняется. */
export function applyRoundHealth(league: League, reports: readonly MatchReport[]): League {
  const cards = collectCards(reports);
  const clubs: Club[] = league.clubs.map((club) => ({
    ...club,
    squad: club.squad.map((player) => nextPlayerHealth(player, cards)),
  }));
  return { ...league, clubs };
}
