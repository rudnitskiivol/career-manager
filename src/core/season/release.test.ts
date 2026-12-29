import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { seasonStartDay } from '../time/date.ts';
import { canRelease, MIN_SQUAD_SIZE } from '../transfer/value.ts';
import { financeSummary } from './finance.ts';
import { freeAgentOf } from './freeAgents.ts';
import { contractWeeksLeft, releaseCost, releaseError, releasePlayer } from './release.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';
import { setListed } from './transfers.ts';

const dataset = parseLeagueDataset(datasetJson);
const fresh = createSeason(generateLeague(dataset, 1), 1);
const clubOf = (state: SeasonState) => state.world.clubs.find((club) => club.id === state.managedClubId)!;

const withClub = (state: SeasonState, change: (club: Club) => Club): SeasonState => ({
  ...state,
  world: { ...state.world, clubs: state.world.clubs.map((club) => (club.id === state.managedClubId ? change(club) : club)) },
});

/** Клуб, которому хватает на любую компенсацию. */
const rich = withClub(fresh, (club) => ({ ...club, budget: { ...club.budget, transfer: 1_000_000_000 } }));
const player = clubOf(rich).squad.find((one) => canRelease(clubOf(rich), one) && one.age < 30) as Player;

const patch = (state: SeasonState, change: Partial<Player>): SeasonState =>
  withClub(state, (club) => ({ ...club, squad: club.squad.map((one) => (one.id === player.id ? { ...one, ...change } : one)) }));

describe('расторжение контракта', () => {
  it('игрок становится свободным агентом, клуб платит остаток контракта', () => {
    const cost = releaseCost(player, rich.date);
    expect(cost).toBe(contractWeeksLeft(player, rich.date) * player.contract.wage);
    const { season, error } = releasePlayer(setListed(rich, player.id, 'sale', true), player.id);
    expect(error).toBeUndefined();
    const before = clubOf(rich);
    const after = clubOf(season);
    expect(after.squad.some((one) => one.id === player.id)).toBe(false);
    expect(after.tactics.lineup).not.toContain(player.id);
    expect(after.budget).toEqual({
      transfer: before.budget.transfer - cost,
      wage: before.budget.wage + player.contract.wage,
    });
    expect(freeAgentOf(season, player.id)?.since).toBe(rich.date);
    expect(season.transfer.saleList).toEqual([]);
    expect(financeSummary(season).release).toBe(-cost);
    expect(parseSave(serializeSave({ seed: 1, clubId: season.managedClubId, season, dataset })).season).toEqual(season);
  });

  it('остаток считается до конца последнего сезона контракта', () => {
    const last: Player = { ...player, contract: { ...player.contract, untilSeason: 1 } };
    const end = seasonStartDay(2);
    expect(contractWeeksLeft(last, end - 7)).toBe(1);
    expect(contractWeeksLeft(last, end - 8)).toBe(2);
    expect(contractWeeksLeft(last, end)).toBe(0);
    const longer: Player = { ...last, contract: { ...last.contract, untilSeason: 2 } };
    expect(contractWeeksLeft(longer, end - 7)).toBeGreaterThan(50);
  });

  it('ветеран не ищет клуб: в пул он не попадает', () => {
    const { season, error } = releasePlayer(patch(rich, { age: 36 }), player.id);
    expect(error).toBeUndefined();
    expect(freeAgentOf(season, player.id)).toBeUndefined();
  });

  it('отказы: чужой, арендованный, уходящий, малый состав, последний на позиции, нет денег', () => {
    const other = rich.world.clubs.find((club) => club.id !== rich.managedClubId) as Club;
    expect(releaseError(rich, (other.squad[0] as Player).id)).toBe('missing');
    expect(releaseError(patch(rich, { loan: { fromClubId: other.id } }), player.id)).toBe('loan');
    const leaving: SeasonState = {
      ...rich,
      contracts: {
        ...rich.contracts,
        pre: [
          { playerId: player.id, playerName: player.name, fromClubId: rich.managedClubId, toClubId: other.id, day: 0, wage: 1, role: 'rotation', untilSeason: 3 },
        ],
      },
    };
    expect(releaseError(leaving, player.id)).toBe('leaving');
    const small = withClub(rich, (club) => ({
      ...club,
      squad: [player, ...club.squad.filter((one) => one.id !== player.id)].slice(0, MIN_SQUAD_SIZE),
    }));
    expect(releaseError(small, player.id)).toBe('squad-small');
    const alone = withClub(rich, (club) => ({
      ...club,
      squad: club.squad.map((one) => (one.id === player.id || one.position !== player.position ? one : { ...one, position: player.position === 'CM' ? 'ST' : 'CM' })),
    }));
    expect(releaseError(alone, player.id)).toBe('position');
    const poor = withClub(rich, (club) => ({ ...club, budget: { ...club.budget, transfer: 0 } }));
    expect(releaseError(poor, player.id)).toBe('budget');
    expect(releasePlayer(poor, player.id).season).toBe(poor);
  });
});
