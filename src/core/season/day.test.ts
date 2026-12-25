import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { clampInt } from '../model/rating.ts';
import type { League, Player } from '../model/types.ts';
import { calendarDate, seasonEndDay } from '../time/date.ts';
import { daysLeftInWindow } from '../transfer/window.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, isSeasonFinished, playMatchDay, seasonTable } from './season.ts';
import type { StopReason } from './day.ts';
import {
  advanceDay,
  continueToStop,
  KEY_INJURY_DAYS,
  playRound,
  playSeason,
  restDay,
  simToEvent,
  toMatchDay,
} from './day.ts';
import { recoveredFitness } from './fitness.ts';
import { losingStreak, LOUD_MARGIN, SLUMP_LOSSES } from './keyMatches.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);

/** Проход сезона одной кнопкой: «Продолжить», а в день тура — быстрая симуляция. */
function playByContinue(state: SeasonState): {
  season: SeasonState;
  stops: StopReason[];
  deadlineDays: number[];
} {
  let current = state;
  const stops: StopReason[] = [];
  const deadlineDays: number[] = [];
  for (;;) {
    if (isMatchDay(current)) {
      current = playMatchDay(current);
      continue;
    }
    const step = continueToStop(current);
    stops.push(step.stop);
    current = step.season;
    if ((step.stop === 'deadline' || step.stop === 'mail') && daysLeftInWindow(current.date) === 1) {
      deadlineDays.push(current.date);
    }
    if (step.stop === 'season-end') return { season: current, stops, deadlineDays };
  }
}

const byContinue = playByContinue(fresh);

function playersOf(current: League): Player[] {
  return current.clubs.flatMap((club) => club.squad);
}

describe('advanceDay', () => {
  it('детерминирован по seed', () => {
    const again = playByContinue(createSeason(league, 2026));
    expect(again).toEqual(byContinue);
    const other = playByContinue(createSeason(league, 2027));
    expect(seasonTable(other.season)).not.toEqual(seasonTable(byContinue.season));
  });

  it('не проходит мимо несыгранного тура', () => {
    expect(isMatchDay(fresh)).toBe(true);
    const step = advanceDay(fresh);
    expect(step.stop).toBe('match-day');
    expect(step.season).toBe(fresh);
  });

  it('в день тура время останавливается, вход не меняется', () => {
    const afterFirst = playMatchDay(fresh);
    const snapshot = JSON.stringify(afterFirst);
    const step = continueToStop(afterFirst);
    expect(JSON.stringify(afterFirst)).toBe(snapshot);
    expect(step.season.date).toBeGreaterThan(afterFirst.date);
    if (step.stop === 'match-day') {
      expect(isMatchDay(step.season)).toBe(true);
    }
  });

  it('сезон проходится одной кнопкой и останавливается 31 мая', () => {
    const { season, stops } = byContinue;
    expect(isSeasonFinished(season)).toBe(true);
    expect(season.date).toBe(seasonEndDay(1));
    expect(season.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
    // Первый тур — в день старта; к остальным 37 время подходит остановкой,
    // но в день тура письмо или дедлайн называются причиной раньше матча.
    expect(stops.filter((stop) => stop === 'match-day').length).toBeGreaterThan(30);
    expect(stops.at(-1)).toBe('season-end');
    const end = advanceDay(season);
    expect(end.stop).toBe('season-end');
    expect(end.season).toBe(season);
  });

  it('останавливается в последний день каждого окна и на входящих предложениях', () => {
    // Дедлайн называется причиной, если в тот же день не пришло письмо: письмо важнее.
    const { stops, deadlineDays } = byContinue;
    expect(deadlineDays).toHaveLength(2);
    expect(stops.filter((stop) => stop === 'deadline').length).toBeGreaterThanOrEqual(1);
    expect(stops).toContain('mail');
    let current = playMatchDay(fresh);
    while (current.date < seasonEndDay(1)) {
      const step = advanceDay(current);
      if (step.stop === 'deadline') {
        expect(daysLeftInWindow(step.season.date), `день ${step.season.date}`).toBe(1);
        expect([8, 1]).toContain(calendarDate(step.season.date).month);
      }
      if (step.stop === 'mail') {
        // Остановка на письме — всегда письмо этого дня, которое ждёт ответа.
        const fresh = step.season.mail.letters.filter((letter) => letter.day === step.season.date);
        expect(fresh.some((letter) => letter.dueDay !== undefined)).toBe(true);
      }
      current = isMatchDay(step.season) ? playMatchDay(step.season) : step.season;
    }
  });
});

describe('быстрая симуляция', () => {
  it('тур совпадает с проходом по дням до дня тура', () => {
    let state = fresh;
    for (let round = 1; round <= 6; round += 1) {
      let byDays = state;
      while (!isMatchDay(byDays)) {
        byDays = advanceDay(byDays).season;
      }
      byDays = playMatchDay(byDays);
      const quick = playRound(state);
      expect(quick, `тур ${round}`).toEqual(byDays);
      state = quick;
    }
  });

  it('сезон совпадает с прохождением через «Продолжить»', () => {
    const quick = playSeason(fresh);
    expect(toMatchDay(quick)).toBe(quick);
    expect(quick.fixtures).toEqual(byContinue.season.fixtures);
    expect(quick.transfer.deals).toEqual(
      byContinue.season.transfer.deals.filter((deal) => deal.day <= quick.date),
    );
  });
});

/** Проход сезона кнопкой «До события»: остановки с днём и письмами, пришедшими с прошлой. */
function playByEvents(state: SeasonState): {
  season: SeasonState;
  stops: { stop: StopReason; before: SeasonState; after: SeasonState }[];
} {
  let current = state;
  const stops: { stop: StopReason; before: SeasonState; after: SeasonState }[] = [];
  for (;;) {
    const step = simToEvent(current);
    stops.push({ stop: step.stop, before: current, after: step.season });
    current = step.season;
    if (step.stop === 'season-end') return { season: current, stops };
  }
}

const byEvents = playByEvents(fresh);

describe('«До события»', () => {
  it('детерминировано по seed и не меняет вход', () => {
    const snapshot = JSON.stringify(fresh);
    expect(playByEvents(createSeason(league, 2026))).toEqual(byEvents);
    expect(JSON.stringify(fresh)).toBe(snapshot);
  });

  it('сезон выходит тем же, что и через «Продолжить»', () => {
    expect(byEvents.season.date).toBe(seasonEndDay(1));
    expect(byEvents.season.fixtures).toEqual(byContinue.season.fixtures);
    expect(byEvents.season.transfer.deals).toEqual(byContinue.season.transfer.deals);
  });

  it('встаёт на окне, дедлайне и предложениях, но реже, чем идут туры', () => {
    // Письмо в день открытия окна или дедлайна важнее их самих, поэтому причины
    // собираются по нескольким сезонам: в одном предложение может совпасть с окном.
    const reasons: StopReason[] = [];
    // Калибровка: в прогонах seed 1–4 и 2026 — от 9 до 22 остановок на 38 туров.
    for (const seed of [2026, 1, 2]) {
      const stops = seed === 2026 ? byEvents.stops : playByEvents(createSeason(generateLeague(dataset, seed), seed)).stops;
      reasons.push(...stops.map((one) => one.stop));
      expect(stops.length, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      expect(stops.length, `seed ${seed}`).toBeLessThanOrEqual(30);
    }
    expect(reasons).toContain('window');
    expect(reasons).toContain('deadline');
    expect(reasons).toContain('mail');
    expect(reasons).not.toContain('match-day');
  });

  it('встаёт на долгой травме игрока стартового состава и на письме, ждущем ответа', () => {
    const stops = [byEvents, playByEvents(createSeason(generateLeague(dataset, 1), 1))].flatMap((run) => run.stops);
    expect(stops.some((one) => one.stop === 'key-injury')).toBe(true);
    for (const { stop, before, after } of stops) {
      const arrived = after.mail.letters.slice(before.mail.letters.length);
      if (stop === 'key-injury') {
        const club = after.world.clubs.find((one) => one.id === after.managedClubId);
        expect(
          arrived.some(
            (letter) =>
              letter.kind === 'player-injured' &&
              (letter.value ?? 0) >= KEY_INJURY_DAYS &&
              club?.squad.some((player) => player.id === letter.playerId),
          ),
        ).toBe(true);
      }
      if (stop === 'mail') {
        // Пресса — повод встать, только если матч был громким: разгром или серия поражений.
        const press = arrived.filter((letter) => letter.kind === 'press-conference').at(-1);
        const match = after.fixtures.find((one) => one.id === press?.fixtureId)?.result;
        const loud =
          press?.day === after.date &&
          match !== undefined &&
          (Math.abs(match.homeGoals - match.awayGoals) >= LOUD_MARGIN || (losingStreak(after) > 0 && losingStreak(after) % SLUMP_LOSSES === 0));
        expect(loud || arrived.some((letter) => letter.dueDay !== undefined && letter.kind !== 'press-conference')).toBe(true);
      }
    }
  });
});

describe('день отдыха', () => {
  it('травма заживает на день, фитнес растёт', () => {
    const tired = {
      ...league,
      clubs: league.clubs.map((club) => ({
        ...club,
        squad: club.squad.map((player) => ({ ...player, fitness: 60, injuryDaysLeft: 3 })),
      })),
    };
    const rested = playersOf(restDay(tired));
    for (const player of rested) {
      expect(player.injuryDaysLeft).toBe(2);
      expect(player.fitness).toBe(recoveredFitness(60));
    }
    expect(recoveredFitness(60)).toBeGreaterThan(60);
  });

  it('полностью здоровый состав не меняется', () => {
    expect(playersOf(restDay(league))).toEqual(playersOf(league));
  });

  it('неделя отдыха даёт прежнее потуровое восстановление с точностью до 2', () => {
    // Восстановление между турами до перехода на дни: +20 и четверть недобора.
    const weekly = (after: number) => clampInt(after + 20 + Math.trunc((100 - after) / 4), 0, 100);
    for (let after = 0; after <= 100; after += 1) {
      let fitness = after;
      for (let day = 0; day < 7; day += 1) fitness = recoveredFitness(fitness);
      expect(Math.abs(fitness - weekly(after)), `после матча ${after}`).toBeLessThanOrEqual(2);
    }
  });

  it('травма на 5 дней не пропускает тур через неделю, на 10 — пропускает', () => {
    let state = playMatchDay(fresh);
    const [first] = state.world.clubs;
    const [short, long] = (first?.squad ?? []) as Player[];
    state = {
      ...state,
      world: {
        ...state.world,
        clubs: state.world.clubs.map((club, index) =>
          index !== 0
            ? club
            : {
                ...club,
                squad: club.squad.map((player) =>
                  player.id === short?.id
                    ? { ...player, injuryDaysLeft: 5 }
                    : player.id === long?.id
                      ? { ...player, injuryDaysLeft: 10 }
                      : player,
                ),
              },
        ),
      },
    };
    const matchDay = toMatchDay(state);
    expect(matchDay.date - state.date).toBe(7);
    const squad = matchDay.world.clubs[0]?.squad ?? [];
    expect(squad.find((player) => player.id === short?.id)?.injuryDaysLeft).toBe(0);
    expect(squad.find((player) => player.id === long?.id)?.injuryDaysLeft).toBe(3);
  });
});

describe('рынок по дням', () => {
  it('за сезон лига совершает сопоставимое с прежним число сделок', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const played = playSeason(createSeason(generateLeague(dataset, seed), seed));
      // Раньше рынок выходил 3 клуба за тур в 4 + 4 тура окон: до 24 попыток.
      expect(played.transfer.deals.length, `seed ${seed}`).toBeGreaterThanOrEqual(3);
      expect(played.transfer.deals.length, `seed ${seed}`).toBeLessThanOrEqual(30);
    }
  });
});
