import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { advanceDay, playRound, toMatchDay } from './day.ts';
import { matchdaySquad, matchdayTactics, nextOwnMatchDay } from './readiness.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';

const own = (state: SeasonState) => state.world.clubs.find((club) => club.id === state.managedClubId) as Club;
const start = createSeason(generateLeague(parseLeagueDataset(datasetJson), 2026), 2026);

describe('готовность к ближайшему матчу', () => {
  it('прогноз совпадает с готовностью, с которой состав дошёл до матча', () => {
    let state = playRound(start);
    for (let round = 0; round < 6; round += 1) {
      const day = nextOwnMatchDay(state) as number;
      const forecast = new Map(matchdaySquad(state, own(state)).map((player) => [player.id, player.fitness]));
      let arrived = state;
      while (arrived.date < day - 1) arrived = advanceDay(arrived).season;
      // Кубок играется внутри шага дня, поэтому сверяется день до него или сам день тура.
      const last = toMatchDay(state).date === day ? advanceDay(arrived).season : arrived;
      const left = day - last.date;
      for (const player of matchdaySquad(last, own(last))) {
        if (forecast.has(player.id)) expect(player.fitness, `осталось ${left}`).toBe(forecast.get(player.id));
      }
      state = playRound(state);
    }
  });

  it('наутро после тура автосостав не сажает отдохнувшую к матчу основу (Г21)', () => {
    let state = start;
    let differs = 0;
    for (let round = 0; round < 8; round += 1) {
      state = playRound(state);
      const club = own(state);
      const ready = matchdayTactics(state, club, club.tactics.formation);
      expect(ready.lineup).toEqual(autoTactics(matchdaySquad(state, club), club.tactics.formation).lineup);
      const tired = autoTactics(club.squad, club.tactics.formation);
      differs += ready.lineup.filter((id) => !tired.lineup.includes(id)).length;
    }
    expect(differs).toBeGreaterThan(0);
  });

  it('в день матча — обычный автосостав', () => {
    const state = toMatchDay(playRound(start));
    const club = own(state);
    expect(matchdaySquad(state, club)).toBe(club.squad);
  });
});
