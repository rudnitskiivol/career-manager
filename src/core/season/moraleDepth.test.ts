import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Fixture, League, Player } from '../model/types.ts';
import type { MatchReport } from '../match/minutes.ts';
import { applyDeal } from '../transfer/apply.ts';
import { expectedRole } from '../transfer/talks.ts';
import { askingPrice, UNHAPPY_DISCOUNT_PCT } from '../transfer/value.ts';
import { playRound, playSeason } from './day.ts';
import {
  applyMatchMorale,
  corePlayers,
  MORALE_CALM,
  RENEWAL_MORALE,
  RIVAL_SIGNED_MORALE,
  SOLD_TEAMMATE_MORALE,
  TRANSFER_REQUEST_MORALE,
} from './morale.ts';
import { dressingRoom, moraleReasons } from './moraleReasons.ts';
import { matchDayLetters } from './mail.ts';
import { renewalDemand, renewContract } from './renewal.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;

function calm(club: Club, traits: (player: Player, index: number) => Player['traits'] = () => []): Club {
  return { ...club, squad: club.squad.map((player, index) => ({ ...player, morale: MORALE_CALM, traits: traits(player, index) })) };
}

function draw(home: Club, away: Club): Fixture {
  return { id: 'f', competitionId: 't', round: 1, date: 0, homeId: home.id, awayId: away.id, result: { homeGoals: 1, awayGoals: 1 } };
}

const report: MatchReport = { result: { homeGoals: 1, awayGoals: 1 }, events: [], players: [], homeShots: 0, awayShots: 0, homePossession: 50 };

describe('раздевалка', () => {
  const [a, b] = world.clubs as [Club, Club];

  it('довольный лидер поднимает команду, обиженный — тянет вниз', () => {
    const run = (leaderMorale: number) => {
      const home = calm(a, (_, index) => (index === 0 ? ['leader'] : []));
      const withLeader = { ...home, squad: home.squad.map((player, index) => (index === 0 ? { ...player, morale: leaderMorale } : player)) };
      const league: League = { id: 'l', name: 'l', clubs: [withLeader, calm(b)] };
      const next = applyMatchMorale(league, [draw(withLeader, b)], [report]);
      return next.clubs[0]?.squad[5]?.morale as number;
    };
    // Без лидера и при спокойном лидере сдвиг только от скамейки: сравниваем относительно.
    expect(run(100)).toBeGreaterThan(run(MORALE_CALM));
    expect(run(20)).toBeLessThan(run(MORALE_CALM));
  });

  it('с 1 января игрок основы с истекающим контрактом тревожится', () => {
    const home = calm(a);
    const core = [...corePlayers(home)][0] as string;
    const expiring = { ...home, squad: home.squad.map((player) => (player.id === core ? { ...player, contract: { ...player.contract, untilSeason: 1 } } : player)) };
    const league: League = { id: 'l', name: 'l', clubs: [expiring, calm(b)] };
    const morale = (contractsMatter: boolean) =>
      applyMatchMorale(league, [draw(expiring, b)], [report], { seasonNo: 1, contractsMatter }).clubs[0]?.squad.find(
        (player) => player.id === core,
      )?.morale as number;
    expect(morale(false) - morale(true)).toBe(1);
  });

  it('атмосфера — средняя мораль основы', () => {
    expect(dressingRoom(calm(a))).toBe(MORALE_CALM);
  });
});

describe('рынок и контракт', () => {
  it('продажа игрока основы задевает оставшихся, покупка сильнее — конкурента на позиции', () => {
    const seller = calm(world.clubs.find((club) => club.id !== own) as Club);
    const buyer = calm(world.clubs.find((club) => club.id === own) as Club);
    const star = [...seller.squad].sort((x, y) => y.overall - x.overall)[0] as Player;
    const rivals = buyer.squad.filter((player) => corePlayers(buyer).has(player.id) && player.position === star.position && player.overall < star.overall);
    const league: League = { id: 'l', name: 'l', clubs: [seller, buyer] };
    const after = applyDeal(league, {
      day: 1,
      kind: 'buy',
      playerId: star.id,
      playerName: star.name,
      fromClubId: seller.id,
      toClubId: buyer.id,
      fee: 0,
      wage: star.contract.wage,
    });
    expect(after.clubs[0]?.squad.every((player) => player.morale === MORALE_CALM + SOLD_TEAMMATE_MORALE)).toBe(true);
    for (const rival of rivals) {
      expect(after.clubs[1]?.squad.find((player) => player.id === rival.id)?.morale).toBe(MORALE_CALM + RIVAL_SIGNED_MORALE);
    }
  });

  it('несчастный игрок продаётся дешевле; продление радует', () => {
    const club = world.clubs.find((one) => one.id === own) as Club;
    const player = club.squad[0] as Player;
    const happy = askingPrice({ ...player, morale: 60 }, club);
    const unhappy = askingPrice({ ...player, morale: TRANSFER_REQUEST_MORALE - 1 }, club);
    expect(unhappy).toBeLessThan(happy);
    expect(happy - unhappy).toBeGreaterThanOrEqual(Math.trunc((player.value * UNHAPPY_DISCOUNT_PCT) / 100) - 25_000);

    const role = expectedRole(player, club);
    const terms = { wage: renewalDemand({ ...player, morale: 60 }, role, false), years: 2, role, bonus: 0 };
    const state: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((one) =>
          one.id === own
            ? { ...one, budget: { transfer: 10_000_000, wage: 5_000_000 }, squad: one.squad.map((p) => (p.id === player.id ? { ...p, morale: 60 } : p)) }
            : one,
        ),
      },
    };
    const step = renewContract(state, player.id, terms);
    expect(step.reply.kind).toBe('signed');
    const renewed = step.season.world.clubs.find((one) => one.id === own)?.squad.find((one) => one.id === player.id);
    expect(renewed?.morale).toBe(60 + RENEWAL_MORALE);
  });
});

describe('причины, письмо, калибровка', () => {
  it('у игрока видны причины морали; просьба о трансфере приходит письмом', () => {
    const played = playRound(playRound(fresh));
    const club = played.world.clubs.find((one) => one.id === own) as Club;
    const starter = club.tactics.lineup[0] as string;
    const reasons = moraleReasons(played, starter);
    expect(reasons.some((reason) => reason.kind === 'playtime' && reason.up)).toBe(true);

    // Мораль опустилась ниже порога — письмо о просьбе трансфера, причина видна.
    const sad = (morale: number): SeasonState => ({
      ...played,
      world: {
        ...played.world,
        clubs: played.world.clubs.map((one) =>
          one.id === own ? { ...one, squad: one.squad.map((p) => (p.id === starter ? { ...p, morale } : p)) } : one,
        ),
      },
    });
    const letters = matchDayLetters(sad(TRANSFER_REQUEST_MORALE), sad(TRANSFER_REQUEST_MORALE - 1));
    expect(letters.some((letter) => letter.kind === 'transfer-request' && letter.playerId === starter)).toBe(true);
    expect(matchDayLetters(sad(TRANSFER_REQUEST_MORALE - 1), sad(TRANSFER_REQUEST_MORALE - 2)).some((letter) => letter.kind === 'transfer-request')).toBe(false);
    expect(moraleReasons(sad(TRANSFER_REQUEST_MORALE - 1), starter).some((reason) => reason.kind === 'wants-out')).toBe(true);
  });

  it('калибровка: за сезон средняя мораль лиги в 55–75, ниже 40 — не больше 10%; детерминизм', () => {
    const played = playSeason(fresh);
    const players = played.world.clubs.flatMap((club) => club.squad);
    const mean = players.reduce((sum, player) => sum + player.morale, 0) / players.length;
    expect(mean).toBeGreaterThanOrEqual(55);
    expect(mean).toBeLessThanOrEqual(75);
    expect(players.filter((player) => player.morale < 40).length * 100).toBeLessThanOrEqual(players.length * 10);
    expect(playSeason(fresh).world.clubs.map((club) => club.squad.map((player) => player.morale))).toEqual(
      played.world.clubs.map((club) => club.squad.map((player) => player.morale)),
    );
  }, 120_000);
});
