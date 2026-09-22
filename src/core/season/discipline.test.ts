import { describe, expect, it } from 'vitest';
import type { Club, League, MatchEvent, Player } from '../model/types.ts';
import type { MatchReport } from '../match/minutes.ts';
import {
  applyRoundHealth,
  INJURY_HEAL_PER_ROUND,
  RED_CARD_SUSPENSION,
  YELLOW_SUSPENSION_MATCHES,
  YELLOW_SUSPENSION_THRESHOLD,
} from './discipline.ts';

function player(id: string, overrides: Partial<Player> = {}): Player {
  return {
    id,
    name: id,
    age: 25,
    position: 'CM',
    altPositions: [],
    attributes: {
      pace: 60,
      shooting: 60,
      passing: 60,
      dribbling: 60,
      defending: 60,
      physical: 60,
      goalkeeping: 10,
    },
    overall: 60,
    potential: 60,
    form: 0,
    fitness: 100,
    morale: 70,
    contract: { wage: 10_000, untilSeason: 5 },
    value: 1_000_000,
    injuryDaysLeft: 0,
    yellowCards: 0,
    suspendedMatches: 0,
    ...overrides,
  };
}

function club(id: string, squad: readonly Player[]): Club {
  return {
    id,
    name: id,
    shortName: id,
    reputation: 50,
    budget: { transfer: 0, wage: 0 },
    stadiumCapacity: 10_000,
    squad,
    tactics: { formation: '4-3-3', lineup: [], bench: [] },
    trainingFocus: 'balanced',
  };
}

function report(events: readonly MatchEvent[]): MatchReport {
  return {
    result: { homeGoals: 0, awayGoals: 0 },
    events,
    players: [],
    homeShots: 0,
    awayShots: 0,
    homePossession: 50,
  };
}

function cardEvent(kind: 'yellow-card' | 'red-card', playerId: string): MatchEvent {
  return { minute: 10, kind, clubId: 'c1', playerId, homeGoals: 0, awayGoals: 0 };
}

function injuryEvent(playerId: string, daysOut: number): MatchEvent {
  return { minute: 10, kind: 'injury', clubId: 'c1', playerId, daysOut, homeGoals: 0, awayGoals: 0 };
}

describe('applyRoundHealth', () => {
  it('копит жёлтые карточки, не трогая остальных игроков', () => {
    const p1 = player('p1', { yellowCards: 1 });
    const p2 = player('p2');
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1, p2])] };
    const next = applyRoundHealth(league, [report([cardEvent('yellow-card', 'p1')])]);
    const squad = next.clubs[0]?.squad as Player[];
    expect(squad.find((p) => p.id === 'p1')?.yellowCards).toBe(2);
    expect(squad.find((p) => p.id === 'p2')).toBe(p2);
  });

  it('порог жёлтых даёт дисквалификацию и сбрасывает счётчик за вычетом порога', () => {
    const p1 = player('p1', { yellowCards: YELLOW_SUSPENSION_THRESHOLD - 1 });
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([cardEvent('yellow-card', 'p1')])]);
    const after = next.clubs[0]?.squad[0] as Player;
    expect(after.yellowCards).toBe(0);
    expect(after.suspendedMatches).toBe(YELLOW_SUSPENSION_MATCHES);
  });

  it('красная карточка дисквалифицирует напрямую, без учёта жёлтых', () => {
    const p1 = player('p1');
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([cardEvent('red-card', 'p1')])]);
    const after = next.clubs[0]?.squad[0] as Player;
    expect(after.suspendedMatches).toBe(RED_CARD_SUSPENSION);
    expect(after.yellowCards).toBe(0);
  });

  it('дисквалификация уменьшается на тур, за который клуб сыграл', () => {
    const p1 = player('p1', { suspendedMatches: 2 });
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([])]);
    expect((next.clubs[0]?.squad[0] as Player).suspendedMatches).toBe(1);
  });

  it('травма заживает на INJURY_HEAL_PER_ROUND дней за тур', () => {
    const p1 = player('p1', { injuryDaysLeft: 10 });
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([])]);
    expect((next.clubs[0]?.squad[0] as Player).injuryDaysLeft).toBe(10 - INJURY_HEAL_PER_ROUND);
  });

  it('заживление не уходит в минус', () => {
    const p1 = player('p1', { injuryDaysLeft: 2 });
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([])]);
    expect((next.clubs[0]?.squad[0] as Player).injuryDaysLeft).toBe(0);
  });

  it('новая травма в этом туре перекрывает остаток предыдущей', () => {
    const p1 = player('p1', { injuryDaysLeft: 3 });
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([injuryEvent('p1', 21)])]);
    expect((next.clubs[0]?.squad[0] as Player).injuryDaysLeft).toBe(21);
  });

  it('игрок без изменений — тот же объект', () => {
    const p1 = player('p1');
    const league: League = { id: 'l', name: 'l', clubs: [club('c1', [p1])] };
    const next = applyRoundHealth(league, [report([])]);
    expect(next.clubs[0]?.squad[0]).toBe(p1);
  });
});
