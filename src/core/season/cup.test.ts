import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { createRng } from '../random/rng.ts';
import { calendarDate, seasonEndDay, seasonStartDay, WEDNESDAY, weekday } from '../time/date.ts';
import { cupRoundDates, cupRounds, cupStanding, drawCup, nextCupTie } from './cup.ts';
import { advanceDay, continueToStop, playSeason } from './day.ts';
import type { CupState } from './cup.ts';
import type { SeasonState } from './season.ts';
import { clubCup, createSeason, isMatchDay, playMatchDay } from './season.ts';

const cupOf = (season: SeasonState): CupState => clubCup(season, 'cup') as CupState;

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const ids = league.clubs.map((club) => club.id);

/** Сезон по дням до 31 мая: кубок играется в шаге дня. */
function wholeSeason(state: SeasonState): SeasonState {
  let current = state;
  for (;;) {
    if (isMatchDay(current)) {
      current = playMatchDay(current);
      continue;
    }
    const step = continueToStop(current);
    current = step.season;
    if (step.stop === 'season-end') return current;
  }
}

const finished = wholeSeason(createSeason(league, 2026));

describe('положение клуба в кубке', () => {
  it('до первого раунда никто не выбыл: пара назначена или клуб ждёт жребия', () => {
    const cup = cupOf(createSeason(league, 2026));
    const entrants = [...cup.byes, ...cup.ties.flatMap((tie) => [tie.homeId, tie.awayId])];
    expect(cup.byes.length).toBeGreaterThan(0);
    for (const id of cup.byes) expect(cupStanding(cup, id)).toEqual({ state: 'waiting' });
    for (const id of entrants.filter((one) => !cup.byes.includes(one))) {
      expect(cupStanding(cup, id)).toEqual({ state: 'playing', round: 1 });
    }
    expect(cupStanding(cup, 'нет такого клуба')).toEqual({ state: 'absent' });
  });

  it('после финала один победитель, остальные участники выбыли', () => {
    const cup = cupOf(finished);
    const entrants = new Set(cup.ties.flatMap((tie) => [tie.homeId, tie.awayId]));
    const states = [...entrants].map((id) => cupStanding(cup, id).state);
    expect(states.filter((state) => state === 'winner')).toHaveLength(1);
    expect(states.filter((state) => state === 'out')).toHaveLength(entrants.size - 1);
  });
});

describe('сетка кубка', () => {
  it('20 клубов — пять раундов: предварительный, 1/8, 1/4, 1/2, финал', () => {
    expect(cupRounds(20)).toBe(5);
    expect(cupRounds(16)).toBe(4);
    expect(cupRounds(2)).toBe(1);
    expect(cupRounds(1)).toBe(0);
  });

  it('жребий детерминирован, лишние четыре пары играют предварительный раунд', () => {
    const cup = drawCup(ids, createRng(5), 1, 'cup', 'land');
    expect(cup).toEqual(drawCup(ids, createRng(5), 1, 'cup', 'land'));
    expect(cup.ties).toHaveLength(4);
    expect(cup.byes).toHaveLength(12);
    const all = [...cup.ties.flatMap((tie) => [tie.homeId, tie.awayId]), ...cup.byes];
    expect(new Set(all)).toEqual(new Set(ids));
  });

  it('раунды — по средам внутри сезона, финал в мае', () => {
    for (const seasonNo of [1, 2, 3]) {
      const dates = cupRoundDates(5, seasonNo);
      expect([...dates].sort((a, b) => a - b)).toEqual(dates);
      for (const day of dates) {
        expect(weekday(day)).toBe(WEDNESDAY);
        expect(day).toBeGreaterThan(seasonStartDay(seasonNo));
        expect(day).toBeLessThan(seasonEndDay(seasonNo));
      }
      expect(calendarDate(dates[4] as number).month).toBe(5);
    }
  });
});

describe('кубок за сезон', () => {
  it('разыгрывается до финала, у каждой пары победитель, ничьи — по пенальти', () => {
    const cup = cupOf(finished);
    expect(cup.winnerId).toBeDefined();
    expect(cup.ties).toHaveLength(4 + 8 + 4 + 2 + 1);
    for (const tie of cup.ties) {
      expect(tie.winnerId, tie.id).toBeDefined();
      expect([tie.homeId, tie.awayId]).toContain(tie.winnerId);
      const result = tie.result;
      if (result !== undefined && result.homeGoals === result.awayGoals) {
        expect(tie.penalties, tie.id).toBeDefined();
        const penalties = tie.penalties as { home: number; away: number };
        expect(penalties.home).not.toBe(penalties.away);
        expect(tie.winnerId).toBe(penalties.home > penalties.away ? tie.homeId : tie.awayId);
      }
    }
    const final = cup.ties.at(-1);
    expect(final?.winnerId).toBe(cup.winnerId);
  });

  it('проигравший выбывает: в следующем раунде только победители', () => {
    const { ties } = cupOf(finished);
    for (let round = 2; round <= 5; round += 1) {
      const previousWinners = new Set(ties.filter((tie) => tie.round === round - 1).map((tie) => tie.winnerId));
      const losers = ties
        .filter((tie) => tie.round === round - 1)
        .map((tie) => (tie.winnerId === tie.homeId ? tie.awayId : tie.homeId));
      for (const tie of ties.filter((one) => one.round === round)) {
        expect(losers).not.toContain(tie.homeId);
        expect(losers).not.toContain(tie.awayId);
        if (round > 2) {
          expect(previousWinners.has(tie.homeId) && previousWinners.has(tie.awayId)).toBe(true);
        }
      }
    }
  });

  it('клуб тренера получает письма о матчах и жребии кубка', () => {
    const managed = finished.managedClubId;
    const played = cupOf(finished).ties.filter((tie) => tie.homeId === managed || tie.awayId === managed);
    const results = finished.mail.letters.filter((letter) => letter.kind === 'cup-result');
    expect(results).toHaveLength(played.length);
    expect(nextCupTie(cupOf(finished), managed)).toBeUndefined();
  });

  it('детерминирован по seed и совпадает при быстрой симуляции туров', () => {
    expect(cupOf(wholeSeason(createSeason(league, 2026)))).toEqual(cupOf(finished));
    // Быстрая симуляция идёт через те же шаги дня: кубок до последнего тура тот же.
    const quick = playSeason(createSeason(league, 2026));
    const playedQuick = cupOf(quick).ties.filter((tie) => tie.date <= quick.date);
    expect(playedQuick).toEqual(cupOf(finished).ties.filter((tie) => tie.date <= quick.date));
  });

  it('обладатель кубка попадает в итоги, новый сезон тянет новый жребий', () => {
    const next = runOffseason(finished, dataset);
    expect(next.history.at(-1)?.cupWinnerId).toBe(cupOf(finished).winnerId);
    expect(cupOf(next).ties.length).toBeGreaterThan(0);
    expect(cupOf(next).winnerId).toBeUndefined();
    expect(cupOf(next).ties.every((tie) => tie.date > next.date)).toBe(true);
  });

  it('день без кубка кубок не трогает', () => {
    const fresh = createSeason(league, 2026);
    const step = advanceDay(playMatchDay(fresh));
    expect(cupOf(step.season)).toEqual(cupOf(fresh));
  });
});
