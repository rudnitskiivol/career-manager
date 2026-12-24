/**
 * Темп симуляции. Интерфейс проходит те же шаги ядра, что и мгновенные
 * действия, только по одному на таймер: время в игре идёт заметно, как в
 * консольном карьерном режиме. Итог совпадает с `continueToStop`, `playRound`
 * и `simToEvent` — меняется только то, сколько ждать.
 */
import type { ClubId, Fixture, SeasonState, StopReason, StopRules } from '@core/index';
import {
  advanceDay,
  continueToStop,
  eventStep,
  MINUTES_PER_MATCH,
} from '@core/index';
import { t } from '../i18n/index.ts';

export const TEMPOS = ['instant', 'normal', 'slow'] as const;

export type TempoId = (typeof TEMPOS)[number];

export function tempoTitle(tempo: TempoId): string {
  return t(`settings.tempo.${tempo}`);
}

interface TempoTiming {
  /** Один игровой день «Продолжить». */
  readonly day: number;
  /** Шаг часов быстрой симуляции матча. */
  readonly minute: number;
  /** Сколько держится итоговый счёт или экран межсезонья. */
  readonly hold: number;
  /** Один тур «До события». */
  readonly round: number;
}

const TIMING: Record<Exclude<TempoId, 'instant'>, TempoTiming> = {
  normal: { day: 140, minute: 80, hold: 900, round: 260 },
  slow: { day: 280, minute: 150, hold: 1600, round: 480 },
};

/** Минут матча за один шаг часов быстрой симуляции. */
export const SIM_MINUTE_STEP = 5;

/**
 * Идущая симуляция. Матч и межсезонье считаются сразу (`target`), а экран
 * только доигрывает к ним часы: так результат не зависит от темпа.
 */
export type Busy =
  | { readonly kind: 'days'; readonly fromDay: number }
  | {
      readonly kind: 'match';
      readonly minute: number;
      readonly target: SeasonState;
      readonly fixture: Fixture | undefined;
    }
  | { readonly kind: 'season'; readonly fromRound: number }
  | { readonly kind: 'offseason'; readonly target: SeasonState };

export interface Paced {
  readonly season: SeasonState;
  readonly stop: StopReason | undefined;
  readonly busy: Busy | undefined;
}

/** Матч клуба в туре, который сыграл `target`: его счёт показывает экран симуляции. */
export function simulatedFixture(
  before: SeasonState,
  target: SeasonState,
  clubId: ClubId,
): Fixture | undefined {
  return target.fixtures.find(
    (fixture) =>
      fixture.round === before.nextRound &&
      fixture.result !== undefined &&
      (fixture.homeId === clubId || fixture.awayId === clubId),
  );
}

/** Счёт матча к минуте по ленте голов; на финальном свистке — итог матча. */
export function scoreAt(fixture: Fixture, minute: number): { home: number; away: number } {
  if (minute >= MINUTES_PER_MATCH && fixture.result !== undefined) {
    return { home: fixture.result.homeGoals, away: fixture.result.awayGoals };
  }
  const goals = (fixture.events ?? []).filter((event) => event.kind === 'goal' && event.minute <= minute);
  return {
    home: goals.filter((event) => event.clubId === fixture.homeId).length,
    away: goals.filter((event) => event.clubId === fixture.awayId).length,
  };
}

/** Один шаг идущей симуляции; `rules` — на чём она встаёт. */
export function stepBusy(paced: Paced, rules?: StopRules): Paced {
  const { busy, season } = paced;
  switch (busy?.kind) {
    case undefined:
      return paced;
    case 'days': {
      const step = advanceDay(season, rules);
      return step.stop === undefined
        ? { season: step.season, stop: undefined, busy }
        : { season: step.season, stop: step.stop, busy: undefined };
    }
    case 'match':
      return busy.minute >= MINUTES_PER_MATCH
        ? { season: busy.target, stop: undefined, busy: undefined }
        : {
            season,
            stop: undefined,
            busy: { ...busy, minute: Math.min(busy.minute + SIM_MINUTE_STEP, MINUTES_PER_MATCH) },
          };
    case 'season': {
      const step = eventStep(season, rules);
      return step.stop === undefined
        ? { season: step.season, stop: undefined, busy }
        : { season: step.season, stop: step.stop, busy: undefined };
    }
    case 'offseason':
      return { season: busy.target, stop: undefined, busy: undefined };
  }
}

/**
 * Прервать симуляцию. Дни и матч досчитываются мгновенно — их итог уже
 * решён; сезон останавливается после сыгранного тура.
 */
export function skipBusy(paced: Paced, rules?: StopRules): Paced {
  const { busy, season } = paced;
  switch (busy?.kind) {
    case undefined:
      return paced;
    case 'days': {
      const step = continueToStop(season, rules);
      return { season: step.season, stop: step.stop, busy: undefined };
    }
    case 'match':
    case 'offseason':
      return { season: busy.target, stop: undefined, busy: undefined };
    case 'season':
      return { season, stop: undefined, busy: undefined };
  }
}

/** Пауза перед следующим шагом. */
export function busyDelay(busy: Busy, tempo: TempoId): number {
  if (tempo === 'instant') {
    return 0;
  }
  const timing = TIMING[tempo];
  switch (busy.kind) {
    case 'days':
      return timing.day;
    case 'match':
      return busy.minute >= MINUTES_PER_MATCH ? timing.hold : timing.minute;
    case 'season':
      return timing.round;
    case 'offseason':
      return timing.hold;
  }
}
