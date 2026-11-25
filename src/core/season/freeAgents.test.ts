import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { createRng } from '../random/rng.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV29 } from '../save/testing.ts';
import { expectedRole } from '../transfer/talks.ts';
import { windowAt } from '../transfer/window.ts';
import { advanceDay, playRound, playSeason } from './day.ts';
import { hireNetworkScout, scoutPlayer } from './network.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';
import {
  FREE_AGENT_CAP,
  FREE_AGENT_FITNESS,
  FREE_AGENT_MAX_AGE,
  FREE_AGENT_MAX_DAYS,
  freeAgentDemand,
  freeAgentsOffseason,
  freeDemandPct,
  signFreeAgent,
} from './freeAgents.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const first = createSeason(world, 2026);
// Третий сезон: стартовые контракты длятся от двух сезонов, отпущенные
// появляются со второго межсезонья.
const second = runOffseason(playSeason(runOffseason(playSeason(first), dataset)), dataset);
const own = second.managedClubId;

function clubOf(state: SeasonState, id: string): Club {
  return state.world.clubs.find((club) => club.id === id) as Club;
}

function rich(state: SeasonState): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id === own ? { ...club, budget: { transfer: 100_000_000, wage: 5_000_000 }, squad: club.squad.slice(0, 25) } : club,
      ),
    },
  };
}

describe('пул свободных агентов', () => {
  it('отпущенные в межсезонье уходят в пул, а не из мира', () => {
    expect(second.freeAgents.length).toBeGreaterThan(20);
    expect(second.freeAgents.length).toBeLessThanOrEqual(FREE_AGENT_CAP);
    const released = new Set(
      second.history.flatMap((summary) => summary.departures.filter((one) => one.reason === 'released').map((one) => one.playerId)),
    );
    expect(second.freeAgents.every((agent) => released.has(agent.player.id))).toBe(true);
    expect(second.freeAgents.every((agent) => agent.player.age < FREE_AGENT_MAX_AGE)).toBe(true);
    const inClubs = new Set(second.world.clubs.flatMap((club) => club.squad.map((player) => player.id)));
    expect(second.freeAgents.some((agent) => inClubs.has(agent.player.id))).toBe(false);
    for (let index = 1; index < second.freeAgents.length; index += 1) {
      expect((second.freeAgents[index]?.player.overall as number) <= (second.freeAgents[index - 1]?.player.overall as number)).toBe(true);
    }
  });

  it('межсезонье: агенты стареют, ждавшие дольше года уходят', () => {
    const agent = second.freeAgents[0];
    if (agent === undefined) throw new Error('пул пуст');
    const start = agent.since + FREE_AGENT_MAX_DAYS + 1;
    const next = freeAgentsOffseason([agent, { ...agent, since: start, player: { ...agent.player, id: 'fresh' } }], [], start, createRng(1));
    expect(next.map((one) => one.player.id)).toEqual(['fresh']);
    const aged = freeAgentsOffseason([agent], [], agent.since + 300, createRng(1));
    expect(aged[0]?.player.age).toBe(agent.player.age + 1);
  });
});

describe('подписание тренером', () => {
  it('агент приходит без суммы клубу: в состав, из пула, не в игровой форме', () => {
    const state = rich(second);
    const agent = state.freeAgents[0];
    if (agent === undefined) throw new Error('пул пуст');
    const role = expectedRole(agent.player, clubOf(state, own));
    const wage = freeAgentDemand(agent, role, false, state.date);
    const step = signFreeAgent(state, agent.player.id, { wage, years: 2, role, bonus: 0 });
    expect(step.reply.kind).toBe('signed');
    const joined = clubOf(step.season, own).squad.find((player) => player.id === agent.player.id);
    expect(joined?.fitness).toBe(FREE_AGENT_FITNESS);
    expect(joined?.contract).toEqual({ wage, untilSeason: state.seasonNo + 2, role });
    expect(step.season.freeAgents.some((one) => one.player.id === agent.player.id)).toBe(false);
    expect(clubOf(step.season, own).budget.wage).toBe(clubOf(state, own).budget.wage - wage);
    expect(clubOf(step.season, own).budget.transfer).toBe(clubOf(state, own).budget.transfer);
  });

  it('скупое предложение — отказ с запросом; через 60 дней без клуба запрос на 10% ниже', () => {
    const state = rich(second);
    const agent = state.freeAgents[0];
    if (agent === undefined) throw new Error('пул пуст');
    const role = expectedRole(agent.player, clubOf(state, own));
    const low = signFreeAgent(state, agent.player.id, { wage: 500, years: 2, role, bonus: 0 });
    expect(low.reply).toMatchObject({ kind: 'rejected', reason: 'salary' });
    expect(freeDemandPct(agent, agent.since + 59)).toBe(95);
    expect(freeDemandPct(agent, agent.since + 60)).toBe(90);
    expect(freeDemandPct(agent, agent.since + 3000)).toBe(60);
    expect(freeAgentDemand(agent, role, false, agent.since + 60)).toBeLessThan(freeAgentDemand(agent, role, false, agent.since));
  });
});

describe('ИИ и сохранение', () => {
  /** Второй сезон до закрытия летнего окна. */
  function afterSummer(state: SeasonState): SeasonState {
    let current = state;
    while (windowAt(current.date) !== 'closed' || current.date === state.date) {
      const step = advanceDay(current);
      current = step.stop === 'match-day' ? playRound(current) : step.season;
    }
    return current;
  }

  it('калибровка: за летнее окно ИИ забирает часть агентов, но пул не пустеет; детерминизм', () => {
    const autumn = afterSummer(second);
    expect(autumn.freeAgents.length).toBeLessThan(second.freeAgents.length);
    expect(autumn.freeAgents.length).toBeGreaterThan(0);
    const taken = second.freeAgents.filter((agent) => !autumn.freeAgents.some((one) => one.player.id === agent.player.id));
    const inClubs = new Set(autumn.world.clubs.flatMap((club) => club.squad.map((player) => player.id)));
    expect(taken.every((agent) => inClubs.has(agent.player.id))).toBe(true);
    expect(afterSummer(second).freeAgents).toEqual(autumn.freeAgents);
  }, 120_000);

  it('скаут разведывает агента; пул переживает сохранение, сейв версии 29 получает пустой пул', () => {
    const state = rich(second);
    const agent = state.freeAgents[0];
    if (agent === undefined) throw new Error('пул пуст');
    const hired = hireNetworkScout(state, dataset, 'ardenia', 5).season;
    const assigned = scoutPlayer(hired, hired.scouting.scouts[0]?.id as string, agent.player.id);
    expect(assigned.error).toBeUndefined();
    const step = advanceDay(assigned.season);
    expect(step.season.scouting.knowledge.find((one) => one.playerId === agent.player.id)?.pct).toBeGreaterThan(30);

    const game = { seed: 2026, clubId: own, season: second, dataset };
    expect(parseSave(serializeSave(game)).season.freeAgents).toEqual(second.freeAgents);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV29(root);
    root.version = 29;
    expect(parseSave(JSON.stringify(root)).season.freeAgents).toEqual([]);
  });
});
