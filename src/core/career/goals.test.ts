import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { createRng } from '../random/rng.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { playSeason } from '../season/day.ts';
import { goalsProgress } from '../season/goals.ts';
import type { SeasonState } from '../season/season.ts';
import { clubCup, createSeason } from '../season/season.ts';
import { divisionOf } from '../world/world.ts';
import type { BoardGoal } from './goals.ts';
import { boardGoals, cupTarget, GOAL_TRUST, goalsTrust } from './goals.ts';
import { settleCareer } from './job.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;

function withGoals(state: SeasonState, goals: readonly BoardGoal[]): SeasonState {
  return { ...state, career: { ...state.career, objective: { ...state.career.objective, goals } } };
}

function withSquad(state: SeasonState, update: (squad: readonly Player[]) => Player[]): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) => (club.id === own ? { ...club, squad: update(club.squad) } : club)),
    },
  };
}

describe('выбор задач', () => {
  it('две задачи разных категорий: первая высокой важности, вторая средней; детерминизм', () => {
    const goals = boardGoals(world, own, 1);
    expect(goals).toHaveLength(2);
    expect(goals.map((goal) => goal.importance)).toEqual(['high', 'medium']);
    expect(goals[0]?.kind).not.toBe(goals[1]?.kind);
    expect(boardGoals(world, own, 1)).toEqual(goals);
    expect(fresh.career.objective.goals).toEqual(goals);
  });

  it('за много клубов и сезонов встречаются все категории; слабым — продажи, сильным — зарплаты', () => {
    const kinds = new Set<string>();
    for (const club of world.clubs.slice(0, 60)) {
      for (let season = 1; season <= 4; season += 1) {
        for (const goal of boardGoals(world, club.id, season)) kinds.add(goal.kind);
      }
    }
    expect([...kinds].sort()).toEqual(['brand', 'cup', 'sales', 'wages', 'youth']);
    const division = divisionOf(world, own);
    const peers = world.clubs.filter((club) => division.clubIds.includes(club.id)).sort((a, b) => b.reputation - a.reputation);
    const weakest = peers.at(-1) as Club;
    const strongest = peers[0] as Club;
    const finance = (clubId: string) =>
      [1, 2, 3, 4, 5, 6, 7, 8].flatMap((season) => boardGoals(world, clubId, season)).find((goal) => goal.kind === 'sales' || goal.kind === 'wages');
    expect(finance(weakest.id)?.kind).toBe('sales');
    expect(finance(strongest.id)?.kind).toBe('wages');
  });

  it('кубок: сильнейшим — финал, дальше полуфинал, 1/4 и 1/8', () => {
    expect([cupTarget(1, 20), cupTarget(3, 20), cupTarget(8, 20), cupTarget(15, 20)]).toEqual([0, 1, 2, 3]);
  });

  it('кубок: клубам нижних дивизионов цель ближе', () => {
    expect([cupTarget(1, 20, 2, 2), cupTarget(8, 20, 2, 2), cupTarget(15, 20, 2, 2)]).toEqual([2, 3, 3]);
    expect([cupTarget(1, 24, 2, 3), cupTarget(8, 24, 2, 3), cupTarget(20, 24, 2, 3)]).toEqual([2, 3, 4]);
    expect([cupTarget(1, 24, 3), cupTarget(24, 24, 3)]).toEqual([4, 4]);
    const third = world.countries.flatMap((country) => country.divisions).find((division) => division.tier === 3);
    const targets = (third?.clubIds ?? []).flatMap((id) => [1, 2, 3, 4].flatMap((no) => boardGoals(world, id, no)));
    expect(targets.some((goal) => goal.kind === 'cup')).toBe(true);
    expect(targets.every((goal) => goal.kind !== 'cup' || goal.target === 4)).toBe(true);
  });

  it('бренд: игрока этой нации в составе ещё нет', () => {
    for (const club of world.clubs) {
      const goal = [1, 2, 3].flatMap((no) => boardGoals(world, club.id, no)).find((one) => one.kind === 'brand');
      expect(club.squad.some((player) => player.nationality === goal?.nation)).toBe(false);
    }
  });

  it('доверие: выполненная задача прибавляет по важности, проваленная — отнимает', () => {
    const goals: BoardGoal[] = [
      { kind: 'youth', importance: 'high', target: 10 },
      { kind: 'cup', importance: 'medium', target: 2 },
    ];
    expect(goalsTrust(goals, [true, true])).toBe(GOAL_TRUST.high + GOAL_TRUST.medium);
    expect(goalsTrust(goals, [true, false])).toBe(GOAL_TRUST.high - GOAL_TRUST.medium);
    expect(goalsTrust(goals, [])).toBe(-(GOAL_TRUST.high + GOAL_TRUST.medium));
  });
});

describe('прогресс', () => {
  it('бренд: игрок нации задачи в составе выполняет её', () => {
    const goal: BoardGoal = { kind: 'brand', importance: 'high', target: 1, nation: 'zz-test' };
    const state = withGoals(fresh, [goal]);
    expect(goalsProgress(state)[0]?.met).toBe(false);
    const signed = withSquad(state, (squad) => squad.map((player, index) => (index === 0 ? { ...player, nationality: 'zz-test' } : player)));
    expect(goalsProgress(signed)[0]).toMatchObject({ current: 1, met: true });
  });

  it('кубок: вылет раньше нужного раунда проваливает задачу сразу, проход — нет', () => {
    const state = withGoals(fresh, [{ kind: 'cup', importance: 'high', target: 0 }]);
    const cup = clubCup(state, 'cup');
    const played = (winner: 'own' | 'rival') => ({
      ...state,
      cups: state.cups.map((one) =>
        one !== cup
          ? one
          : {
              ...one,
              ties: [{ id: 't', round: 2, date: 30, homeId: own, awayId: 'x', winnerId: winner === 'own' ? own : 'x' }],
            },
      ),
    });
    expect(goalsProgress(state)[0]?.failed).toBeUndefined();
    expect(goalsProgress(played('own'))[0]?.failed).toBeUndefined();
    expect(goalsProgress(played('rival'))[0]).toMatchObject({ current: 2, met: false, failed: true });
  });

  it('зарплаты: фонд выше цели проваливает задачу', () => {
    const payroll = (state: SeasonState) =>
      (state.world.clubs.find((club) => club.id === own) as Club).squad.reduce((sum, player) => sum + player.contract.wage, 0);
    const state = withGoals(fresh, [{ kind: 'wages', importance: 'medium', target: payroll(fresh) }]);
    expect(goalsProgress(state)[0]?.met).toBe(true);
    const richer = withSquad(state, (squad) => squad.map((player, index) => (index === 0 ? { ...player, contract: { ...player.contract, wage: player.contract.wage + 1 } } : player)));
    expect(goalsProgress(richer)[0]?.met).toBe(false);
  });

  it('за сезон: кубок и молодёжь считаются из сыгранного, итоги — в истории и в доверии', () => {
    const goals: BoardGoal[] = [
      { kind: 'cup', importance: 'high', target: 3 },
      { kind: 'youth', importance: 'medium', target: 1 },
    ];
    // Полное доверие: проверяется смена задач, а не увольнение.
    const trusted = withGoals(fresh, goals);
    const played = playSeason({ ...trusted, career: { ...trusted.career, trust: 100 } });
    const progress = goalsProgress(played);
    expect(progress[0]?.current).toBeGreaterThanOrEqual(1);
    expect(progress[0]?.required).toBeGreaterThanOrEqual(1);
    const next = runOffseason(played, dataset);
    expect(next.history.at(-1)?.goals?.map((one) => one.met)).toEqual(progress.map((one) => one.met));
    expect(next.career.objective.goals).toEqual(boardGoals(next.world, own, 2));

    // Итог задач — ровно разница доверия между «всё выполнено» и «всё провалено».
    // Место на одно хуже задачи: без порога «задача выполнена — совет доволен».
    const career = { ...played.career, events: played.career.events.map((event) => ({ ...event, trust: 50 })) };
    const missed = career.objective.targetPlace + 1;
    const all = settleCareer(career, next.world, missed, 2, createRng(1), undefined, undefined, [true, true]);
    const none = settleCareer(career, next.world, missed, 2, createRng(1), undefined, undefined, [false, false]);
    expect(all.trust - none.trust).toBe(2 * (GOAL_TRUST.high + GOAL_TRUST.medium));

    const save = { seed: 2026, clubId: own, season: next, dataset };
    const back = parseSave(serializeSave(save)).season;
    expect(back.career.objective.goals).toEqual(next.career.objective.goals);
    expect(back.history.at(-1)?.goals).toEqual(next.history.at(-1)?.goals);
  }, 120_000);
});
