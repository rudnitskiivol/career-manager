/**
 * Геймпад: кнопки вызывают те же действия, что клавиатура и мышь.
 * Состояние кнопок читается опросом (Gamepad API событий не даёт), поэтому
 * опрос идёт на кадрах анимации, а действие срабатывает на переходе 0→1.
 */
import { useEffect, useRef } from 'react';
import { platform } from '@platform/index';
import type { UiAction } from './actions.ts';

/** Действия перемещения фокуса: своих записей в списке действий у них нет. */
type PadTarget = string;

export interface PadBinding {
  /** Индекс кнопки стандартной раскладки. */
  readonly index: number;
  readonly label: string;
  readonly target: PadTarget;
}

export const PAD_FOCUS_PREV = 'pad:focus-prev';
export const PAD_FOCUS_NEXT = 'pad:focus-next';
export const PAD_ACTIVATE = 'pad:activate';

export const PAD_BINDINGS: readonly PadBinding[] = [
  { index: 0, label: 'A', target: PAD_ACTIVATE },
  { index: 1, label: 'B', target: 'sim:skip' },
  { index: 1, label: 'B', target: 'screen:hub' },
  // X — главная кнопка дня: действия взаимоисключающие, срабатывает доступное.
  { index: 2, label: 'X', target: 'season:continue' },
  { index: 2, label: 'X', target: 'season:round' },
  { index: 3, label: 'Y', target: 'season:whole' },
  { index: 4, label: 'LB', target: 'screen:prev' },
  { index: 5, label: 'RB', target: 'screen:next' },
  { index: 8, label: 'Back', target: 'ui:settings' },
  { index: 9, label: 'Start', target: 'ui:help' },
  { index: 12, label: '↑', target: PAD_FOCUS_PREV },
  { index: 13, label: '↓', target: PAD_FOCUS_NEXT },
  { index: 14, label: '←', target: 'screen:prev' },
  { index: 15, label: '→', target: 'screen:next' },
];

/** Подпись кнопок геймпада для действия: нужна панели справки. */
export function padLabel(actionId: string): string {
  return PAD_BINDINGS.filter((binding) => binding.target === actionId)
    .map((binding) => binding.label)
    .join(' / ');
}

const FOCUSABLE =
  'button:not([disabled]), select:not([disabled]), input:not([disabled]), a[href]';

/** Видимые элементы в порядке разметки: скрытые табы узкой раскладки пропускаются. */
function focusables(): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null,
  );
}

function moveFocus(step: number): void {
  const items = focusables();
  if (items.length === 0) {
    return;
  }
  const active = document.activeElement;
  const index = active instanceof HTMLElement ? items.indexOf(active) : -1;
  const next = index < 0 ? (step > 0 ? 0 : items.length - 1) : (index + step + items.length) % items.length;
  items[next]?.focus();
}

function activate(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    active.click();
  }
}

function run(target: PadTarget, actions: readonly UiAction[]): void {
  if (target === PAD_FOCUS_PREV) {
    moveFocus(-1);
    return;
  }
  if (target === PAD_FOCUS_NEXT) {
    moveFocus(1);
    return;
  }
  if (target === PAD_ACTIVATE) {
    activate();
    return;
  }
  const action = actions.find((item) => item.id === target);
  if (action?.enabled === true) {
    action.run();
  }
}

export function useGamepad(actions: readonly UiAction[]): void {
  // Нажатия предыдущего кадра живут между перерисовками: иначе удержание
  // кнопки повторяет действие каждый кадр.
  const pressed = useRef<readonly boolean[]>([]);

  useEffect(() => {
    const pads = platform().gamepads;
    if (!pads.available) {
      return;
    }
    let frame = 0;
    const tick = (): void => {
      const snapshot = pads.read();
      if (snapshot.connected) {
        for (const binding of PAD_BINDINGS) {
          const now = snapshot.buttons[binding.index] === true;
          if (now && pressed.current[binding.index] !== true) {
            run(binding.target, actions);
          }
        }
        pressed.current = snapshot.buttons;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [actions]);
}
