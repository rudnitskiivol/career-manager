import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { fixturesOfRound, generateSchedule } from '../league/schedule.ts';
import { simulateFixtureReports } from '../match/minutes.ts';
import { createRng } from '../random/rng.ts';
import type { Club } from '../model/types.ts';
import { runMarketRound } from '../transfer/ai.ts';
import { EMPTY_TRANSFER_STATE } from '../transfer/types.ts';
import {
  clubOf,
  createSeason,
  fixturesOfClub,
  isSeasonFinished,
  lastFixtureFor,
  nextFixtureFor,
  playRound,
  playSeason,
  seasonRoundCount,
  seasonTable,
} from './season.ts';
import type { LiveRound } from './live.ts';
import {
  advanceLive,
  applyLiveRound,
  finishLive,
  isLiveFinished,
  liveBench,
  liveSlots,
  liveSnapshot,
  liveSubsLeft,
  liveSubstitute,
  restoreLive,
  startLiveRound,
} from './live.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);
const finished = playSeason(fresh);

describe('createSeason', () => {
  it('детерминирован по seed', () => {
    expect(createSeason(league, 5)).toEqual(createSeason(league, 5));
  });

  it('календарь без результатов, следующий тур первый', () => {
    expect(fresh.fixtures).toHaveLength(380);
    expect(fresh.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);
    expect(fresh.nextRound).toBe(1);
    expect(seasonRoundCount(fresh)).toBe(38);
    expect(isSeasonFinished(fresh)).toBe(false);
  });

  it('не меняет переданное состояние', () => {
    const copy = createSeason(league, 2026);
    playRound(copy);
    expect(copy).toEqual(fresh);
  });
});

describe('playRound', () => {
  it('сдвигает текущий день на дату сыгранного тура', () => {
    expect(fresh.date).toBe(0);
    let state = fresh;
    for (let round = 1; round <= 5; round += 1) {
      state = playRound(state);
      expect(state.date).toBe(fixturesOfRound(state.fixtures, round)[0]?.date);
    }
    expect(finished.date).toBe(Math.max(...finished.fixtures.map((fixture) => fixture.date)));
  });

  it('проставляет результаты только текущего тура', () => {
    const after = playRound(fresh);
    expect(fixturesOfRound(after.fixtures, 1).every((f) => f.result !== undefined)).toBe(true);
    expect(fixturesOfRound(after.fixtures, 2).every((f) => f.result === undefined)).toBe(true);
    expect(after.nextRound).toBe(2);
  });

  // Со второго тура составы выходят с накопленной усталостью, поэтому сравнивать
  // с разовой симуляцией всего календаря можно только первый тур. Шаг рынка идёт
  // до матчей и тоже тянет из PRNG, поэтому здесь он воспроизводится вручную.
  it('первый тур совпадает с разовой симуляцией', () => {
    const rng = createRng(2026);
    const schedule = generateSchedule(
      league.clubs.map((club) => club.id),
      rng,
      1,
    );
    const market = runMarketRound(
      league,
      EMPTY_TRANSFER_STATE,
      1,
      rng,
      fresh.managedClubId,
    );
    const atOnce = simulateFixtureReports(
      market.league.clubs,
      fixturesOfRound(schedule, 1),
      rng,
    ).map((one) => one.fixture);
    expect(fixturesOfRound(playRound(fresh).fixtures, 1)).toEqual(atOnce);
  });

  it('фитнес падает у игравших и держится у не выходивших', () => {
    const after = playRound(fresh);
    const before = clubOf(fresh, (league.clubs[0] as Club).id) as Club;
    const now = clubOf(after, before.id) as Club;
    const involved = new Set([...before.tactics.lineup, ...before.tactics.bench]);
    const lowest = Math.min(...now.squad.map((player) => player.fitness));
    expect(lowest).toBeLessThan(100);
    for (const player of now.squad) {
      if (!involved.has(player.id)) {
        expect(player.fitness, player.id).toBe(100);
      }
    }
  });

  it('законченный сезон возвращается без изменений', () => {
    expect(isSeasonFinished(finished)).toBe(true);
    expect(playRound(finished)).toBe(finished);
  });
});

describe('playSeason', () => {
  it('все матчи сыграны, у каждого клуба 38 игр', () => {
    expect(finished.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
    for (const row of seasonTable(finished)) {
      expect(row.played).toBe(38);
    }
  });

  it('детерминирован по seed', () => {
    expect(playSeason(createSeason(league, 9))).toEqual(playSeason(createSeason(league, 9)));
  });

  // Равновесие восстановления: игрок основы за 38 туров не должен уйти в ноль,
  // иначе к концу сезона все составы играли бы на голом характере.
  it('к концу сезона фитнес не обрушивается', () => {
    for (const club of finished.league.clubs) {
      const fit = club.squad.filter((player) => player.fitness >= 60).length;
      expect(fit, club.id).toBeGreaterThanOrEqual(11);
      for (const player of club.squad) {
        expect(player.fitness, `${club.id}/${player.id}`).toBeGreaterThan(40);
      }
    }
  });

  it('статистика игроков накапливается по турам', () => {
    expect(fresh.playerStats).toHaveLength(0);
    const afterOne = playRound(fresh);
    expect(afterOne.playerStats.length).toBeGreaterThanOrEqual(220);
    expect(afterOne.playerStats.every((row) => row.matches === 1)).toBe(true);
    const minutes = afterOne.playerStats.reduce((sum, row) => sum + row.minutes, 0);
    expect(minutes).toBe(20 * 11 * 90);

    const leagueGoals = finished.fixtures.reduce(
      (sum, fixture) => sum + (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0),
      0,
    );
    const playerGoals = finished.playerStats.reduce((sum, row) => sum + row.goals, 0);
    expect(playerGoals).toBe(leagueGoals);
  });
});

describe('живой матч тура', () => {
  const started = startLiveRound(fresh) as LiveRound;

  it('начинается с нулевого счёта на матче управляемого клуба', () => {
    expect(started.fixtureId).toBe(nextFixtureFor(fresh, fresh.managedClubId)?.id);
    expect(started.match.minute).toBe(0);
    expect(started.match.homeGoals).toBe(0);
    expect(isLiveFinished(started)).toBe(false);
    expect(liveSlots(started)).toHaveLength(11);
    expect(liveSubsLeft(started)).toBe(3);
  });

  it('детерминирован по состоянию сезона', () => {
    expect(finishLive(startLiveRound(fresh) as LiveRound)).toEqual(
      finishLive(startLiveRound(fresh) as LiveRound),
    );
  });

  it('проведение по минуте совпадает с доигрыванием целиком', () => {
    let live = started;
    for (let minute = 1; minute <= 90; minute += 1) {
      live = advanceLive(live);
      expect(live.match.minute).toBe(minute);
    }
    expect(isLiveFinished(live)).toBe(true);
    expect(live).toEqual(finishLive(started));
  });

  it('замена выводит выбранного запасного и расходует лимит', () => {
    const live = advanceLive(started, 60);
    const incoming = liveBench(live)[0];
    const after = liveSubstitute(live, 10, 0);
    expect(liveSubsLeft(after)).toBe(liveSubsLeft(live) - 1);
    expect(liveSlots(after)[10]?.player.id).toBe(incoming?.id);
    expect(liveBench(after)).toHaveLength(liveBench(live).length - 1);
    expect(liveSlots(live)[10]?.player.id).not.toBe(incoming?.id);
  });

  it('недоигранный матч в тур не считается', () => {
    expect(() => applyLiveRound(fresh, started)).toThrow();
  });

  it('снимок восстанавливает матч вместе с заменой', () => {
    const live = liveSubstitute(advanceLive(started, 60), 10, 0);
    const restored = restoreLive(fresh, liveSnapshot(live));
    expect(restored).toEqual(live);
    expect(finishLive(restored as LiveRound)).toEqual(finishLive(live));
  });

  it('снимок чужого матча не восстанавливается', () => {
    expect(restoreLive(fresh, { ...liveSnapshot(started), fixtureId: 'нет-такого' })).toBeUndefined();
  });

  it('счёт живого матча попадает в тур, остальные матчи не меняются', () => {
    const live = finishLive(started);
    const after = applyLiveRound(fresh, live);
    const quick = playRound(fresh);
    expect(after.nextRound).toBe(2);
    for (const fixture of fixturesOfRound(after.fixtures, 1)) {
      if (fixture.id === live.fixtureId) {
        expect(fixture.result?.homeGoals).toBe(live.match.homeGoals);
        expect(fixture.result?.awayGoals).toBe(live.match.awayGoals);
        expect(fixture.events).toEqual(live.match.events);
      } else {
        expect(fixture).toEqual(
          fixturesOfRound(quick.fixtures, 1).find((one) => one.id === fixture.id),
        );
      }
    }
  });
});

describe('выборки по клубу', () => {
  const club = league.clubs[0] as Club;

  it('ближайший матч есть до старта и исчезает в конце', () => {
    expect(nextFixtureFor(fresh, club.id)?.round).toBe(
      fixturesOfClub(fresh, club.id)[0]?.round,
    );
    expect(nextFixtureFor(finished, club.id)).toBeUndefined();
  });

  it('последний сыгранный матч появляется после первого тура', () => {
    expect(lastFixtureFor(fresh, club.id)).toBeUndefined();
    const played = lastFixtureFor(playRound(fresh), club.id);
    expect(played?.round).toBe(1);
    expect(played?.result).toBeDefined();
  });

  it('у клуба 38 матчей в порядке туров', () => {
    const own = fixturesOfClub(fresh, club.id);
    expect(own.map((fixture) => fixture.round)).toEqual(
      [...own.map((fixture) => fixture.round)].sort((a, b) => a - b),
    );
    expect(own).toHaveLength(38);
  });
});
