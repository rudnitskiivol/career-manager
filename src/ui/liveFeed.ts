/** Лента живого матча: события ядра вместе с ударами, которые голом не кончились. */
import type { MatchEvent, ShotOutcome, StoryShot } from '@core/index';

export type FeedItem =
  | { readonly type: 'event'; readonly event: MatchEvent }
  | {
      readonly type: 'shot';
      readonly minute: number;
      readonly clubId: string;
      readonly playerId: string;
      readonly outcome: Exclude<ShotOutcome, 'goal'>;
    };

export function feedMinute(item: FeedItem): number {
  return item.type === 'event' ? item.event.minute : item.minute;
}

/**
 * Порядок внутри минуты — как в движке: карточки и травмы с вынужденными
 * заменами, затем удары и голы, затем плановые замены.
 */
export function liveFeed(events: readonly MatchEvent[], shots: readonly StoryShot[]): FeedItem[] {
  const injured = new Set(events.filter((event) => event.kind === 'injury').map((event) => event.playerId));
  const rank = (item: FeedItem): number => {
    if (item.type === 'shot' || item.event.kind === 'goal') {
      return 1;
    }
    return item.event.kind === 'substitution' && !injured.has(item.event.replacedId ?? '') ? 2 : 0;
  };
  const items: FeedItem[] = events.map((event) => ({ type: 'event', event }));
  for (const shot of shots) {
    if (shot.outcome !== 'goal') {
      items.push({ type: 'shot', minute: shot.minute, clubId: shot.clubId, playerId: shot.playerId, outcome: shot.outcome });
    }
  }
  return items.sort((a, b) => feedMinute(a) - feedMinute(b) || rank(a) - rank(b));
}
