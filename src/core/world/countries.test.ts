/**
 * Мир из нескольких стран: у каждой свои дивизионы и кубки, клубы не
 * пересекают границу ни в кубках, ни при повышении и вылете, сейв читается
 * обратно.
 */
import { describe, expect, it } from 'vitest';
import type { ClubId, World } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { playRound, playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { clubCup, createSeason } from '../season/season.ts';
import { twoCountryDataset, twoCountryWorld } from './testing.ts';
import { allDivisions, checkWorld, countryClubIds, countryOf } from './world.ts';

const world = twoCountryWorld(5);
const [home, abroad] = world.countries;
const abroadClub = abroad!.divisions[1]!.clubIds[0]!;

const seasons: SeasonState[] = [];
let current = createSeason(world, 5, abroadClub);
for (let year = 0; year < 3; year += 1) {
  const finished = playSeason(current);
  seasons.push(finished);
  current = runOffseason(finished, twoCountryDataset);
}

const members = (state: World, index: number): Set<ClubId> =>
  new Set(state.countries[index]!.divisions.flatMap((division) => division.clubIds));

describe('мир из двух стран', () => {
  it('проходит проверку; повтор id страны или дивизиона отвергается', () => {
    expect(() => checkWorld(world)).not.toThrow();
    const twinCountry = { ...world, countries: [home!, { ...abroad!, id: home!.id }] };
    expect(() => checkWorld(twinCountry)).toThrow(/id стран не повторяются/);
    const twinDivision = {
      ...world,
      countries: [home!, { ...abroad!, divisions: abroad!.divisions.map((d, i) => (i === 0 ? { ...d, id: 'd1' } : d)) }],
    };
    expect(() => checkWorld(twinDivision)).toThrow(/id дивизионов не повторяются/);
  });

  it('у каждой страны свой кубок и кубок лиги только из её клубов', () => {
    const start = createSeason(world, 5, abroadClub);
    expect(start.cups.map((cup) => [cup.countryId, cup.kind, cup.entrants])).toEqual([
      [home!.id, 'cup', 64],
      [home!.id, 'league-cup', 40],
      [abroad!.id, 'cup', 24],
      [abroad!.id, 'league-cup', 24],
    ]);
    for (const season of seasons) {
      for (const cup of season.cups) {
        const own = new Set(countryClubIds(season.world, season.world.countries.find((c) => c.id === cup.countryId)!));
        const drawn = [...cup.ties.flatMap((tie) => [tie.homeId, tie.awayId]), ...cup.byes];
        expect(drawn.every((id) => own.has(id)), `${cup.countryId} ${cup.kind}`).toBe(true);
        expect(cup.winnerId, `${cup.countryId} ${cup.kind}`).toBeDefined();
      }
      const ids = season.cups.flatMap((cup) => cup.ties.map((tie) => tie.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('кубок клуба — кубок его страны', () => {
    const season = seasons[0]!;
    expect(countryOf(season.world, abroadClub).id).toBe(abroad!.id);
    expect(clubCup(season, 'cup')?.countryId).toBe(abroad!.id);
    expect(clubCup(season, 'cup', home!.divisions[0]!.clubIds[0])?.countryId).toBe(home!.id);
  });

  it('ни один клуб не играет дважды в один день и в соседние дни', () => {
    for (const season of seasons) {
      const days = new Map<ClubId, number[]>();
      const add = (id: ClubId, day: number) => days.set(id, [...(days.get(id) ?? []), day]);
      for (const match of [...season.fixtures, ...season.cups.flatMap((cup) => cup.ties)]) {
        add(match.homeId, match.date);
        add(match.awayId, match.date);
      }
      for (const [id, list] of days) {
        const sorted = [...list].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i += 1) {
          expect(sorted[i]! - sorted[i - 1]!, `${id}, сезон ${season.seasonNo}`).toBeGreaterThan(1);
        }
      }
    }
  });

  it('повышение и вылет — внутри страны, размеры дивизионов постоянны', () => {
    const sizes = (state: World) => allDivisions(state).map((division) => division.clubIds.length);
    for (const season of [...seasons, current]) {
      expect(members(season.world, 0)).toEqual(members(world, 0));
      expect(members(season.world, 1)).toEqual(members(world, 1));
      expect(sizes(season.world)).toEqual(sizes(world));
    }
    const moves = seasons.flatMap((season, index) => (index === 0 ? [] : season.history.at(-1)!.moves));
    expect(moves.some((move) => move.fromDivisionId.startsWith('a'))).toBe(true);
  });

  it('детерминирован по seed, сейв читается обратно', () => {
    expect(playSeason(createSeason(world, 5, abroadClub))).toEqual(seasons[0]);
    const mid = playRound(createSeason(world, 5, abroadClub));
    const save = { seed: 5, clubId: abroadClub, season: mid, dataset: twoCountryDataset };
    expect(parseSave(serializeSave(save))).toEqual(save);
  });
});
