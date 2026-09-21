/**
 * Таблица лиги. Тай-брейки в порядке применения: очки, разница мячей,
 * забитые мячи, победы, название клуба по алфавиту. Последний критерий
 * гарантирует однозначный порядок при полном равенстве.
 */
import type { ClubId, Fixture } from '../model/types.ts';

export const POINTS_PER_WIN = 3;
export const POINTS_PER_DRAW = 1;

export interface TableRow {
  readonly clubId: ClubId;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDifference: number;
  readonly points: number;
}

interface MutableRow {
  clubId: ClubId;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
}

/** Клубу нужны только идентификатор и название: таблица не зависит от состава. */
export interface TableEntrant {
  readonly id: ClubId;
  readonly name: string;
}

function emptyRow(club: TableEntrant): MutableRow {
  return {
    clubId: club.id,
    name: club.name,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
  };
}

function addMatch(row: MutableRow, scored: number, conceded: number): void {
  row.played += 1;
  row.goalsFor += scored;
  row.goalsAgainst += conceded;
  if (scored > conceded) {
    row.won += 1;
  } else if (scored === conceded) {
    row.drawn += 1;
  } else {
    row.lost += 1;
  }
}

/** Таблица по сыгранным матчам; матчи без результата игнорируются. */
export function computeTable(
  clubs: readonly TableEntrant[],
  fixtures: readonly Fixture[],
): TableRow[] {
  const rows = new Map<ClubId, MutableRow>();
  for (const club of clubs) {
    rows.set(club.id, emptyRow(club));
  }

  for (const fixture of fixtures) {
    if (fixture.result === undefined) {
      continue;
    }
    const home = rows.get(fixture.homeId);
    const away = rows.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне лиги`);
    }
    addMatch(home, fixture.result.homeGoals, fixture.result.awayGoals);
    addMatch(away, fixture.result.awayGoals, fixture.result.homeGoals);
  }

  const ranked = [...rows.values()].map((row) => ({
    row,
    points: row.won * POINTS_PER_WIN + row.drawn * POINTS_PER_DRAW,
    goalDifference: row.goalsFor - row.goalsAgainst,
  }));

  ranked.sort((a, b) => {
    if (a.points !== b.points) {
      return b.points - a.points;
    }
    if (a.goalDifference !== b.goalDifference) {
      return b.goalDifference - a.goalDifference;
    }
    if (a.row.goalsFor !== b.row.goalsFor) {
      return b.row.goalsFor - a.row.goalsFor;
    }
    if (a.row.won !== b.row.won) {
      return b.row.won - a.row.won;
    }
    return a.row.name < b.row.name ? -1 : 1;
  });

  return ranked.map(({ row, points, goalDifference }) => ({
    clubId: row.clubId,
    played: row.played,
    won: row.won,
    drawn: row.drawn,
    lost: row.lost,
    goalsFor: row.goalsFor,
    goalsAgainst: row.goalsAgainst,
    goalDifference,
    points,
  }));
}

/** Место клуба в таблице, начиная с 1. */
export function tablePosition(table: readonly TableRow[], clubId: ClubId): number {
  const index = table.findIndex((row) => row.clubId === clubId);
  if (index < 0) {
    throw new Error(`Клуб ${clubId} отсутствует в таблице`);
  }
  return index + 1;
}
