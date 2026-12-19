/**
 * Предматч: состояние своего клуба и соперника перед ближайшим матчем.
 * Сводка строится на день тура (`toMatchDay`), поэтому показывает ровно тех,
 * кто выйдет на поле: травмы к этому дню заживают, усталость уходит.
 * В ядре только данные — подписи собирает интерфейс.
 */
import { matchOutcome } from '../career/trust.ts';
import type { RoundOutcome } from '../career/trust.ts';
import type { Club, ClubId, Fixture, FormationId, PlayerId } from '../model/types.ts';
import type { TeamStrength } from '../match/strength.ts';
import { teamOverall, teamStrength } from '../match/strength.ts';
import { autoTactics, resolveLineup, withTactics } from '../tactics/lineup.ts';
import { lineupIntegrationPct } from '../chemistry/chemistry.ts';
import { tablePosition } from '../league/table.ts';
import { divisionOf } from '../world/world.ts';
import { toMatchDay } from './day.ts';
import type { PledgeStatus } from './pledges.ts';
import { pledgeStatuses } from './pledges.ts';
import type { SeasonState } from './season.ts';
import { divisionTable, nextFixtureFor } from './season.ts';
import { topScorers } from './stats.ts';

/** Фитнес ниже этого в стартовом составе — повод подумать о ротации. */
export const TIRED_FITNESS = 75;
/** Форма от этой величины — «в форме», от минус её — «без формы». */
export const FORM_NOTABLE = 3;
/** С какой прибавки силы автосостава предматч говорит, что состав не оптимален. */
export const AUTOPICK_HINT_GAIN = 1;
/** Сколько последних матчей показывает сводка. */
export const RECENT_MATCHES = 5;

export interface Absence {
  readonly playerId: PlayerId;
  readonly reason: 'injury' | 'suspension';
  /** Дней до выздоровления или матчей дисквалификации. */
  readonly value: number;
}

export interface PlayerNote {
  readonly playerId: PlayerId;
  readonly value: number;
}

export interface SideBriefing {
  readonly clubId: ClubId;
  readonly place: number;
  readonly points: number;
  /** Сыграно матчей лиги: до первого тура места ещё нет. */
  readonly played: number;
  /** Исходы последних матчей от давнего к недавнему. */
  readonly recent: readonly RoundOutcome[];
  readonly formation: FormationId;
  readonly strength: TeamStrength;
  /** Сыгранность стартового состава, проценты. */
  readonly chemistry: number;
  readonly absences: readonly Absence[];
  /** Уставшие в стартовом составе: значение — фитнес. */
  readonly tired: readonly PlayerNote[];
  /** Игроки в форме и без неё: значение — форма. */
  readonly inForm: readonly PlayerNote[];
  readonly outOfForm: readonly PlayerNote[];
  /** Лучший бомбардир клуба в сезоне: значение — голы. */
  readonly topScorer?: PlayerNote;
}

export interface MatchBriefing {
  readonly fixture: Fixture;
  /** Клуб игрока играет дома. */
  readonly home: boolean;
  readonly own: SideBriefing;
  readonly opponent: SideBriefing;
  /** Заявленные в составе, но недоступные к матчу: их место займут автоматически. */
  readonly replaced: readonly PlayerId[];
  /** На сколько пунктов силы автосостав лучше нынешнего; 0 — состав в порядке. */
  readonly autopickGain: number;
  /** Кого автосостав выпустил бы в основу вместо нынешних. */
  readonly wanted: readonly PlayerId[];
  /** Обещания места в составе: сколько стартов уже есть и сколько туров осталось. */
  readonly pledges: readonly PledgeStatus[];
  /** Обещанные, кого нет в стартовом составе этого матча. */
  readonly pledgesBenched: readonly PlayerId[];
}

function sideOf(state: SeasonState, club: Club): SideBriefing {
  // Место и очки — в своём дивизионе: в мире из нескольких стран общая
  // таблица всех клубов дала бы место среди сотен клубов и очки за кубки.
  const table = divisionTable(state.world, state.fixtures, divisionOf(state.world, club.id));
  const row = table.find((one) => one.clubId === club.id);
  const recent = state.fixtures
    .filter(
      (fixture) =>
        fixture.result !== undefined && (fixture.homeId === club.id || fixture.awayId === club.id),
    )
    .slice(-RECENT_MATCHES)
    .map((fixture) => matchOutcome(fixture, club.id) as RoundOutcome);
  const absences: Absence[] = club.squad.flatMap((player): Absence[] => {
    if (player.injuryDaysLeft > 0) {
      return [{ playerId: player.id, reason: 'injury', value: player.injuryDaysLeft }];
    }
    return player.suspendedMatches > 0
      ? [{ playerId: player.id, reason: 'suspension', value: player.suspendedMatches }]
      : [];
  });
  const lineup = resolveLineup(club);
  const available = club.squad.filter(
    (player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0,
  );
  const byForm = (sign: 1 | -1) =>
    available
      .filter((player) => player.form * sign >= FORM_NOTABLE)
      .sort((a, b) => (b.form - a.form) * sign || (a.id < b.id ? -1 : 1))
      .map((player) => ({ playerId: player.id, value: player.form }));
  const squadIds = new Set(club.squad.map((player) => player.id));
  const scorer = topScorers(
    state.playerStats.filter((one) => squadIds.has(one.playerId)),
    1,
  )[0];
  return {
    clubId: club.id,
    place: tablePosition(table, club.id),
    points: row?.points ?? 0,
    played: row?.played ?? 0,
    recent,
    formation: club.tactics.formation,
    chemistry: lineupIntegrationPct(lineup),
    strength: teamStrength(club),
    absences,
    tired: lineup
      .filter((player) => player.fitness < TIRED_FITNESS)
      .map((player) => ({ playerId: player.id, value: player.fitness })),
    inForm: byForm(1),
    outOfForm: byForm(-1),
    ...(scorer === undefined ? {} : { topScorer: { playerId: scorer.playerId, value: scorer.goals } }),
  };
}

/**
 * Подсказка «состав не оптимален»: насколько автосостав сильнее нынешнего и
 * кто из не вышедших в основу в нём играл бы (например, только что купленный).
 */
function autopickHint(own: Club, fielded: ReadonlySet<PlayerId>): Pick<MatchBriefing, 'autopickGain' | 'wanted'> {
  const auto = autoTactics(own.squad, own.tactics.formation);
  const gain = teamOverall(teamStrength(withTactics(own, auto))) - teamOverall(teamStrength(own));
  if (gain < AUTOPICK_HINT_GAIN) {
    return { autopickGain: 0, wanted: [] };
  }
  return { autopickGain: gain, wanted: auto.lineup.filter((id) => !fielded.has(id)) };
}

/** Сводка перед ближайшим матчем клуба игрока; сезон окончен — undefined. */
export function matchBriefing(state: SeasonState): MatchBriefing | undefined {
  const day = toMatchDay(state);
  const fixture = nextFixtureFor(day, day.managedClubId);
  if (fixture === undefined) {
    return undefined;
  }
  const home = fixture.homeId === day.managedClubId;
  const own = day.world.clubs.find((club) => club.id === day.managedClubId);
  const other = day.world.clubs.find((club) => club.id === (home ? fixture.awayId : fixture.homeId));
  if (own === undefined || other === undefined) {
    return undefined;
  }
  const fielded = new Set(resolveLineup(own).map((player) => player.id));
  return {
    fixture,
    home,
    own: sideOf(day, own),
    opponent: sideOf(day, other),
    replaced: own.tactics.lineup.filter((id) => !fielded.has(id)),
    ...autopickHint(own, fielded),
    pledges: pledgeStatuses(day),
    pledgesBenched: day.pledges.map((one) => one.playerId).filter((id) => !fielded.has(id)),
  };
}
