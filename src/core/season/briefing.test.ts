import { describe, expect, it } from 'vitest';
import builtinJson from '../../../data/leagues/builtin.json';
import datasetJson from '../../../data/leagues/default.json';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { autoTactics, resolveLineup } from '../tactics/lineup.ts';
import { AUTOPICK_HINT_GAIN, matchBriefing, RECENT_MATCHES, TIRED_FITNESS } from './briefing.ts';
import { advanceDay, playRound, playSeason, toMatchDay } from './day.ts';
import type { SeasonState } from './season.ts';
import { createSeason, divisionTable, isMatchDay, nextFixtureFor, playMatchDay } from './season.ts';
import { divisionOf } from '../world/world.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);
const managed = fresh.managedClubId;

/** Сезон после нескольких туров, остановленный на следующий день после тура. */
function afterRounds(rounds: number): SeasonState {
  let state = fresh;
  for (let round = 0; round < rounds; round += 1) state = playRound(state);
  return advanceDay(state).season;
}

function withPlayer(state: SeasonState, playerId: string, patch: Partial<Player>): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) => ({
        ...club,
        squad: club.squad.map((player) => (player.id === playerId ? { ...player, ...patch } : player)),
      })),
    },
  };
}

const ownClub = (state: SeasonState): Club =>
  state.world.clubs.find((club) => club.id === state.managedClubId) as Club;

describe('matchBriefing', () => {
  it('описывает ближайший матч клуба игрока и детерминирован', () => {
    const state = afterRounds(3);
    const briefing = matchBriefing(state);
    expect(briefing).toEqual(matchBriefing(state));
    const fixture = nextFixtureFor(state, managed);
    expect(briefing?.fixture.id).toBe(fixture?.id);
    expect(briefing?.home).toBe(fixture?.homeId === managed);
    expect(briefing?.own.clubId).toBe(managed);
    expect([fixture?.homeId, fixture?.awayId]).toContain(briefing?.opponent.clubId);
  });

  it('до первого тура матчей лиги не сыграно, после — сыграно', () => {
    expect(matchBriefing(fresh)?.own.played).toBe(0);
    expect(matchBriefing(fresh)?.opponent.played).toBe(0);
    expect(matchBriefing(afterRounds(3))?.own.played).toBe(3);
  });

  it('строится на день тура: совпадает с днём тура и до него', () => {
    const state = afterRounds(2);
    expect(isMatchDay(state)).toBe(false);
    expect(matchBriefing(state)).toEqual(matchBriefing(toMatchDay(state)));
  });

  it('последние исходы — до пяти, от давнего к недавнему', () => {
    expect(matchBriefing(fresh)?.own.recent).toEqual([]);
    const state = afterRounds(7);
    const recent = matchBriefing(state)?.own.recent ?? [];
    expect(recent).toHaveLength(RECENT_MATCHES);
    for (const outcome of recent) expect(['win', 'draw', 'loss']).toContain(outcome);
  });

  it('травмированный игрок основы — в отсутствующих и в списке замен', () => {
    const state = afterRounds(1);
    const starter = ownClub(state).tactics.lineup[0] as string;
    const injured = withPlayer(state, starter, { injuryDaysLeft: 30 });
    const briefing = matchBriefing(injured);
    expect(briefing?.own.absences).toContainEqual(
      expect.objectContaining({ playerId: starter, reason: 'injury' }),
    );
    expect(briefing?.replaced).toContain(starter);
    // Заменяют только тех, кто выбыл: каждый из списка замен — среди отсутствующих.
    const absent = new Set(briefing?.own.absences.map((one) => one.playerId));
    for (const id of briefing?.replaced ?? []) expect(absent.has(id), id).toBe(true);
  });

  it('травма, которая заживёт к туру, в сводку не попадает', () => {
    const state = afterRounds(1);
    const starter = ownClub(state).tactics.lineup[0] as string;
    const days = toMatchDay(state).date - state.date;
    const briefing = matchBriefing(withPlayer(state, starter, { injuryDaysLeft: days }));
    expect(briefing?.own.absences.some((one) => one.playerId === starter)).toBe(false);
    expect(briefing?.replaced).not.toContain(starter);
  });

  it('уставшие — только из стартового состава и ниже порога', () => {
    let state = fresh;
    // Тур в день старта: фитнес основы падает, отдохнуть до среды не успевает.
    state = playMatchDay(state);
    const briefing = matchBriefing(state);
    const lineup = new Set(resolveLineup(ownClub(toMatchDay(state))).map((player) => player.id));
    for (const note of briefing?.own.tired ?? []) {
      expect(lineup.has(note.playerId)).toBe(true);
      expect(note.value).toBeLessThan(TIRED_FITNESS);
    }
  });

  it('лучший бомбардир соперника — из его состава', () => {
    const briefing = matchBriefing(afterRounds(10));
    const scorer = briefing?.opponent.topScorer;
    expect(scorer).toBeDefined();
    const opponent = ownClubById(briefing?.opponent.clubId ?? '');
    expect(opponent.squad.some((player) => player.id === scorer?.playerId)).toBe(true);
  });

  it('сезон окончен — сводки нет', () => {
    expect(matchBriefing(playSeason(fresh))).toBeUndefined();
  });
});

function ownClubById(id: string): Club {
  const state = afterRounds(10);
  return toMatchDay(state).world.clubs.find((club) => club.id === id) as Club;
}

describe('matchBriefing в мире из нескольких стран', () => {
  it('место и очки — в таблице своего дивизиона, а не среди всех клубов мира', () => {
    const builtin = parseLeagueDataset(builtinJson);
    const world = worldOfDataset(builtin, generateLeague(builtin, 2026));
    let state = createSeason(world, 2026, undefined, 1, undefined, datasetCoefficients(builtin));
    for (let round = 0; round < 3; round += 1) state = playRound(state);
    const briefing = matchBriefing(state)!;
    for (const side of [briefing.own, briefing.opponent]) {
      const division = divisionOf(state.world, side.clubId);
      const table = divisionTable(state.world, state.fixtures, division);
      expect(side.place).toBeLessThanOrEqual(division.clubIds.length);
      expect(side.place).toBe(table.findIndex((row) => row.clubId === side.clubId) + 1);
      expect(side.points).toBe(table.find((row) => row.clubId === side.clubId)!.points);
    }
  });
});

describe('подсказка «состав не оптимален»', () => {
  /** Состав клуба тренера: основа и скамейка по автосоставу, кроме заданной основы. */
  function withLineup(state: SeasonState, lineup: readonly string[]): SeasonState {
    return {
      ...state,
      world: {
        ...state.world,
        clubs: state.world.clubs.map((club) =>
          club.id === state.managedClubId ? { ...club, tactics: { ...club.tactics, lineup } } : club,
        ),
      },
    };
  }

  it('при автосоставе молчит', () => {
    const club = ownClub(fresh);
    const state = withLineup(fresh, autoTactics(club.squad, club.tactics.formation).lineup);
    const briefing = matchBriefing(state);
    expect(briefing?.autopickGain).toBe(0);
    expect(briefing?.wanted).toEqual([]);
  });

  it('сильнейший на трибуне — подсказка называет его и прибавку силы', () => {
    const club = ownClub(fresh);
    const auto = autoTactics(club.squad, club.tactics.formation);
    const star = auto.lineup[10] as string;
    // Звезду из основы меняем на худшего из не попавших в неё.
    const worst = [...club.squad]
      .filter((player) => !auto.lineup.includes(player.id) && player.position !== 'GK')
      .sort((a, b) => a.overall - b.overall)[0] as Player;
    const lineup = auto.lineup.map((id) => (id === star ? worst.id : id));
    const briefing = matchBriefing(withLineup(fresh, lineup));
    expect(briefing?.autopickGain).toBeGreaterThanOrEqual(AUTOPICK_HINT_GAIN);
    expect(briefing?.autopickGain).toBeLessThanOrEqual(10);
    expect(briefing?.wanted).toContain(star);
    expect(briefing?.wanted).not.toContain(worst.id);
  });
});
