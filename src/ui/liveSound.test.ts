import { describe, expect, it } from 'vitest';
import type { MatchEvent } from '@core/index';
import { crowdLevel, liveSounds } from './liveSound.ts';

const event = (minute: number, kind: MatchEvent['kind'], clubId: string): MatchEvent => ({
  minute,
  kind,
  clubId,
  playerId: `p${minute}`,
  homeGoals: 0,
  awayGoals: 0,
});

describe('звуки живого матча', () => {
  it('свой гол — рёв трибун, чужой — вздох, карточка и травма — свисток', () => {
    const before = { minute: 10, events: [] };
    expect(liveSounds(before, { minute: 11, events: [event(11, 'goal', 'own')] }, 'own')).toEqual(['goal']);
    expect(liveSounds(before, { minute: 11, events: [event(11, 'goal', 'rival')] }, 'own')).toEqual([
      'goal-against',
    ]);
    expect(liveSounds(before, { minute: 11, events: [event(11, 'yellow-card', 'rival')] }, 'own')).toEqual([
      'card',
    ]);
    expect(liveSounds(before, { minute: 11, events: [event(11, 'injury', 'own')] }, 'own')).toEqual(['injury']);
    expect(liveSounds(before, { minute: 11, events: [event(11, 'substitution', 'own')] }, 'own')).toEqual([]);
  });

  it('озвучиваются только новые события', () => {
    const old = [event(5, 'goal', 'own')];
    expect(liveSounds({ minute: 10, events: old }, { minute: 11, events: old }, 'own')).toEqual([]);
  });

  it('перерыв и конец матча — свистками', () => {
    expect(liveSounds({ minute: 44, events: [] }, { minute: 45, events: [] }, 'own')).toEqual(['half-time']);
    expect(liveSounds({ minute: 89, events: [] }, { minute: 90, events: [] }, 'own')).toEqual(['full-time']);
  });

  it('перемотка до конца — только финальный свисток', () => {
    const many = Array.from({ length: 6 }, (_, index) => event(20 + index, 'goal', 'own'));
    expect(liveSounds({ minute: 12, events: [] }, { minute: 90, events: many }, 'own')).toEqual(['full-time']);
    expect(liveSounds({ minute: 12, events: [] }, { minute: 40, events: many }, 'own')).toEqual([]);
  });

  it('много событий за минуту не превращаются в какофонию', () => {
    const burst = [event(30, 'goal', 'own'), event(30, 'yellow-card', 'rival'), event(30, 'injury', 'own')];
    expect(liveSounds({ minute: 29, events: [] }, { minute: 30, events: burst }, 'own')).toHaveLength(2);
  });

  it('стоящий матч молчит', () => {
    expect(liveSounds({ minute: 30, events: [] }, { minute: 30, events: [] }, 'own')).toEqual([]);
  });
});

describe('фон трибун', () => {
  it('растёт к концу матча и при равной борьбе, не выше 80', () => {
    expect(crowdLevel(0, 0, 0)).toBeLessThan(crowdLevel(85, 0, 0));
    expect(crowdLevel(60, 1, 1)).toBeGreaterThan(crowdLevel(60, 4, 0));
    for (let minute = 0; minute <= 90; minute += 15) {
      expect(crowdLevel(minute, 2, 2)).toBeLessThanOrEqual(80);
    }
  });
});
