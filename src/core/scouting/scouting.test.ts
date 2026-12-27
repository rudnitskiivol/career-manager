import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { LATE_PEAK_AGE } from '../model/traits.ts';
import type { Club, Player } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV24 } from '../save/testing.ts';
import { setManagedClub } from '../season/board.ts';
import { advanceDay, playRound, playSeason } from '../season/day.ts';
import { entryEstimate, fireNetworkScout, hireNetworkScout, playerEstimate, scoutedSearch, scoutPlayer } from '../season/network.ts';
import type { MarketEntry } from '../transfer/market.ts';
import { searchMarket } from '../transfer/market.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import {
  baseKnowledge,
  COUNTRY_KNOWLEDGE,
  dailyGain,
  DIVISION_KNOWLEDGE,
  EMPTY_SCOUTING,
  estimateOf,
  FULL_KNOWLEDGE,
  marketScoutFee,
  midpoint,
  MAX_MARKET_SCOUTS,
  OVERALL_RANGE,
  POTENTIAL_RANGE,
  reportDaysLeft,
} from './scouting.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;
const ownClub = fresh.world.clubs.find((club) => club.id === own) as Club;
const nation = ownClub.squad[0]?.nationality as string;
const homeCountry = fresh.world.countries.find((country) =>
  country.divisions.some((division) => division.clubIds.includes(own)),
);
const sameDivision = homeCountry?.divisions[0]?.clubIds.find((id) => id !== own) as string;
const sameCountry = homeCountry?.divisions[1]?.clubIds[0] as string;
const abroadClub = fresh.world.clubs.find(
  (club) => !homeCountry?.divisions.some((division) => division.clubIds.includes(club.id)),
) as Club;
const foreigner = [...abroadClub.squad].sort((a, b) => b.overall - a.overall)[0] as Player;

/** Сезон со скаутом уровня `level`, назначенным на иностранца. */
function scouted(level: number): SeasonState {
  const rich = {
    ...fresh,
    world: {
      ...fresh.world,
      clubs: fresh.world.clubs.map((club) =>
        club.id === own ? { ...club, budget: { ...club.budget, transfer: 100_000_000 } } : club,
      ),
    },
  };
  const hired = hireNetworkScout(rich, dataset, nation, level).season;
  return scoutPlayer(hired, hired.scouting.scouts[0]?.id as string, foreigner.id).season;
}

function advance(state: SeasonState, days: number): SeasonState {
  let current = state;
  const target = state.date + days;
  while (current.date < target) {
    const step = advanceDay(current);
    current = step.stop === 'match-day' ? playRound(current) : step.season;
  }
  return current;
}

describe('знание и диапазоны', () => {
  it('база по близости: свои, дивизион, страна, заграница', () => {
    expect(baseKnowledge(fresh.world, own, own)).toBe(FULL_KNOWLEDGE);
    expect(baseKnowledge(fresh.world, own, sameDivision)).toBe(DIVISION_KNOWLEDGE);
    expect(baseKnowledge(fresh.world, own, sameCountry)).toBe(COUNTRY_KNOWLEDGE);
    expect(baseKnowledge(fresh.world, own, abroadClub.id)).toBe(0);
  });

  it('диапазон всегда содержит истину и сужается со знанием до точного значения', () => {
    const players = fresh.world.clubs.flatMap((club) => club.squad).slice(0, 400);
    for (const player of players) {
      let previous = Number.POSITIVE_INFINITY;
      for (const pct of [0, 25, 50, 75, 99, 100]) {
        const estimate = estimateOf(player, pct);
        expect(estimate.overall.low).toBeLessThanOrEqual(player.overall);
        expect(estimate.overall.high).toBeGreaterThanOrEqual(player.overall);
        expect(estimate.potential.low).toBeLessThanOrEqual(player.potential);
        expect(estimate.potential.high).toBeGreaterThanOrEqual(player.potential);
        expect(estimate.value.low).toBeLessThanOrEqual(player.value);
        expect(estimate.value.high).toBeGreaterThanOrEqual(player.value);
        const width = estimate.overall.high - estimate.overall.low;
        expect(width).toBeLessThanOrEqual(Math.min(previous, OVERALL_RANGE));
        previous = width;
      }
      expect(estimateOf(player, 100)).toEqual({
        pct: 100,
        overall: { low: player.overall, high: player.overall },
        potential: { low: player.potential, high: player.potential },
        value: { low: player.value, high: player.value },
      });
    }
    // При нулевом знании диапазон в среднем широкий: истина не угадывается. Ветерану расти некуда.
    const potentialWidth = (player: Player) => estimateOf(player, 0).potential.high - estimateOf(player, 0).potential.low;
    const widths = players.filter((player) => player.age <= LATE_PEAK_AGE).map(potentialWidth);
    for (const player of players.filter((one) => one.age > LATE_PEAK_AGE && one.potential === one.overall)) {
      expect(potentialWidth(player)).toBeLessThanOrEqual(OVERALL_RANGE);
    }
    expect(Math.trunc(widths.reduce((sum, one) => sum + one, 0) / widths.length)).toBeGreaterThanOrEqual(POTENTIAL_RANGE - 5);
    // Истина не всегда посередине: положение зависит от игрока.
    const offsets = new Set(players.map((player) => player.overall - estimateOf(player, 0).overall.low));
    expect(offsets.size).toBeGreaterThan(8);
  });

  it('с отчётом диапазон сужается внутрь прежнего: верх не растёт, низ не падает', () => {
    for (const club of fresh.world.clubs.slice(0, 60)) {
      for (const player of club.squad) {
        let before = estimateOf(player, 0);
        for (const pct of [30, 50, 70, 100]) {
          const now = estimateOf(player, pct);
          expect(now.overall.low, `${player.id} ${pct}`).toBeGreaterThanOrEqual(before.overall.low);
          expect(now.overall.high, `${player.id} ${pct}`).toBeLessThanOrEqual(before.overall.high);
          before = now;
        }
      }
    }
  });

  it('оценка игрока своего клуба — точная', () => {
    const mine = ownClub.squad[0] as Player;
    expect(playerEstimate(fresh, mine.id)?.overall).toEqual({ low: mine.overall, high: mine.overall });
    expect(playerEstimate(fresh, foreigner.id)?.pct).toBe(0);
  });
});

describe('скауты рынка', () => {
  it('найм: плата, предел трёх, увольнение', () => {
    const rich = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id === own ? { ...club, budget: { ...club.budget, transfer: 10_000_000 } } : club,
        ),
      },
    };
    let state: SeasonState = rich;
    for (let index = 0; index < MAX_MARKET_SCOUTS; index += 1) {
      state = hireNetworkScout(state, dataset, nation, 3).season;
    }
    expect(state.scouting.scouts).toHaveLength(MAX_MARKET_SCOUTS);
    const club = state.world.clubs.find((one) => one.id === own) as Club;
    expect(club.budget.transfer).toBe(10_000_000 - MAX_MARKET_SCOUTS * marketScoutFee(3));
    expect(hireNetworkScout(state, dataset, nation, 1).error).toBe('scouts-full');
    expect(fireNetworkScout(state, state.scouting.scouts[0]?.id as string).season.scouting.scouts).toHaveLength(2);
    expect(state.rngState).toBe(fresh.rngState);
  });

  it('своего игрока разведывать нельзя', () => {
    const state = scouted(3);
    expect(scoutPlayer(state, state.scouting.scouts[0]?.id as string, ownClub.squad[0]?.id).error).toBe('own-player');
  });

  it('дни до отчёта: с нуля — как калибровка, с частичным знанием — меньше, при полном — ноль', () => {
    expect(reportDaysLeft(5, 0)).toBe(5);
    expect(reportDaysLeft(1, 0)).toBe(13);
    expect(reportDaysLeft(3, 60)).toBe(3);
    expect(reportDaysLeft(3, FULL_KNOWLEDGE)).toBe(0);
  });

  it('калибровка: уровень 5 доводит до отчёта за 5 дней, уровень 1 — за 13', () => {
    expect(Math.ceil(FULL_KNOWLEDGE / dailyGain(5))).toBe(5);
    expect(Math.ceil(FULL_KNOWLEDGE / dailyGain(1))).toBe(13);
    const before = advance(scouted(5), 4);
    expect(playerEstimate(before, foreigner.id)?.pct).toBeLessThan(FULL_KNOWLEDGE);
    const after = advance(before, 1);
    expect(playerEstimate(after, foreigner.id)?.pct).toBe(FULL_KNOWLEDGE);
    expect(after.scouting.scouts[0]?.playerId).toBeUndefined();
    expect(after.mail.letters.some((letter) => letter.kind === 'scout-player' && letter.playerId === foreigner.id)).toBe(true);
    const slow = advance(scouted(1), 12);
    expect(playerEstimate(slow, foreigner.id)?.pct).toBeLessThan(FULL_KNOWLEDGE);
  });

  it('разведка не сдвигает остальную симуляцию', () => {
    const plain = advance(fresh, 6);
    const busy = advance(scouted(5), 6);
    expect(busy.fixtures).toEqual(plain.fixtures);
    expect(busy.rngState).toBe(plain.rngState);
  });
});

describe('межсезонье, смена клуба, сейв', () => {
  const reported = advance(scouted(5), 5);

  it('межсезонье вдвое уменьшает накопленное знание', () => {
    const next = runOffseason(playSeason(reported), dataset);
    const knowledge = next.scouting.knowledge.find((one) => one.playerId === foreigner.id);
    expect(knowledge?.pct).toBe(FULL_KNOWLEDGE / 2);
  });

  it('смена клуба обнуляет сеть', () => {
    const other = reported.world.clubs.find((club) => club.id !== own) as Club;
    expect(setManagedClub(reported, other.id).scouting).toEqual(EMPTY_SCOUTING);
  });

  it('сеть переживает сохранение, сейв версии 24 получает пустую сеть', () => {
    const game = { seed: 2026, clubId: own, season: reported, dataset };
    expect(parseSave(serializeSave(game)).season.scouting).toEqual(reported.scouting);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV24(root);
    root.version = 24;
    expect(parseSave(JSON.stringify(root)).season.scouting).toEqual(EMPTY_SCOUTING);
  });
});

describe('поиск по оценке', () => {
  it('фильтр силы и сортировка идут по середине оценки, а не по истине', () => {
    const floor = 75;
    const found = scoutedSearch(fresh, { minOverall: floor, sort: 'overall' });
    expect(found.length).toBeGreaterThan(0);
    const mids = found.map((entry) => midpoint(entryEstimate(fresh, entry).overall));
    expect(mids.every((mid) => mid >= floor)).toBe(true);
    for (let index = 1; index < mids.length; index += 1) {
      expect(mids[index]).toBeLessThanOrEqual(mids[index - 1] as number);
    }
    // Истина и оценка расходятся: часть сильных по истине поиск тренера не находит, и наоборот.
    const truth = new Set(searchMarket(fresh.world, own, { minOverall: floor }).map((entry) => entry.player.id));
    const seen = new Set(found.map((entry) => entry.player.id));
    expect([...truth].some((id) => !seen.has(id)) || [...seen].some((id) => !truth.has(id))).toBe(true);
  });

  /** Где в среднем лежит истина внутри показанного диапазона: 0 — у дна, 1 — у верха. */
  const honesty = (entries: readonly MarketEntry[], key: 'overall' | 'potential'): number => {
    const parts = entries.flatMap((entry) => {
      const range = entryEstimate(fresh, entry)[key];
      return range.high === range.low ? [] : [((entry.player[key] - range.low) * 100) / (range.high - range.low)];
    });
    return parts.reduce((sum, one) => sum + one, 0) / parts.length;
  };

  it('верх выдачи не состоит из переоценённых: истина около середины диапазона', () => {
    // Калибровка: seed 2026 и 1, сильный и слабый клуб — 46–61; при равном размещении у первых ста было 11–19.
    for (const sort of ['overall', 'potential'] as const) {
      const top = scoutedSearch(fresh, { sort }).slice(0, 100);
      expect(honesty(top, sort), sort).toBeGreaterThanOrEqual(33);
      expect(honesty(top, sort), sort).toBeLessThanOrEqual(67);
    }
    expect(honesty(scoutedSearch(fresh, {}), 'overall')).toBeGreaterThanOrEqual(45);
    expect(honesty(scoutedSearch(fresh, {}), 'overall')).toBeLessThanOrEqual(63);
  });

  it('«в пределах бюджета» — и по настоящей цене, и по видимой, поэтому цена не выдаёт истину', () => {
    const limit = 8_000_000;
    const found = scoutedSearch(fresh, { maxPrice: limit, sort: 'overall' });
    expect(found.length).toBeGreaterThan(100);
    expect(found.every((entry) => entry.price <= limit)).toBe(true);
    expect(honesty(found.slice(0, 100), 'overall')).toBeGreaterThanOrEqual(35);
  });

  it('после отчёта скаута игрок ищется по точной силе', () => {
    const reported = advance(scouted(5), 5);
    const exact = scoutedSearch(reported, { minOverall: foreigner.overall, maxAge: foreigner.age, minAge: foreigner.age });
    expect(exact.some((entry) => entry.player.id === foreigner.id)).toBe(true);
    const above = scoutedSearch(reported, { minOverall: foreigner.overall + 1 });
    expect(above.some((entry) => entry.player.id === foreigner.id)).toBe(false);
  });
});
