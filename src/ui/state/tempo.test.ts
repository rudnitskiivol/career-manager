import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import type { SeasonState } from '@core/index';
import {
  continueToStop,
  createSeason,
  generateLeague,
  isMatchDay,
  MINUTES_PER_MATCH,
  parseLeagueDataset,
  playRound,
  simToEvent,
  toMatchDay,
} from '@core/index';
import type { Paced } from './tempo.ts';
import { busyDelay, scoreAt, simulatedFixture, skipBusy, stepBusy } from './tempo.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 2026);
const fresh = createSeason(league, 2026);
const clubId = fresh.managedClubId;
// Первый тур сыгран: до следующей остановки идут несколько дней.
const afterRound = playRound(fresh);

/** Шаги до конца симуляции; число шагов нужно проверкам темпа. */
function runOut(start: Paced): { paced: Paced; steps: number } {
  let paced = start;
  let steps = 0;
  while (paced.busy !== undefined) {
    paced = stepBusy(paced);
    steps += 1;
  }
  return { paced, steps };
}

describe('темп симуляции', () => {
  it('пошаговое «Продолжить» приходит туда же, что и мгновенное', () => {
    const start: Paced = { season: afterRound, stop: undefined, busy: { kind: 'days', fromDay: afterRound.date } };
    const { paced, steps } = runOut(start);
    const instant = continueToStop(afterRound);
    expect(paced.season).toEqual(instant.season);
    expect(paced.stop).toBe(instant.stop);
    // По шагу на день: экран успевает показать каждую дату.
    expect(steps).toBeGreaterThan(1);
    expect(steps).toBe(instant.season.date - afterRound.date);
  });

  it('прерванное «Продолжить» досчитывается до той же остановки', () => {
    const half = stepBusy({ season: afterRound, stop: undefined, busy: { kind: 'days', fromDay: afterRound.date } });
    expect(half.busy).toBeDefined();
    const skipped = skipBusy(half);
    expect(skipped.busy).toBeUndefined();
    expect(skipped.season).toEqual(continueToStop(afterRound).season);
  });

  it('матч доигрывает часы до 90-й минуты и отдаёт заранее посчитанный тур', () => {
    const day = toMatchDay(fresh);
    expect(isMatchDay(day)).toBe(true);
    const target = playRound(day);
    const fixture = simulatedFixture(day, target, clubId);
    expect(fixture?.result).toBeDefined();
    const { paced, steps } = runOut({
      season: day,
      stop: undefined,
      busy: { kind: 'match', minute: 0, target, fixture },
    });
    expect(paced.season).toBe(target);
    expect(steps).toBeGreaterThan(MINUTES_PER_MATCH / 10);
  });

  it('счёт по минутам растёт и к свистку равен итогу', () => {
    const day = toMatchDay(fresh);
    const fixture = simulatedFixture(day, playRound(day), clubId);
    if (fixture?.result === undefined) throw new Error('нет матча');
    let previous = { home: 0, away: 0 };
    for (let minute = 0; minute <= MINUTES_PER_MATCH; minute += 5) {
      const now = scoreAt(fixture, minute);
      expect(now.home).toBeGreaterThanOrEqual(previous.home);
      expect(now.away).toBeGreaterThanOrEqual(previous.away);
      previous = now;
    }
    expect(scoreAt(fixture, MINUTES_PER_MATCH)).toEqual({
      home: fixture.result.homeGoals,
      away: fixture.result.awayGoals,
    });
  });

  it('«До события» тур за туром совпадает с мгновенным и останавливается по просьбе', () => {
    const start: Paced = { season: fresh, stop: undefined, busy: { kind: 'season', fromRound: 1 } };
    const { paced, steps } = runOut(start);
    const instant = simToEvent(fresh);
    expect(paced.season).toEqual(instant.season);
    expect(paced.stop).toBe(instant.stop);
    expect(steps).toBeGreaterThan(1);
    const stopped: SeasonState = skipBusy(stepBusy(start)).season;
    expect(stopped.nextRound).toBe(2);
  });

  it('мгновенный темп не ждёт, неспешный ждёт дольше обычного', () => {
    const busy = { kind: 'days', fromDay: 0 } as const;
    expect(busyDelay(busy, 'instant')).toBe(0);
    expect(busyDelay(busy, 'slow')).toBeGreaterThan(busyDelay(busy, 'normal'));
  });
});
