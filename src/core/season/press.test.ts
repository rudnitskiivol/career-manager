import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { matchOutcome } from '../career/trust.ts';
import { advanceDay, playRound } from './day.ts';
import type { PressAnswer } from './press.ts';
import { answerConference, PRESS_ANSWERS, PRESS_EFFECTS, pressWorthy } from './press.ts';
import type { SeasonState } from './season.ts';
import { createSeason } from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);

const squadMorale = (state: SeasonState) =>
  (state.league.clubs.find((club) => club.id === state.managedClubId) as Club).squad.map(
    (player) => player.morale,
  );

/** Первый тур, после которого пресса собирается, и день после него. */
function firstConference(): SeasonState {
  let state = fresh;
  for (let round = 0; round < 10; round += 1) {
    state = playRound(state);
    const next = advanceDay(state).season;
    if (next.conferences.length > 0) return next;
  }
  throw new Error('За 10 туров пресса так и не собралась');
}

describe('пресс-конференция', () => {
  it('собирается после разгромов и раз в пять туров', () => {
    expect(pressWorthy(3, 1, 1)).toBe(true);
    expect(pressWorthy(0, 2, 1)).toBe(true);
    expect(pressWorthy(1, 0, 3)).toBe(false);
    expect(pressWorthy(1, 1, 5)).toBe(true);
  });

  it('приходит письмом со сроком на следующий день после матча', () => {
    const state = firstConference();
    const conference = state.conferences[0];
    const letter = state.mail.letters.find((one) => one.offerId === conference?.id);
    expect(letter).toMatchObject({ kind: 'press-conference', fixtureId: conference?.fixtureId });
    expect(letter?.dueDay).toBeGreaterThanOrEqual(state.date);
  });

  it('ответ сдвигает мораль состава и доверие по таблице, молчание ничего не меняет', () => {
    const state = firstConference();
    const conference = state.conferences[0] as { id: string; fixtureId: string };
    const fixture = state.fixtures.find((one) => one.id === conference.fixtureId);
    const outcome = matchOutcome(fixture as NonNullable<typeof fixture>, state.managedClubId);
    expect(outcome).toBeDefined();
    for (const answer of PRESS_ANSWERS as readonly PressAnswer[]) {
      const effect = PRESS_EFFECTS[outcome as 'win' | 'draw' | 'loss'][answer];
      const after = answerConference(state, conference.id, answer);
      expect(after.conferences).toEqual([]);
      expect(after.career.trust).toBe(Math.min(Math.max(state.career.trust + effect.trust, 0), 100));
      const before = squadMorale(state);
      squadMorale(after).forEach((morale, index) => {
        expect(morale).toBe(Math.min(Math.max((before[index] as number) + effect.morale, 0), 100));
      });
    }
    expect(answerConference(state, 'нет-такой', 'praise')).toBe(state);
  });

  it('уместность зависит от результата', () => {
    expect(PRESS_EFFECTS.win.praise.morale).toBeGreaterThan(PRESS_EFFECTS.win.demand.morale);
    expect(PRESS_EFFECTS.loss.demand.morale).toBeGreaterThan(PRESS_EFFECTS.loss.praise.morale);
    for (const outcome of ['win', 'draw', 'loss'] as const) {
      expect(PRESS_EFFECTS[outcome].silent).toEqual({ morale: 0, trust: 0 });
    }
  });
});
