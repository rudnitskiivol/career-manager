/**
 * Что звучит в живом матче между двумя его состояниями. Чистые функции: экран
 * сравнивает матч до и после хода и проигрывает то, что они вернут.
 */
import type { MatchEvent } from '@core/index';
import type { SoundId } from '@platform/index';

export interface LiveMoment {
  readonly minute: number;
  readonly events: readonly MatchEvent[];
}

export const HALF_TIME = 45;
export const FULL_TIME = 90;
/** Больше стольких минут за ход — перемотка: звучит только итог, а не каждое событие. */
export const FAST_FORWARD = 5;
/** Сколько событий одной минуты озвучивается: дальше звуки сливаются в шум. */
const MAX_PER_STEP = 2;

function eventSound(event: MatchEvent, managedClubId: string): SoundId | undefined {
  switch (event.kind) {
    case 'goal':
      return event.clubId === managedClubId ? 'goal' : 'goal-against';
    case 'yellow-card':
    case 'red-card':
      return 'card';
    case 'injury':
      return 'injury';
    case 'substitution':
      return undefined;
  }
}

export function liveSounds(before: LiveMoment, after: LiveMoment, managedClubId: string): SoundId[] {
  if (after.minute <= before.minute) {
    return [];
  }
  const finished = after.minute >= FULL_TIME;
  if (after.minute - before.minute > FAST_FORWARD) {
    return finished ? ['full-time'] : [];
  }
  const sounds: SoundId[] = after.events
    .slice(before.events.length)
    .map((event) => eventSound(event, managedClubId))
    .filter((sound): sound is SoundId => sound !== undefined)
    .slice(0, MAX_PER_STEP);
  if (before.minute < HALF_TIME && after.minute >= HALF_TIME && !finished) {
    sounds.push('half-time');
  }
  if (finished) {
    sounds.push('full-time');
  }
  return sounds;
}

/** Громкость фона трибун 0..100: растёт к концу матча и при равной борьбе. */
export function crowdLevel(minute: number, homeGoals: number, awayGoals: number): number {
  const late = Math.trunc((Math.min(minute, FULL_TIME) * 30) / FULL_TIME);
  const tense = Math.abs(homeGoals - awayGoals) <= 1 ? 15 : 0;
  return Math.min(30 + late + tense, 80);
}
