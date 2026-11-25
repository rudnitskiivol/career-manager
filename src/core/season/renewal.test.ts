import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { integrationOf } from '../chemistry/chemistry.ts';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague, squadStrength } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV28 } from '../save/testing.ts';
import { expectedRole } from '../transfer/talks.ts';
import { advanceDay, playRound, playSeason } from './day.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';
import {
  EMPTY_CONTRACTS,
  POACH_KEY_MARGIN,
  preContractDay,
  preContractOf,
  REFUSE_MORALE,
  RENEWAL_BLOCK_DAYS,
  renewalDemand,
  renewContract,
  signPreContract,
} from './renewal.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;

function clubOf(state: SeasonState, id: string): Club {
  return state.world.clubs.find((club) => club.id === id) as Club;
}

function playerOf(state: SeasonState, id: string): Player | undefined {
  return state.world.clubs.flatMap((club) => club.squad).find((player) => player.id === id);
}

/** Сезон, где у всего состава тренера контракт кончается этим летом. */
function expiringSeason(): SeasonState {
  return {
    ...fresh,
    world: {
      ...fresh.world,
      clubs: fresh.world.clubs.map((club) =>
        club.id === own
          ? {
              ...club,
              budget: { transfer: 200_000_000, wage: 5_000_000 },
              squad: club.squad.map((player) => ({ ...player, contract: { ...player.contract, untilSeason: 1 } })),
            }
          : club,
      ),
    },
  };
}

const target = [...clubOf(fresh, own).squad].sort((a, b) => b.overall - a.overall)[3] as Player;

function fairTerms(state: SeasonState, player: Player) {
  const role = expectedRole(player, clubOf(state, own));
  return { wage: renewalDemand(player, role, false), years: 3, role, bonus: 0 };
}

describe('продление', () => {
  it('игрок на своих условиях продлевается: срок со следующего сезона, ведомость платит разницу', () => {
    const state = expiringSeason();
    const player = playerOf(state, target.id) as Player;
    const terms = fairTerms(state, player);
    const step = renewContract(state, target.id, { ...terms, bonus: 100_000 });
    expect(step.reply.kind).toBe('signed');
    const signed = playerOf(step.season, target.id) as Player;
    expect(signed.contract).toEqual({ wage: terms.wage, untilSeason: 4, role: terms.role });
    const before = clubOf(state, own).budget;
    const after = clubOf(step.season, own).budget;
    expect(after.wage).toBe(before.wage - (terms.wage - player.contract.wage));
    expect(after.transfer).toBe(before.transfer - 100_000);
  });

  it('скупая зарплата съедает терпение: третий отказ — перерыв', () => {
    const state = expiringSeason();
    const player = playerOf(state, target.id) as Player;
    const low = { ...fairTerms(state, player), wage: 1000 };
    const first = renewContract(state, target.id, low);
    expect(first.reply).toMatchObject({ kind: 'rejected', reason: 'salary' });
    expect(first.reply.amount).toBe(fairTerms(state, player).wage);
    const second = renewContract(first.season, target.id, low);
    const third = renewContract(second.season, target.id, low);
    expect(third.reply.kind).toBe('walked-away');
    expect(renewContract(third.season, target.id, fairTerms(state, player)).reply.kind).toBe('blocked');
    const later = { ...third.season, date: third.season.date + RENEWAL_BLOCK_DAYS };
    expect(renewContract(later, target.id, fairTerms(state, player)).reply.kind).toBe('signed');
  });

  it('недовольный просит на 10% больше, совсем несчастный отказывается', () => {
    const player = playerOf(fresh, target.id) as Player;
    const role = expectedRole(player, clubOf(fresh, own));
    expect(renewalDemand({ ...player, morale: 40 }, role, false)).toBeGreaterThan(renewalDemand({ ...player, morale: 80 }, role, false));
    const sad: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id === own ? { ...club, squad: club.squad.map((one) => (one.id === target.id ? { ...one, morale: REFUSE_MORALE - 1 } : one)) } : club,
        ),
      },
    };
    expect(renewContract(sad, target.id, fairTerms(fresh, player)).reply.kind).toBe('refuses');
  });

  it('межсезонье: клуб тренера не продлевает сам — непродлённые уходят, продлённый остаётся', () => {
    const state = expiringSeason();
    const renewed = renewContract(state, target.id, fairTerms(state, playerOf(state, target.id) as Player)).season;
    const next = runOffseason(playSeason(renewed), dataset);
    const squad = clubOf(next, own).squad;
    expect(squad.some((player) => player.id === target.id)).toBe(true);
    const departed = next.history.at(-1)?.departures.filter((one) => one.clubId === own) ?? [];
    expect(departed.length).toBeGreaterThan(15);
    expect(departed.every((one) => one.reason !== 'released' || one.playerId !== target.id)).toBe(true);
    expect(next.contracts).toEqual(EMPTY_CONTRACTS);
  }, 120_000);
});

describe('предконтракты', () => {
  it('калибровка: за сезон ИИ уводит большинство сильных непродлённых, они уходят бесплатно', () => {
    const state = expiringSeason();
    const played = playSeason(state);
    const strength = squadStrength(clubOf(state, own));
    const strong = clubOf(state, own).squad.filter((player) => player.overall >= strength - POACH_KEY_MARGIN && player.retiring !== true);
    const poached = strong.filter((player) => preContractOf(played, player.id) !== undefined);
    expect(poached.length * 100).toBeGreaterThanOrEqual(strong.length * 60);
    expect(played.contracts.pre.every((one) => one.day >= preContractDay(1))).toBe(true);
    expect(played.mail.letters.filter((one) => one.kind === 'pre-contract').length).toBe(played.contracts.pre.length);
    expect(played.mail.letters.some((one) => one.kind === 'contracts-expiring' && one.day === preContractDay(1))).toBe(true);

    const agreed = played.contracts.pre[0];
    if (agreed === undefined) throw new Error('нет предконтрактов');
    expect(renewContract(played, agreed.playerId, fairTerms(played, playerOf(played, agreed.playerId) as Player)).reply.reason).toBe(
      'pre-agreed',
    );
    const next = runOffseason(played, dataset);
    const moved = clubOf(next, agreed.toClubId).squad.find((player) => player.id === agreed.playerId);
    expect(moved?.contract.wage).toBe(agreed.wage);
    expect(next.history.at(-1)?.departures.find((one) => one.playerId === agreed.playerId)?.reason).toBe('free-transfer');
  }, 120_000);

  it('предконтракт тренера: с 1 января, игрок приходит летом бесплатно', () => {
    const rich = expiringSeason();
    const seller = rich.world.clubs.find((club) => club.id !== own && club.reputation < clubOf(rich, own).reputation) as Club;
    const wanted = { ...(seller.squad[0] as Player), contract: { ...(seller.squad[0] as Player).contract, untilSeason: 1 } };
    const base: SeasonState = {
      ...rich,
      world: {
        ...rich.world,
        clubs: rich.world.clubs.map((club) =>
          club.id === seller.id ? { ...club, squad: club.squad.map((one) => (one.id === wanted.id ? wanted : one)) } : club,
        ),
      },
    };
    const terms = fairTerms(base, wanted);
    expect(signPreContract(base, wanted.id, terms).reply.reason).toBe('too-early');
    let january = base;
    while (january.date < preContractDay(1)) {
      const step = advanceDay(january);
      january = step.stop === 'match-day' ? playRound(january) : step.season;
    }
    const signed = signPreContract(january, wanted.id, terms);
    expect(signed.reply.kind).toBe('signed');
    expect(preContractOf(signed.season, wanted.id)?.toClubId).toBe(own);

    // Сохранение держит предконтракт; сейв версии 28 получает пустые контракты.
    const game = { seed: 2026, clubId: own, season: signed.season, dataset };
    expect(parseSave(serializeSave(game)).season.contracts).toEqual(signed.season.contracts);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV28(root);
    root.version = 28;
    expect(parseSave(JSON.stringify(root)).season.contracts).toEqual(EMPTY_CONTRACTS);

    const next = runOffseason(playSeason(signed.season), dataset);
    const arrived = clubOf(next, own).squad.find((player) => player.id === wanted.id);
    expect(arrived?.contract.wage).toBe(terms.wage);
    expect(clubOf(next, seller.id).squad.some((player) => player.id === wanted.id)).toBe(false);
    expect(integrationOf(arrived as Player)).toBeLessThanOrEqual(1000);
  }, 120_000);

  it('детерминизм: тот же сезон — те же предконтракты', () => {
    const state = expiringSeason();
    expect(playSeason(state).contracts).toEqual(playSeason(state).contracts);
  }, 120_000);
});

describe('запрос при продлении', () => {
  it('не растёт от продления к продлению: база — рыночная зарплата, нынешняя — только нижняя граница', () => {
    const state = expiringSeason();
    const player = playerOf(state, target.id) as Player;
    const terms = fairTerms(state, player);
    const once = renewContract(state, target.id, terms).season;
    const again = playerOf(once, target.id) as Player;
    expect(fairTerms(once, again).wage).toBe(terms.wage);
    expect(renewalDemand({ ...again, contract: { ...again.contract, wage: terms.wage * 3 } }, terms.role, false)).toBe(
      Math.ceil((terms.wage * 3) / 500) * 500,
    );
  });
});
