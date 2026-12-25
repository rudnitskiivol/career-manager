import { describe, expect, it } from 'vitest';
import { fullScore, outcomeFor, outcomeLabel, stopText } from './format.ts';

const match = (homeGoals: number, awayGoals: number, penalties?: { home: number; away: number }) => ({
  homeId: 'a',
  awayId: 'b',
  result: { homeGoals, awayGoals },
  ...(penalties === undefined ? {} : { penalties }),
});

describe('исход матча', () => {
  it('буквы те же, что в таблице: победа — «В», поражение — «П»', () => {
    expect((['win', 'draw', 'loss'] as const).map(outcomeLabel)).toEqual(['В', 'Н', 'П']);
  });

  it('счёт решает, ничья остаётся ничьёй', () => {
    expect(outcomeFor(match(2, 1), 'a')).toBe('win');
    expect(outcomeFor(match(2, 1), 'b')).toBe('loss');
    expect(outcomeFor(match(1, 1), 'a')).toBe('draw');
  });

  it('ничью с серией пенальти решает серия, и она видна в счёте', () => {
    const cup = match(0, 0, { home: 3, away: 4 });
    expect(outcomeFor(cup, 'a')).toBe('loss');
    expect(outcomeFor(cup, 'b')).toBe('win');
    expect(fullScore(cup)).toBe('0:0 (пен. 3:4)');
    expect(fullScore(match(2, 1))).toBe('2:1');
  });

  it('ответный матч еврокубка: серия по сумме не меняет исход самой игры', () => {
    expect(outcomeFor(match(1, 0, { home: 2, away: 4 }), 'a')).toBe('win');
  });
});

describe('остановка на обещании', () => {
  it('называет игрока; без имён — общий текст', () => {
    expect(stopText('pledge', { players: ['K. Seidel'] })).toContain('K. Seidel');
    expect(stopText('pledge')).toContain('обещание');
  });

  it('важный матч, серия и возвращение говорят, что случилось', () => {
    expect(stopText('big-match', { match: 'cup' })).toContain('кубка');
    expect(stopText('slump', { losses: 3 })).toMatch(/^3 поражения подряд/);
    expect(stopText('returned', { players: ['K. Seidel'] })).toMatch(/^K\. Seidel снова здоров /);
  });
});
