import { describe, expect, it } from 'vitest';
import type { MatchEvent, StoryShot } from '@core/index';
import { liveFeed } from './liveFeed.ts';

const event = (minute: number, kind: MatchEvent['kind'], playerId: string, replacedId?: string): MatchEvent => ({
  minute,
  kind,
  clubId: 'a',
  playerId,
  ...(replacedId === undefined ? {} : { replacedId }),
  homeGoals: 0,
  awayGoals: 0,
});
const shot = (minute: number, playerId: string, outcome: StoryShot['outcome']): StoryShot => ({ minute, clubId: 'a', playerId, outcome });

describe('лента живого матча', () => {
  it('удары встают между событиями, гол не повторяется ударом', () => {
    const feed = liveFeed(
      [event(5, 'yellow-card', 'y'), event(20, 'goal', 'g')],
      [shot(3, 's1', 'wide'), shot(20, 'g', 'goal'), shot(31, 's2', 'saved')],
    );
    expect(feed.map((item) => (item.type === 'event' ? item.event.kind : item.outcome))).toEqual([
      'wide',
      'yellow-card',
      'goal',
      'saved',
    ]);
  });

  it('внутри минуты: травма с заменой, удар, плановая замена', () => {
    const feed = liveFeed(
      [event(60, 'injury', 'x'), event(60, 'substitution', 'new', 'x'), event(60, 'substitution', 'fresh', 'tired')],
      [shot(60, 's', 'blocked')],
    );
    expect(feed.map((item) => (item.type === 'event' ? item.event.playerId : 'удар'))).toEqual(['x', 'new', 'удар', 'fresh']);
  });
});
