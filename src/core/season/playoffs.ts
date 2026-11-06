/**
 * Плей-офф за последнюю путёвку наверх как матчи календаря. Четыре клуба сразу
 * за прямым повышением: полуфиналы 1–4 и 2–3 в предпоследнюю субботу сезона,
 * финал в последнюю, всё по одному матчу на поле посеянного выше. Пары
 * появляются в календаре, когда дивизион доиграл свои туры, финал — когда
 * сыграны оба полуфинала. Ничья решается серией пенальти.
 */
import type { ClubId, CompetitionId, Division, Fixture, World } from '../model/types.ts';
import { computeTable } from '../league/table.ts';
import { allDivisions, divisionClubs, PLAYOFF_PLACES } from '../world/world.ts';
import { playoffDates } from './calendar.ts';
import type { LetterDraft } from './mail.ts';

/** Турнир плей-офф дивизиона: отдельный от его тура, но «свой» для его клубов. */
export function playoffCompetitionId(divisionId: CompetitionId): CompetitionId {
  return `${divisionId}/playoff`;
}

export function isPlayoffFixture(fixture: Fixture): boolean {
  return fixture.competitionId.endsWith('/playoff');
}

/** Победитель сыгранного матча на выбывание; не сыгран — undefined. */
export function knockoutWinner(fixture: Fixture): ClubId | undefined {
  const result = fixture.result;
  if (result === undefined) {
    return undefined;
  }
  const penalties = fixture.penalties;
  const homeWins =
    result.homeGoals > result.awayGoals ||
    (result.homeGoals === result.awayGoals && penalties !== undefined && penalties.home > penalties.away);
  return homeWins ? fixture.homeId : fixture.awayId;
}

/** Посев плей-офф: места сразу за прямым повышением, лучший — первым. */
export function playoffSeeds(world: World, fixtures: readonly Fixture[], division: Division): ClubId[] {
  const own = fixtures.filter((fixture) => fixture.competitionId === division.id);
  return computeTable(divisionClubs(world, division), own)
    .slice(division.promote, division.promote + PLAYOFF_PLACES)
    .map((row) => row.clubId);
}

function tie(competitionId: CompetitionId, round: number, date: number, homeId: ClubId, awayId: ClubId): Fixture {
  return { id: `${competitionId}-${round}-${homeId}-${awayId}`, competitionId, round, date, homeId, awayId };
}

/**
 * Пары плей-офф, которые пора добавить в календарь: полуфиналы — когда
 * дивизион доиграл туры, финал — когда сыграны полуфиналы.
 */
export function newPlayoffFixtures(world: World, fixtures: readonly Fixture[], seasonNo: number): Fixture[] {
  const dates = playoffDates(seasonNo);
  const added: Fixture[] = [];
  for (const division of allDivisions(world)) {
    if (!division.playoff) {
      continue;
    }
    const id = playoffCompetitionId(division.id);
    const league = fixtures.filter((fixture) => fixture.competitionId === division.id);
    if (league.length === 0 || league.some((fixture) => fixture.result === undefined)) {
      continue;
    }
    const played = fixtures.filter((fixture) => fixture.competitionId === id);
    const seeds = playoffSeeds(world, fixtures, division);
    if (played.length === 0) {
      const [first, second, third, fourth] = seeds as [ClubId, ClubId, ClubId, ClubId];
      added.push(tie(id, 1, dates.semi, first, fourth), tie(id, 1, dates.semi, second, third));
      continue;
    }
    const semis = played.filter((fixture) => fixture.round === 1);
    if (played.some((fixture) => fixture.round === 2) || semis.some((fixture) => fixture.result === undefined)) {
      continue;
    }
    const [a, b] = semis.map((fixture) => knockoutWinner(fixture) as ClubId) as [ClubId, ClubId];
    // Хозяин финала — посеянный выше.
    const [home, away] = seeds.indexOf(a) < seeds.indexOf(b) ? [a, b] : [b, a];
    added.push(tie(id, 2, dates.final, home, away));
  }
  return added;
}

/**
 * Письма о плей-офф клуба игрока: новая пара (value — раунд: 1 полуфинал,
 * 2 финал) и итог сыгранного матча (value 1 — прошёл, 0 — выбыл).
 */
export function playoffLetters(
  before: readonly Fixture[],
  after: readonly Fixture[],
  clubId: ClubId,
  day: number,
): LetterDraft[] {
  const own = after.filter(
    (fixture) => isPlayoffFixture(fixture) && (fixture.homeId === clubId || fixture.awayId === clubId),
  );
  if (own.length === 0) {
    return [];
  }
  const known = new Map(before.filter(isPlayoffFixture).map((fixture) => [fixture.id, fixture]));
  const drafts: LetterDraft[] = [];
  for (const fixture of own) {
    const opponent = fixture.homeId === clubId ? fixture.awayId : fixture.homeId;
    const previous = known.get(fixture.id);
    if (previous === undefined) {
      drafts.push({ day, kind: 'playoff-draw', fixtureId: fixture.id, clubId: opponent, value: fixture.round });
    }
    if (fixture.result !== undefined && previous?.result === undefined) {
      drafts.push({
        day,
        kind: 'playoff-result',
        fixtureId: fixture.id,
        clubId: opponent,
        value: knockoutWinner(fixture) === clubId ? 1 : 0,
      });
    }
  }
  return drafts;
}
