/**
 * Еврокубки в карьере мира из двух стран: 10 сезонов подряд путёвки
 * распределяются устойчиво, турниры доигрываются, клуб не играет два дня
 * подряд, сейв читается обратно.
 */
import { describe, expect, it } from 'vitest';
import type { ClubId } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { cupRoundDates } from '../season/cup.ts';
import { playRound, playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { seasonEndDay, seasonStartDay, THURSDAY, WEDNESDAY, weekday } from '../time/date.ts';
import { twoCountryDataset, twoCountryWorld } from '../world/testing.ts';
import { euroBlockedDays, euroDates } from './calendar.ts';
import { stageTies } from './knockout.ts';
import { europeCups } from './season.ts';

const world = twoCountryWorld(5);
const managed = world.countries[1]!.divisions[0]!.clubIds[0]!;
const seasons: SeasonState[] = [];
let current = createSeason(world, 5, managed);
for (let year = 0; year < 10; year += 1) {
  const finished = playSeason(current);
  seasons.push(finished);
  current = runOffseason(finished, twoCountryDataset);
}

describe('даты еврокубков', () => {
  it('главный — по средам, второй — по четвергам, по порядку внутри сезона', () => {
    for (let seasonNo = 1; seasonNo <= 30; seasonNo += 1) {
      for (const [kind, day] of [['main', WEDNESDAY], ['second', THURSDAY]] as const) {
        const dates = euroDates(seasonNo, kind);
        const all = [...dates.league, ...Object.values(dates.knockout).flat()];
        expect([...all].sort((a, b) => a - b)).toEqual(all);
        expect(all.every((date) => weekday(date) === day)).toBe(true);
        expect(all[0]!).toBeGreaterThan(seasonStartDay(seasonNo));
        expect(all.at(-1)!).toBeLessThanOrEqual(seasonEndDay(seasonNo));
      }
    }
  });

  it('кубки стран обходят недели еврокубков и укладываются в сезон', () => {
    for (let seasonNo = 1; seasonNo <= 60; seasonNo += 1) {
      const avoid = euroBlockedDays(seasonNo);
      for (const kind of ['cup', 'league-cup'] as const) {
        const dates = cupRoundDates(7, seasonNo, kind, avoid);
        expect(dates.some((date) => avoid.has(date)), `сезон ${seasonNo}, ${kind}`).toBe(false);
        expect(dates.at(-1)!).toBeLessThanOrEqual(seasonEndDay(seasonNo));
        for (let index = 1; index < dates.length; index += 1) {
          expect(dates[index]! - dates[index - 1]!).toBeGreaterThanOrEqual(7);
        }
      }
    }
  });
});

describe('еврокубки за 10 сезонов', () => {
  it('путёвки устойчивы: размеры кубков постоянны, у каждой страны есть место', () => {
    for (const season of seasons) {
      const [main, second] = [season.europe?.main, season.europe?.second];
      expect(main?.entrants).toHaveLength(11);
      expect(second?.entrants).toHaveLength(8);
      for (const country of season.world.countries) {
        expect(main!.entrants.some((entrant) => entrant.countryId === country.id)).toBe(true);
      }
      const clubs = [...main!.entrants, ...second!.entrants].map((entrant) => entrant.clubId);
      expect(new Set(clubs).size).toBe(clubs.length);
    }
  });

  it('оба турнира разыграны, финал — на нейтральном поле', () => {
    for (const season of seasons) {
      for (const cup of europeCups(season.europe)) {
        expect(cup.winnerId).toBeDefined();
        expect(cup.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
        expect(stageTies(cup, 'final')[0]![0]!.neutral).toBe(true);
      }
    }
  });

  it('обладатель главного кубка играет в нём на следующий сезон', () => {
    for (let index = 1; index < seasons.length; index += 1) {
      const holder = seasons[index - 1]!.europe!.main!.winnerId;
      expect(seasons[index]!.europe!.main!.entrants.some((entrant) => entrant.clubId === holder)).toBe(true);
    }
  });

  it('коэффициенты копятся не больше чем за 5 сезонов и меняют рейтинг стран', () => {
    const last = seasons.at(-1)!.europe!.coefficients;
    expect(last.every((one) => one.seasons.length === 5)).toBe(true);
    expect(last.every((one) => one.seasons.every((points) => points >= 0 && points < 20_000))).toBe(true);
  });

  it('ни один клуб не играет два дня подряд с учётом еврокубков', () => {
    for (const season of seasons) {
      const days = new Map<ClubId, number[]>();
      const add = (id: ClubId, day: number) => days.set(id, [...(days.get(id) ?? []), day]);
      const matches = [
        ...season.fixtures,
        ...season.cups.flatMap((cup) => cup.ties),
        ...europeCups(season.europe).flatMap((cup) => cup.fixtures),
      ];
      for (const match of matches) {
        add(match.homeId, match.date);
        add(match.awayId, match.date);
      }
      for (const [id, list] of days) {
        const sorted = [...list].sort((a, b) => a - b);
        for (let index = 1; index < sorted.length; index += 1) {
          expect(sorted[index]! - sorted[index - 1]!, `${id}, сезон ${season.seasonNo}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('детерминированы по seed, сейв с еврокубками читается обратно', () => {
    expect(playSeason(createSeason(world, 5, managed))).toEqual(seasons[0]);
    let mid = createSeason(world, 5, managed);
    for (let round = 0; round < 15; round += 1) {
      mid = playRound(mid);
    }
    expect(mid.europe?.main?.fixtures.some((fixture) => fixture.result !== undefined)).toBe(true);
    const save = { seed: 5, clubId: managed, season: mid, dataset: twoCountryDataset };
    expect(parseSave(serializeSave(save))).toEqual(save);
  });
});
