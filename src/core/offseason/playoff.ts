/**
 * Плей-офф и переходы между дивизионами по итогам сезона. Плей-офф играют
 * четыре клуба сразу за прямым повышением: полуфиналы 1–4 и 2–3 из этой
 * четвёрки и финал, всё по одному матчу на поле посеянного выше. Ничья
 * решается серией пенальти, как в кубке.
 */
import type { Club, ClubId, World } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import { matchSideOf, simulateClubMatch } from '../match/minutes.ts';
import { simulateQuickMatch } from '../match/quick.ts';
import { keeperOf, shootout } from '../season/cup.ts';
import type { Fixture } from '../model/types.ts';
import { allDivisions, moveClubs, PLAYOFF_PLACES, relegationPairs } from '../world/world.ts';
import { divisionTable } from '../season/season.ts';
import type { DivisionMove, PlayoffMatch, PlayoffStage } from './summary.ts';

function playTie(
  world: World,
  divisionId: string,
  stage: PlayoffStage,
  homeId: ClubId,
  awayId: ClubId,
  managedClubId: ClubId,
  rng: Rng,
): PlayoffMatch {
  const clubs = new Map(world.clubs.map((club) => [club.id, club]));
  const home = clubs.get(homeId) as Club;
  const away = clubs.get(awayId) as Club;
  // Свой плей-офф — поминутно, как и весь турнир клуба игрока.
  const own = homeId === managedClubId || awayId === managedClubId;
  const report = own
    ? simulateClubMatch(home, away, rng)
    : simulateQuickMatch(matchSideOf(home), matchSideOf(away), rng);
  const { homeGoals, awayGoals } = report.result;
  const penalties = homeGoals === awayGoals ? shootout(keeperOf(home), keeperOf(away), rng) : undefined;
  const homeWins = homeGoals > awayGoals || (penalties !== undefined && penalties.home > penalties.away);
  return {
    divisionId,
    stage,
    homeId,
    awayId,
    result: report.result,
    ...(penalties === undefined ? {} : { penalties }),
    winnerId: homeWins ? homeId : awayId,
  };
}

/** Плей-офф всех дивизионов, где он есть, в порядке пирамиды. */
export function playPlayoffs(
  world: World,
  fixtures: readonly Fixture[],
  managedClubId: ClubId,
  rng: Rng,
): PlayoffMatch[] {
  const matches: PlayoffMatch[] = [];
  for (const division of allDivisions(world)) {
    if (!division.playoff) {
      continue;
    }
    const seeds = divisionTable(world, fixtures, division)
      .slice(division.promote, division.promote + PLAYOFF_PLACES)
      .map((row) => row.clubId);
    const [first, second, third, fourth] = seeds as [ClubId, ClubId, ClubId, ClubId];
    const semiA = playTie(world, division.id, 'semi', first, fourth, managedClubId, rng);
    const semiB = playTie(world, division.id, 'semi', second, third, managedClubId, rng);
    // В финале хозяин — посеянный выше, то есть победитель полуфинала с первым номером.
    const homeFirst = seeds.indexOf(semiA.winnerId) < seeds.indexOf(semiB.winnerId);
    const final = homeFirst
      ? playTie(world, division.id, 'final', semiA.winnerId, semiB.winnerId, managedClubId, rng)
      : playTie(world, division.id, 'final', semiB.winnerId, semiA.winnerId, managedClubId, rng);
    matches.push(semiA, semiB, final);
  }
  return matches;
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
