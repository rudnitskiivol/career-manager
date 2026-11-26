import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { divisionTransferBudget, generateLeague } from '../model/generate.ts';
import type { Club, World } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV30 } from '../save/testing.ts';
import { allDivisions } from '../world/world.ts';
import { playRound, playSeason } from './day.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';
import {
  EMPTY_FINANCE,
  fillPct,
  financeSummary,
  FILL_MAX_PCT,
  FILL_MIN_PCT,
  gateRevenue,
  gateToBudget,
  leaguePrize,
  rebalanceBudget,
  WAGE_TO_TRANSFER,
} from './finance.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;

function clubOf(state: SeasonState, id: string): Club {
  return state.world.clubs.find((club) => club.id === id) as Club;
}

function tierOf(source: World, id: string): number {
  return allDivisions(source).find((division) => division.clubIds.includes(id))?.tier ?? 1;
}

describe('выручка матчей', () => {
  it('заполняемость растёт с репутацией в пределах, билеты дешевеют вниз по пирамиде', () => {
    const club = clubOf(fresh, own);
    expect(fillPct({ ...club, reputation: 1 })).toBe(Math.max(50, FILL_MIN_PCT));
    expect(fillPct({ ...club, reputation: 100 })).toBe(FILL_MAX_PCT);
    expect(gateRevenue({ ...club, stadiumCapacity: 60_000 }, 1)).toBeGreaterThan(gateRevenue({ ...club, stadiumCapacity: 20_000 }, 1));
    expect(gateRevenue(club, 1)).toBeGreaterThan(gateRevenue(club, 2));
    expect(gateRevenue(club, 4)).toBe(gateRevenue(club, 6));
  });

  it('домашний тур пополняет бюджет хозяина и пишется в журнал', () => {
    let state = fresh;
    // До первого домашнего тура клуба.
    for (let round = 0; round < 4 && !state.finance.entries.some((entry) => entry.kind === 'gate'); round += 1) {
      state = playRound(state);
    }
    const gate = state.finance.entries.filter((entry) => entry.kind === 'gate');
    expect(gate.length).toBeGreaterThan(0);
    expect(gate[0]?.amount).toBe(gateToBudget(clubOf(fresh, own), tierOf(fresh.world, own)));
  });

  it('калибровка: за сезон выручка — 10–20% стартового бюджета у высшего дивизиона, ниже — больше', () => {
    const share = (tier: number) => {
      const shares = world.clubs
        .filter((club) => tierOf(world, club.id) === tier)
        .map((club) => {
          const games = allDivisions(world).find((division) => division.clubIds.includes(club.id))!.clubIds.length - 1;
          return (gateToBudget(club, tier) * games * 100) / Math.max(divisionTransferBudget(club.reputation, tier), 1);
        })
        .sort((a, b) => a - b);
      return shares[Math.trunc(shares.length / 2)] as number;
    };
    expect(share(1)).toBeGreaterThanOrEqual(10);
    expect(share(1)).toBeLessThanOrEqual(20);
    expect(share(2)).toBeGreaterThan(share(1));
  });
});

describe('призовые и перенос', () => {
  it('призовые: чемпиону больше всех, последнему — меньше; высший дивизион богаче', () => {
    expect(leaguePrize(1, 1, 20)).toBe(10_000_000);
    expect(leaguePrize(1, 20, 20)).toBe(500_000);
    expect(leaguePrize(2, 1, 24)).toBeLessThan(leaguePrize(1, 20, 20) * 10);
    expect(leaguePrize(1, 0, 20)).toBe(0);
  });

  it('межсезонье: журнал начинается с призовых, и они в бюджете', () => {
    const next = runOffseason(playSeason(fresh), dataset);
    const prize = next.finance.entries.find((entry) => entry.kind === 'prize');
    expect(prize?.amount).toBeGreaterThan(0);
    expect(next.finance.entries.every((entry) => entry.day === next.date)).toBe(true);
    const club = clubOf(next, own);
    const europe = next.finance.entries.filter((entry) => entry.kind === 'europe').reduce((sum, entry) => sum + entry.amount, 0);
    expect(club.budget.transfer).toBe(divisionTransferBudget(club.reputation, tierOf(next.world, own)) + (prize?.amount ?? 0) + europe);
  }, 60_000);

  it('перенос бюджета в обе стороны, без ухода в минус', () => {
    const before = clubOf(fresh, own).budget;
    const toWage = rebalanceBudget(fresh, 10_000);
    expect(toWage.error).toBeUndefined();
    expect(clubOf(toWage.season, own).budget).toEqual({
      transfer: before.transfer - 10_000 * WAGE_TO_TRANSFER,
      wage: before.wage + 10_000,
    });
    expect(toWage.season.finance.entries.at(-1)).toEqual({ day: fresh.date, kind: 'rebalance', amount: -10_000 * WAGE_TO_TRANSFER });
    const back = rebalanceBudget(toWage.season, -10_000);
    expect(clubOf(back.season, own).budget).toEqual(before);
    expect(financeSummary(back.season).rebalance).toBe(0);
    expect(rebalanceBudget(fresh, Math.trunc(before.transfer / WAGE_TO_TRANSFER) + 1).error).toBe('transfer');
    expect(rebalanceBudget(fresh, -(before.wage + 1)).error).toBe('wage');
    expect(rebalanceBudget(fresh, 0).error).toBe('amount');
  });
});

describe('устойчивость и сейв', () => {
  it('калибровка: средний трансферный бюджет на старте сезона за 10 сезонов в пределах ±25%; детерминизм', () => {
    const mean = (state: SeasonState) => state.world.clubs.reduce((sum, club) => sum + club.budget.transfer, 0) / state.world.clubs.length;
    let state = createSeason(worldOfDataset(dataset, generateLeague(dataset, 13)), 13);
    const start = mean(state);
    for (let year = 0; year < 10; year += 1) {
      state = runOffseason(playSeason(state), dataset);
      expect(Math.abs(mean(state) - start) * 100).toBeLessThanOrEqual(start * 25);
    }
  }, 300_000);

  it('журнал переживает сохранение, сейв версии 30 получает пустой', () => {
    const played = playRound(playRound(fresh));
    const game = { seed: 2026, clubId: own, season: played, dataset };
    expect(parseSave(serializeSave(game)).season.finance).toEqual(played.finance);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV30(root);
    root.version = 30;
    expect(parseSave(JSON.stringify(root)).season.finance).toEqual(EMPTY_FINANCE);
  });
});
