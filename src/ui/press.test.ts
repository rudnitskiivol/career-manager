import { describe, expect, it } from 'vitest';
import type { Fixture, PressQuestion } from '@core/index';
import { PRESS_ANSWERS, PRESS_TOPICS } from '@core/index';
import type { PressScene } from './press.ts';
import { pressAnswerText, pressQuestionText } from './press.ts';

const scene = (outcome: PressScene['outcome'], homeGoals: number, awayGoals: number, ordinal: number): PressScene => ({
  fixture: { id: 'f', homeId: 'own', awayId: 'rival', round: 5, date: 30, competitionId: 'd1', result: { homeGoals, awayGoals } } as Fixture,
  outcome,
  clubs: new Map(),
  clubId: 'own',
  ordinal,
});

const SCORES = [
  ['win', 3, 0],
  ['win', 1, 0],
  ['draw', 1, 1],
  ['loss', 0, 1],
  ['loss', 0, 3],
] as const;

describe('слова пресс-конференции', () => {
  it('на каждый повод — три разные формулировки по кругу, ответы не пустые и не повторяются', () => {
    for (const [outcome, home, away] of SCORES) {
      for (const topic of PRESS_TOPICS) {
        const question: PressQuestion = { topic, playerName: 'Marco Calvo', value: 4 };
        const texts = [0, 1, 2].map((ordinal) => pressQuestionText(question, scene(outcome, home, away, ordinal)));
        expect(new Set(texts).size, `${topic} ${outcome}`).toBe(3);
        expect(pressQuestionText(question, scene(outcome, home, away, 3))).toBe(texts[0]);
        // Подставлено всё: ни пустого текста, ни забытой фигурной скобки.
        const answers = PRESS_ANSWERS.map((answer) => pressAnswerText(question, scene(outcome, home, away, 0), answer));
        expect(new Set(answers).size, `${topic} ${outcome}`).toBe(PRESS_ANSWERS.length);
        for (const text of [...texts, ...answers]) expect(text).toMatch(/^[^{}]+$/);
      }
    }
  });
});
