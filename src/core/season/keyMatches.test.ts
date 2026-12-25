import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { autoTactics } from '../tactics/lineup.ts';
import type { CupState } from './cup.ts';
import { cupRounds } from './cup.ts';
import { eventStep, playRound, simToEvent, toMatchDay } from './day.ts';
import { losingStreak, matchAhead, RETURN_REMINDER_DAYS, returnedPlayers, SLUMP_LOSSES } from './keyMatches.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, managedDivision, seasonRoundCount, seasonTable } from './season.ts';
import { tablePosition } from '../league/table.ts';
import { DEFAULT_STOP_RULES } from './stops.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 2026);
const fresh = createSeason(league, 2026);

const own = (state: SeasonState): Club => state.world.clubs.find((club) => club.id === state.managedClubId) as Club;

function withOwn(state: SeasonState, change: (club: Club) => Club): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) => (club.id === state.managedClubId ? change(club) : club)),
    },
  };
}

function withTarget(state: SeasonState, targetPlace: number): SeasonState {
  return { ...state, career: { ...state.career, objective: { ...state.career.objective, targetPlace } } };
}

/** Своя пара кубка в этот день и на этой стадии. */
function withCupTie(state: SeasonState, date: number, roundsLeft: number): SeasonState {
  const cup = state.cups[0] as CupState;
  const rival = league.clubs.find((club) => club.id !== state.managedClubId) as Club;
  const round = cupRounds(cup.entrants) - roundsLeft;
  return {
    ...state,
    cups: [
      { ...cup, byes: [], ties: [{ id: 'own', round, date, homeId: state.managedClubId, awayId: rival.id }] },
      ...state.cups.slice(1).map((one) => ({ ...one, ties: [], byes: [] })),
    ],
  };
}

describe('важный матч впереди', () => {
  const quiet = playRound(fresh);

  it('кубок накануне: полуфинал и финал важны, ранний раунд — обычный матч', () => {
    expect(isMatchDay(quiet)).toBe(false);
    expect(matchAhead(withCupTie(quiet, quiet.date + 1, 0))).toBe('cup');
    expect(matchAhead(withCupTie(quiet, quiet.date + 1, 1))).toBe('cup');
    expect(matchAhead(withCupTie(quiet, quiet.date + 1, 2))).toBe('next');
    expect(matchAhead(withCupTie(quiet, quiet.date + 2, 0))).toBeUndefined();
  });

  it('последние туры важны, пока задача совета не решена', () => {
    let state = fresh;
    const rounds = seasonRoundCount(fresh);
    while (state.nextRound < rounds) state = playRound(state);
    const last = toMatchDay(state);
    const table = seasonTable(last);
    const place = tablePosition(table, last.managedClubId);
    const points = table[place - 1]?.points ?? 0;
    for (let target = 1; target < managedDivision(last).clubIds.length; target += 1) {
      const line = table[place <= target ? target : target - 1]?.points ?? 0;
      expect(matchAhead(withTarget(last, target)) === 'objective').toBe(Math.abs(line - points) <= 3);
    }
    // Ниже последнего места не упасть: задача выполнена заранее.
    expect(matchAhead(withTarget(last, managedDivision(last).clubIds.length))).not.toBe('objective');
  });

  it('уволенному важных матчей нет', () => {
    expect(matchAhead({ ...toMatchDay(fresh), career: { ...fresh.career, employed: false } })).toBeUndefined();
  });
});

describe('важные матчи в «До события»', () => {
  it('сезон: каждая остановка на матче важна, а прыжок не проходит мимо серии поражений', () => {
    for (const seed of [1, 2, 3, 4]) {
      const world = generateLeague(parseLeagueDataset(datasetJson), seed);
      let state = createSeason(world, seed, world.clubs.at(-1)?.id);
      for (;;) {
        const step = simToEvent(state);
        const jump = step.season.fixtures.filter(
          (one) =>
            one.result !== undefined &&
            one.date >= state.date &&
            (one.homeId === state.managedClubId || one.awayId === state.managedClubId) &&
            state.fixtures.find((before) => before.id === one.id)?.result === undefined,
        );
        if (step.stop === 'big-match') expect(matchAhead(step.season)).not.toBe('next');
        if (step.stop === 'slump') expect(losingStreak(step.season) % SLUMP_LOSSES).toBe(0);
        // Серия внутри одного прыжка: третье поражение его обрывает.
        expect(Math.min(losingStreak(step.season), jump.length)).toBeLessThanOrEqual(SLUMP_LOSSES);
        state = step.season;
        if (step.stop === 'season-end') break;
      }
    }
  });

  it('«Все» встаёт перед каждым туром, второе нажатие его играет', () => {
    const rules = { ...DEFAULT_STOP_RULES, matches: 'all', offers: 'none', press: 'none' } as const;
    const first = playRound(fresh);
    const step = simToEvent(first, rules);
    expect(step.stop).toBe('big-match');
    let state = step.season;
    while (!isMatchDay(state)) state = simToEvent(state, rules).season;
    expect(state.nextRound).toBe(first.nextRound);
    expect(eventStep(state, rules).season.nextRound).toBe(first.nextRound + 1);
  });
});

describe('вернувшийся игрок', () => {
  /** Лучший игрок лечится завтра, а состав собран автосоставом без него. */
  function healing(): { state: SeasonState; star: string } {
    const base = playRound(fresh);
    const star = [...own(base).squad].filter((one) => one.position !== 'GK').sort((a, b) => b.overall - a.overall)[0]?.id as string;
    const state = withOwn(base, (club) => {
      const squad = club.squad.map((one) =>
        one.id === star ? { ...one, injuryDaysLeft: 1, suspendedMatches: 0 } : { ...one, injuryDaysLeft: 0, suspendedMatches: 0 },
      );
      return { ...club, squad, tactics: autoTactics(squad, club.tactics.formation) };
    });
    return { state, star };
  }

  it('останавливает «До события», если он сильнее основы, а в составе его нет', () => {
    const { state, star } = healing();
    const rules = { ...DEFAULT_STOP_RULES, offers: 'none', press: 'none', requests: false } as const;
    const step = simToEvent(state, rules);
    expect(step.stop).toBe('returned');
    expect(step.season.date).toBe(state.date + 1);
    expect(returnedPlayers(step.season)).toEqual([star]);
    expect(simToEvent(state, { ...rules, injuries: false }).stop).not.toBe('returned');
  });

  it('уставшая основа не повод напоминать: запасной лишь свежее', () => {
    const base = playRound(fresh);
    const reserve = own(base).squad.find((one) => !own(base).tactics.lineup.includes(one.id) && one.position !== 'GK')?.id as string;
    const tired: SeasonState = {
      ...withOwn(base, (club) => ({
        ...club,
        squad: club.squad.map((one) => ({ ...one, injuryDaysLeft: 0, suspendedMatches: 0, fitness: one.id === reserve ? 100 : 30 })),
      })),
      mail: { ...base.mail, letters: [...base.mail.letters, { id: 'back', day: base.date, kind: 'player-recovered', read: true, playerId: reserve }] },
    };
    expect(returnedPlayers(tired)).toEqual([]);
  });

  it('напоминание снимает возвращение в состав или три недели', () => {
    const { state } = healing();
    const back = eventStep(state, { ...DEFAULT_STOP_RULES, offers: 'none', press: 'none', requests: false }).season;
    const fixed = withOwn(back, (club) => ({ ...club, tactics: autoTactics(club.squad, club.tactics.formation) }));
    expect(returnedPlayers(fixed)).toEqual([]);
    expect(returnedPlayers({ ...back, date: back.date + RETURN_REMINDER_DAYS })).toEqual([]);
  });
});
