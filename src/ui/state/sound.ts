/**
 * Звук событий матча: после сыгранного тура берётся последний матч клуба и
 * проигрывается один тон по самому заметному событию. Тоны считает платформа,
 * файлов нет; при выключенном звуке хук ничего не делает.
 */
import { useEffect, useRef } from 'react';
import { lastFixtureFor } from '@core/index';
import type { SoundId } from '@platform/index';
import { platform } from '@platform/index';
import type { UiAction } from './actions.ts';
import type { Game } from './game.ts';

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
