/**
 * Переходы между дивизионами по итогам сезона: таблицы и плей-офф. Сам
 * плей-офф играется в календаре сезона, см. season/playoffs.ts.
 */
import type { Fixture, World } from '../model/types.ts';
import { moveClubs, relegationPairs } from '../world/world.ts';
import { isPlayoffFixture, knockoutWinner } from '../season/playoffs.ts';
import { divisionTable } from '../season/season.ts';
import type { DivisionMove, PlayoffMatch } from './summary.ts';

/** Сыгранный плей-офф сезона из календаря, в порядке матчей. */
export function playoffMatches(fixtures: readonly Fixture[]): PlayoffMatch[] {
  return fixtures.filter(isPlayoffFixture).flatMap((fixture): PlayoffMatch[] => {
    const winnerId = knockoutWinner(fixture);
    if (fixture.result === undefined || winnerId === undefined) {
      return [];
    }
    return [
      {
        divisionId: fixture.competitionId.slice(0, -'/playoff'.length),
        stage: fixture.round === 1 ? 'semi' : 'final',
        homeId: fixture.homeId,
        awayId: fixture.awayId,
        result: fixture.result,
        ...(fixture.penalties === undefined ? {} : { penalties: fixture.penalties }),
        winnerId,
      },
    ];
  });
}

/**
 * Переходы по таблицам и плей-офф: из верхнего дивизиона пары вылетают
 * последние, из нижнего поднимаются первые и победитель плей-офф.
 */
export function divisionMoves(
  world: World,
  fixtures: readonly Fixture[],
  playoffs: readonly PlayoffMatch[],
): DivisionMove[] {
  const moves: DivisionMove[] = [];
  for (const { upper, lower } of relegationPairs(world)) {
    const upperTable = divisionTable(world, fixtures, upper);
    const lowerTable = divisionTable(world, fixtures, lower);
    for (const row of upperTable.slice(upperTable.length - upper.relegate)) {
      moves.push({ clubId: row.clubId, fromDivisionId: upper.id, toDivisionId: lower.id, kind: 'relegated' });
    }
    for (const row of lowerTable.slice(0, lower.promote)) {
      moves.push({ clubId: row.clubId, fromDivisionId: lower.id, toDivisionId: upper.id, kind: 'promoted' });
    }
    const final = playoffs.find((match) => match.divisionId === lower.id && match.stage === 'final');
    if (final !== undefined) {
      moves.push({ clubId: final.winnerId, fromDivisionId: lower.id, toDivisionId: upper.id, kind: 'playoff' });
    }
  }
  return moves;
}

/** Мир с переставленными по переходам клубами. */
export function applyMoves(world: World, moves: readonly DivisionMove[]): World {
  let current = world;
  for (const { upper, lower } of relegationPairs(world)) {
    const up = moves.filter((move) => move.fromDivisionId === lower.id && move.toDivisionId === upper.id);
    const down = moves.filter((move) => move.fromDivisionId === upper.id && move.toDivisionId === lower.id);
    current = moveClubs(
      current,
      upper.id,
      lower.id,
      up.map((move) => move.clubId),
      down.map((move) => move.clubId),
    );
  }
  return current;
}
