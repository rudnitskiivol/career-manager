import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { computeOverall } from '../model/rating.ts';
import type { Attributes, Player, Position, World } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { runOffseason } from './offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { AGING_RATE, agedAttributes, developPlayer, FULL_SEASON_MINUTES } from './progress.ts';
import { announceChancePct, RETIRE_BENCH, RETIRE_KEY_PLAYER, RETIRE_UNDER_CONTRACT, retireChancePct } from './contracts.ts';
import { announceRetirements, retirementDay } from './retirement.ts';
import { calendarDate } from '../time/date.ts';
import { marketEntries } from '../transfer/market.ts';
import { checkOffer } from '../transfer/offer.ts';
import type { Club } from '../model/types.ts';

const dataset = parseLeagueDataset(datasetJson);

const FLAT: Attributes = {
  pace: 80,
  shooting: 80,
  passing: 80,
  dribbling: 80,
  defending: 80,
  physical: 80,
  goalkeeping: 80,
};

function veteran(position: Position, age: number): Player {
  const world = worldOfDataset(dataset, generateLeague(dataset, 7));
  const base = world.clubs[0]?.squad[0] as Player;
  const overall = computeOverall(FLAT, position);
  return { ...base, position, altPositions: [], age, traits: [], attributes: FLAT, overall, potential: overall };
}

/** Средняя потеря силы за межсезонье по тысяче жребиев, в сотых. */
function averageLoss(player: Player, minutes: number): number {
  let total = 0;
  for (let seed = 1; seed <= 1000; seed += 1) {
    total += player.overall - developPlayer(player, minutes, 'balanced', createRng(seed)).overall;
  }
  return Math.round(total / 10);
}

describe('спад по атрибутам', () => {
  it('скорость стареет быстрее всех, вратарская игра — медленнее', () => {
    const aged = agedAttributes(FLAT, 3);
    expect(80 - aged.pace).toBeGreaterThan(80 - aged.physical);
    expect(80 - aged.physical).toBeGreaterThan(80 - aged.passing);
    // Вратарская игра стареет не быстрее отбора: с итерации 37 — наравне с ударом и пасом.
    expect(80 - aged.goalkeeping).toBeLessThanOrEqual(80 - aged.defending);
    expect(80 - aged.goalkeeping).toBeLessThan(80 - aged.pace);
    expect(AGING_RATE.pace).toBeGreaterThan(AGING_RATE.goalkeeping);
    expect(agedAttributes(FLAT, 0)).toBe(FLAT);
  });

  it('калибровка: вингер 33 лет сдаёт больше центрального защитника, вратарь — меньше всех', () => {
    const half = FULL_SEASON_MINUTES / 2 - 1;
    const winger = averageLoss(veteran('LW', 33), half);
    const back = averageLoss(veteran('CB', 33), half);
    const keeper = averageLoss(veteran('GK', 33), half);
    expect(winger).toBeGreaterThan(back);
    expect(back).toBeGreaterThan(keeper);
    // Средний спад полевого в третий год — около трёх пунктов, как до итерации.
    expect(back).toBeGreaterThanOrEqual(200);
    expect(winger).toBeLessThanOrEqual(450);
  });

  it('игра в основе смягчает спад, скамейка ускоряет', () => {
    const player = veteran('CM', 33);
    const starter = averageLoss(player, FULL_SEASON_MINUTES);
    const middle = averageLoss(player, FULL_SEASON_MINUTES / 3);
    const bench = averageLoss(player, 0);
    expect(starter).toBeLessThan(middle);
    expect(middle).toBeLessThan(bench);
  });

  it('после пика потенциал равен силе', () => {
    const older = developPlayer({ ...veteran('CB', 30), potential: 90 }, 1000, 'balanced', createRng(3));
    expect(older.potential).toBe(older.overall);
    const young = developPlayer({ ...veteran('CB', 22), potential: 90 }, 1000, 'balanced', createRng(3));
    expect(young.potential).toBe(90);
  });
});

describe('десять сезонов мира', () => {
  function meanOverall(world: World): number {
    const players = world.clubs.flatMap((club) => club.squad);
    return players.reduce((sum, player) => sum + player.overall, 0) / players.length;
  }

  it('калибровка: средняя сила лиги не уплывает больше чем на 2 пункта, на пенсию уходят в 34–37', () => {
    let season: SeasonState = createSeason(worldOfDataset(dataset, generateLeague(dataset, 11)), 11);
    const start = meanOverall(season.world);
    const means: number[] = [];
    for (let year = 0; year < 10; year += 1) {
      season = runOffseason(playSeason(season), dataset);
      means.push(meanOverall(season.world));
    }
    for (const mean of means) {
      expect(Math.abs(mean - start)).toBeLessThanOrEqual(2);
    }
    const retired = season.history.flatMap((summary) => summary.departures.filter((one) => one.reason === 'retired'));
    expect(retired.length).toBeGreaterThan(50);
    const age = retired.reduce((sum, one) => sum + one.age, 0) / retired.length;
    expect(age).toBeGreaterThanOrEqual(34);
    expect(age).toBeLessThanOrEqual(37);
  }, 300_000);
});

describe('объявление о завершении карьеры', () => {
  const world = worldOfDataset(dataset, generateLeague(dataset, 5));
  const club = world.clubs[0] as Club;

  it('объявления — 1 марта', () => {
    expect(calendarDate(retirementDay(1))).toEqual({ year: 2027, month: 3, day: 1 });
  });

  it('шанс: возраст следующего сезона, поправки за роль, скамейку и контракт', () => {
    const base = { ...(club.squad[0] as Player), age: 35, overall: 40, contract: { wage: 1000, untilSeason: 1 } };
    expect(announceChancePct({ ...base, age: 31 }, club, 50, 1)).toBe(0);
    expect(announceChancePct({ ...base, age: 39 }, club, 50, 1)).toBe(100);
    expect(announceChancePct(base, club, 50, 1)).toBe(retireChancePct(36));
    expect(announceChancePct(base, club, 10, 1)).toBe(retireChancePct(36) + RETIRE_BENCH);
    expect(announceChancePct({ ...base, overall: 99 }, club, 50, 1)).toBe(retireChancePct(36) + RETIRE_KEY_PLAYER);
    expect(announceChancePct({ ...base, contract: { wage: 1000, untilSeason: 3 } }, club, 50, 1)).toBe(
      retireChancePct(36) + RETIRE_UNDER_CONTRACT,
    );
  });

  it('объявивший не продаётся и уходит летом; объявления детерминированы', () => {
    const old = world.clubs.map((one) => ({
      ...one,
      squad: one.squad.map((player, index) => (index < 3 ? { ...player, age: 38 } : player)),
    }));
    const aged = { ...world, clubs: old };
    const first = announceRetirements(aged, [], [], 1);
    expect(first).toEqual(announceRetirements(aged, [], [], 1));
    // В 39 следующего сезона шанс — 100%: объявляют все трое у каждого клуба (и свои ветераны мира).
    const forced = old.flatMap((one) => one.squad.slice(0, 3).map((player) => player.id));
    const ids = new Set(first.announced.map((one) => one.player.id));
    expect(forced.every((id) => ids.has(id))).toBe(true);
    const retiring = first.announced[0]?.player as Player;
    expect(marketEntries(first.league, 'none').some((entry) => entry.player.id === retiring.id)).toBe(false);
    const seller = first.league.clubs.find((one) => one.squad.some((player) => player.id === retiring.id)) as Club;
    const buyer = first.league.clubs.find((one) => one.id !== seller.id) as Club;
    expect(
      checkOffer(first.league, {
        id: 'x',
        day: 1,
        kind: 'buy',
        playerId: retiring.id,
        fromClubId: seller.id,
        toClubId: buyer.id,
        fee: 0,
        wage: 0,
      }, false),
    ).toBe('retiring');
  });

  it('сезон: письмо своему клубу весной, уход в межсезонье', () => {
    const fresh = createSeason(world, 5);
    const own = fresh.managedClubId;
    const veteranId = (fresh.world.clubs.find((one) => one.id === own) as Club).squad[0]?.id as string;
    const old: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((one) =>
          one.id === own ? { ...one, squad: one.squad.map((player) => (player.id === veteranId ? { ...player, age: 39 } : player)) } : one,
        ),
      },
    };
    const played = playSeason(old);
    const letter = played.mail.letters.find((one) => one.kind === 'player-retiring' && one.playerId === veteranId);
    expect(letter?.day).toBe(retirementDay(1));
    const saved = parseSave(serializeSave({ seed: 5, clubId: own, season: played, dataset })).season;
    const kept = saved.world.clubs.flatMap((one) => one.squad).find((player) => player.id === veteranId);
    expect(kept?.retiring).toBe(true);
    const next = runOffseason(played, dataset);
    expect(next.world.clubs.some((one) => one.squad.some((player) => player.id === veteranId))).toBe(false);
    const departed = next.history.at(-1)?.departures.find((one) => one.playerId === veteranId);
    expect(departed?.reason).toBe('retired');
    // Сводка развития: оставшиеся игроки клуба с силой до и после, письмо о ней.
    const growth = next.history.at(-1)?.growth ?? [];
    const stayed = (next.world.clubs.find((one) => one.id === own) as Club).squad.filter((player) =>
      (played.world.clubs.find((one) => one.id === own) as Club).squad.some((was) => was.id === player.id),
    );
    expect(growth.length).toBe(stayed.length);
    for (let index = 1; index < growth.length; index += 1) {
      const prev = growth[index - 1] as { before: number; after: number };
      const cur = growth[index] as { before: number; after: number };
      expect(cur.after - cur.before).toBeLessThanOrEqual(prev.after - prev.before);
    }
    expect(next.mail.letters.some((one) => one.kind === 'development-summary')).toBe(true);
  });
});
