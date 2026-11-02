/**
 * Календарь страны из трёх дивизионов и двух кубков: клуб не играет дважды в
 * один день и в соседние дни, кубок лиги — для двух верхних дивизионов по
 * вторникам, плей-офф — в две последние субботы сезона.
 */
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { ClubId } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { TUESDAY, WEDNESDAY, calendarDate, weekday } from '../time/date.ts';
import { pyramidDataset, pyramidWorld, secondTierClub } from '../world/testing.ts';
import { leagueCupEntrants, playoffDates } from './calendar.ts';
import type { CupState } from './cup.ts';
import { cupRoundDates } from './cup.ts';
import { playSeason } from './day.ts';
import { isPlayoffFixture, knockoutWinner, playoffCompetitionId } from './playoffs.ts';
import type { SeasonState } from './season.ts';
import { clubCup, createSeason } from './season.ts';

const world = pyramidWorld(11);
const seasons: SeasonState[] = [];
let current = createSeason(world, 11, secondTierClub(world));
// Четыре сезона: четвёртый начинается в среду — на этом ловилась ошибка дат.
for (let year = 0; year < 4; year += 1) {
  const finished = playSeason(current);
  seasons.push(finished);
  current = runOffseason(finished, pyramidDataset);
}

/** Все игровые дни каждого клуба за сезон: лига, плей-офф и оба кубка. */
function matchDays(season: SeasonState): Map<ClubId, number[]> {
  const days = new Map<ClubId, number[]>();
  const add = (clubId: ClubId, day: number) => days.set(clubId, [...(days.get(clubId) ?? []), day]);
  for (const fixture of season.fixtures) {
    add(fixture.homeId, fixture.date);
    add(fixture.awayId, fixture.date);
  }
  for (const tie of season.cups.flatMap((cup) => cup.ties)) {
    add(tie.homeId, tie.date);
    add(tie.awayId, tie.date);
  }
  return days;
}

describe('календарь пирамиды', () => {
  it('ни один клуб не играет дважды в один день и в соседние дни', () => {
    for (const season of seasons) {
      for (const [clubId, days] of matchDays(season)) {
        const sorted = [...days].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i += 1) {
          expect((sorted[i] as number) - (sorted[i - 1] as number), `${clubId}, сезон ${season.seasonNo}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('все матчи всех турниров сыграны, кубки разыграны', () => {
    for (const season of seasons) {
      expect(season.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
      expect(clubCup(season, 'cup')?.winnerId).toBeDefined();
      expect(clubCup(season, 'league-cup')?.winnerId).toBeDefined();
    }
  });
});

describe('кубок лиги', () => {
  const season = seasons[0] as SeasonState;
  const cup = clubCup(season, 'league-cup') as CupState;

  it('тянут клубы двух верхних дивизионов', () => {
    const entrants = leagueCupEntrants(season.world.countries[0]!);
    const divisions = season.world.countries[0]!.divisions;
    expect(entrants).toEqual([...divisions[0]!.clubIds, ...divisions[1]!.clubIds]);
    expect(cup.entrants).toBe(40);
    const third = new Set(divisions[2]!.clubIds);
    expect(cup.ties.some((tie) => third.has(tie.homeId) || third.has(tie.awayId))).toBe(false);
  });

  it('по вторникам, финал в феврале; кубок страны по средам', () => {
    expect(cup.ties.every((tie) => weekday(tie.date) === TUESDAY)).toBe(true);
    const final = cup.ties[cup.ties.length - 1]!;
    expect(calendarDate(final.date).month).toBe(2);
    expect(clubCup(season, 'cup')!.ties.every((tie) => weekday(tie.date) === WEDNESDAY)).toBe(true);
    expect(cup.ties.every((tie) => tie.id.startsWith('lcup-'))).toBe(true);
  });

  it('за 30 сезонов раунды кубка лиги идут по порядку и не соседствуют со средами кубка', () => {
    for (let seasonNo = 1; seasonNo <= 30; seasonNo += 1) {
      const league = cupRoundDates(7, seasonNo, 'league-cup');
      const cup = new Set(cupRoundDates(7, seasonNo, 'cup'));
      for (let i = 1; i < league.length; i += 1) {
        expect(league[i]! - league[i - 1]!, `сезон ${seasonNo}`).toBeGreaterThan(1);
      }
      expect(league.some((day) => cup.has(day - 1) || cup.has(day + 1) || cup.has(day))).toBe(false);
    }
  });

  it('у страны из одного дивизиона кубка лиги нет', () => {
    const single = createSeason(generateLeague(parseLeagueDataset(datasetJson), 4), 4);
    expect(clubCup(single, 'league-cup')).toBeUndefined();
    expect(single.cups).toHaveLength(1);
  });
});

describe('плей-офф в календаре', () => {
  it('полуфиналы в предпоследнюю субботу, финал в последнюю; туры дивизиона — раньше', () => {
    for (const season of seasons) {
      const dates = playoffDates(season.seasonNo);
      for (const divisionId of ['d2', 'd3']) {
        const playoff = season.fixtures.filter((fixture) => fixture.competitionId === playoffCompetitionId(divisionId));
        expect(playoff.map((fixture) => fixture.round)).toEqual([1, 1, 2]);
        expect(playoff.map((fixture) => fixture.date)).toEqual([dates.semi, dates.semi, dates.final]);
        const lastRound = Math.max(
          ...season.fixtures.filter((fixture) => fixture.competitionId === divisionId).map((fixture) => fixture.date),
        );
        expect(lastRound).toBeLessThan(dates.semi);
      }
    }
  });

  it('финалисты — победители полуфиналов, пенальти только после ничьей', () => {
    for (const season of seasons) {
      for (const divisionId of ['d2', 'd3']) {
        const playoff = season.fixtures.filter((fixture) => fixture.competitionId === playoffCompetitionId(divisionId));
        const winners = playoff.slice(0, 2).map((fixture) => knockoutWinner(fixture));
        const final = playoff[2]!;
        expect(new Set([final.homeId, final.awayId])).toEqual(new Set(winners));
      }
      for (const fixture of season.fixtures.filter(isPlayoffFixture)) {
        const drawn = fixture.result!.homeGoals === fixture.result!.awayGoals;
        expect(fixture.penalties !== undefined).toBe(drawn);
      }
    }
  });

  it('о плей-офф клуба игрока приходят письма: пара и итог', () => {
    for (const season of seasons) {
      const own = season.fixtures.filter(
        (fixture) => isPlayoffFixture(fixture) && (fixture.homeId === season.managedClubId || fixture.awayId === season.managedClubId),
      );
      const ids = new Set(own.map((fixture) => fixture.id));
      const letters = season.mail.letters.filter((letter) => letter.fixtureId !== undefined && ids.has(letter.fixtureId));
      expect(letters.filter((letter) => letter.kind === 'playoff-draw')).toHaveLength(own.length);
      expect(letters.filter((letter) => letter.kind === 'playoff-result')).toHaveLength(own.length);
    }
  });
});
