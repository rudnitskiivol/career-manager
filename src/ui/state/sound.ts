/**
 * Звук событий матча: после сыгранного тура берётся последний матч клуба и
 * проигрывается один тон по самому заметному событию. Тоны считает платформа,
 * файлов нет; при выключенном звуке хук ничего не делает.
 */
import { useEffect, useRef } from 'react';
import type { LiveRound } from '@core/index';
import { lastFixtureFor } from '@core/index';
import type { SoundId } from '@platform/index';
import { platform } from '@platform/index';
import type { UiAction } from './actions.ts';
import type { Game } from './game.ts';
import type { LiveMoment } from '../liveSound.ts';
import { crowdLevel, FULL_TIME, liveSounds } from '../liveSound.ts';

/** Самое заметное событие матча: гол клуба важнее карточки, карточка — свистка. */
function soundFor(events: readonly { kind: string; clubId: string }[], clubId: string): SoundId {
  const own = events.filter((event) => event.clubId === clubId);
  if (own.some((event) => event.kind === 'goal')) {
    return 'goal';
  }
  if (own.some((event) => event.kind === 'red-card' || event.kind === 'yellow-card')) {
    return 'card';
  }
  return 'whistle';
}

/**
 * Щелчок по нажатию: обработчик на окне ловит нажатия кнопок и выбор в списках,
 * поэтому звук не нужно подмешивать в каждый экран. Клавиши и геймпад проходят
 * через тот же путь — Enter на кнопке порождает click.
 */
export function useClickSound(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    function onClick(event: MouseEvent): void {
      const target = event.target;
      if (target instanceof Element && target.closest('button, select, input, a') !== null) {
        platform().sounds.play('click');
      }
    }

    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, [enabled]);
}

/**
 * Те же действия, но со щелчком перед запуском: нужно для клавиатуры и геймпада,
 * которые не порождают click. Кнопкам панелей передаётся исходный список, иначе
 * щелчок прозвучал бы дважды.
 */
export function withClickSound(
  actions: readonly UiAction[],
  enabled: boolean,
): readonly UiAction[] {
  if (!enabled) {
    return actions;
  }
  return actions.map((action) => ({
    ...action,
    run: () => {
      platform().sounds.play('click');
      action.run();
    },
  }));
}

export function useMatchSound(game: Game, enabled: boolean): void {
  const last = lastFixtureFor(game.season, game.clubId);
  const round = last?.round;
  // Запоминается тур, по которому звук уже играл: перерисовка не повторяет его.
  const played = useRef<number | undefined>(round);

  useEffect(() => {
    if (round === undefined || played.current === round) {
      played.current = round;
      return;
    }
    played.current = round;
    if (enabled) {
      platform().sounds.play(soundFor(last?.events ?? [], game.clubId));
    }
  }, [round, enabled, last, game.clubId]);
}

/**
 * Звук живого матча: свисток начала, события каждой сыгранной минуты, перерыв
 * и конец, фон трибун на всё время матча. Выключенный звук гасит и фон.
 */
export function useLiveSound(live: LiveRound | undefined, clubId: string, enabled: boolean): void {
  const previous = useRef<LiveMoment | undefined>(undefined);
  const moment: LiveMoment | undefined =
    live === undefined ? undefined : { minute: live.match.minute, events: live.match.events };
  const homeGoals = live?.match.homeGoals ?? 0;
  const awayGoals = live?.match.awayGoals ?? 0;

  useEffect(() => {
    const sounds = platform().sounds;
    const before = previous.current;
    previous.current = moment;
    if (!enabled || moment === undefined) {
      sounds.ambience(0);
      return;
    }
    if (before === undefined) {
      sounds.play('kickoff');
    } else {
      for (const id of liveSounds(before, moment, clubId)) sounds.play(id);
    }
    sounds.ambience(moment.minute >= FULL_TIME ? 0 : crowdLevel(moment.minute, homeGoals, awayGoals));
    // Минута и число событий — всё, что меняет звук: остальное в матче звук не трогает.
  }, [moment?.minute, moment?.events.length, enabled, clubId]);

  // Ушли с экрана матча — фон гаснет.
  useEffect(() => () => platform().sounds.ambience(0), []);
}

/** Письмо, ждущее ответа, звучит сигналом интерфейса, когда «Продолжить» остановилось на нём. */
export function useMailSound(stop: string | undefined, day: number, enabled: boolean): void {
  useEffect(() => {
    if (enabled && stop === 'mail') {
      platform().sounds.play('notify');
    }
  }, [stop, day, enabled]);
}
