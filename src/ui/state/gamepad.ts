/**
 * Геймпад: кнопки вызывают те же действия, что клавиатура и мышь, а крестовина
 * и левый стик ведут фокус по направлениям, как в консольных меню.
 * Состояние кнопок читается опросом (Gamepad API событий не даёт), поэтому
 * опрос идёт на кадрах анимации, а действие срабатывает на переходе 0→1;
 * удержание направления повторяет шаг, как автоповтор клавиши.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { platform } from '@platform/index';
import type { UiAction } from './actions.ts';
import type { Direction } from './spatial.ts';
import { pickInDirection } from './spatial.ts';

export const PAD_ACTIVATE = 'pad:activate';
export const PAD_BACK = 'pad:back';

export interface PadBinding {
  /** Индекс кнопки стандартной раскладки. */
  readonly index: number;
  readonly label: string;
  /** Действия по очереди: срабатывает первое доступное. */
  readonly targets: readonly string[];
}

export const PAD_BINDINGS: readonly PadBinding[] = [
  { index: 0, label: 'A', targets: [PAD_ACTIVATE] },
  { index: 1, label: 'B', targets: ['sim:skip', PAD_BACK] },
  // X — главная кнопка дня: «Продолжить», а в день тура — выход на матч.
  { index: 2, label: 'X', targets: ['season:continue', 'season:live'] },
  { index: 3, label: 'Y', targets: ['season:round'] },
  { index: 4, label: 'LB', targets: ['screen:prev'] },
  { index: 5, label: 'RB', targets: ['screen:next'] },
  { index: 8, label: 'View', targets: ['ui:help'] },
  // Menu — пауза; открытую панель та же кнопка закрывает.
  { index: 9, label: 'Menu', targets: ['ui:pause', 'ui:close'] },
];

/** Крестовина: индексы 12–15 стандартной раскладки. */
const DPAD: readonly (readonly [number, Direction])[] = [
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];

/** Стик считается отклонённым дальше этой доли хода: мелкий дрейф не двигает фокус. */
const STICK_DEADZONE = 0.5;
/** Удержание направления: первый повтор позже, дальше чаще. */
const REPEAT_DELAY_MS = 380;
const REPEAT_EVERY_MS = 110;

/** Подпись кнопок геймпада для действия: нужна панели справки. */
export function padLabel(actionId: string): string {
  return PAD_BINDINGS.filter((binding) => binding.targets.includes(actionId))
    .map((binding) => binding.label)
    .join(' / ');
}

const FOCUSABLE =
  'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href]';

/**
 * Область навигации: открытая модальная панель, если она есть, иначе весь
 * документ. Фокус не должен уходить под затемнение.
 */
function scope(): ParentNode {
  const dialogs = document.querySelectorAll('[aria-modal="true"]');
  return dialogs[dialogs.length - 1] ?? document;
}

/** Видимые элементы области: скрытые табы узкой раскладки пропускаются. */
function focusables(): readonly HTMLElement[] {
  return [...scope().querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function focus(element: HTMLElement): void {
  // focusVisible: программный фокус без клавиатуры браузер иначе может не подсветить.
  element.focus({ focusVisible: true } as FocusOptions);
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Первый элемент экрана: главная кнопка раздела, если она есть. */
function focusFirst(items: readonly HTMLElement[]): void {
  const primary = items.find((item) => item.classList.contains('button--primary'));
  const inMain = items.find((item) => item.closest('main') !== null);
  const target = primary ?? inMain ?? items[0];
  if (target !== undefined) {
    focus(target);
  }
}

/**
 * Влево-вправо на выпадающем списке и ползунке меняет значение, а не уводит
 * фокус: выбрать тему или громкость можно, не открывая системный список.
 */
function adjust(element: Element, step: number): boolean {
  if (element instanceof HTMLSelectElement) {
    const next = element.selectedIndex + step;
    if (next < 0 || next >= element.options.length) {
      return true;
    }
    element.selectedIndex = next;
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (element instanceof HTMLInputElement && element.type === 'range') {
    const stepSize = Number(element.step) || 1;
    const value = Math.min(Math.max(Number(element.value) + step * stepSize, Number(element.min)), Number(element.max));
    // React следит за значением поля через свой трекер: значение ставится сеттером прототипа.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, String(value));
    element.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  return false;
}

/** Шаг фокуса в сторону; без фокуса — на первый элемент экрана. */
export function moveFocus(direction: Direction): void {
  const items = focusables();
  if (items.length === 0) {
    return;
  }
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !items.includes(active)) {
    focusFirst(items);
    return;
  }
  if ((direction === 'left' || direction === 'right') && adjust(active, direction === 'right' ? 1 : -1)) {
    return;
  }
  const others = items.filter((item) => item !== active);
  const index = pickInDirection(
    active.getBoundingClientRect(),
    others.map((item) => item.getBoundingClientRect()),
    direction,
  );
  const next = others[index];
  if (next !== undefined) {
    focus(next);
  }
}

function activate(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) {
    active.click();
    return;
  }
  const items = focusables();
  focusFirst(items);
}

/** «Назад»: закрыть верхнюю панель, а без панелей — вернуться в хаб. */
function back(actions: readonly UiAction[]): void {
  const open = document.querySelector('[aria-modal="true"]') !== null;
  const id = open ? 'ui:close' : 'screen:hub';
  actions.find((action) => action.id === id && action.enabled)?.run();
}

function run(targets: readonly string[], actions: readonly UiAction[]): void {
  for (const target of targets) {
    if (target === PAD_ACTIVATE) {
      activate();
      return;
    }
    if (target === PAD_BACK) {
      back(actions);
      return;
    }
    const action = actions.find((item) => item.id === target);
    if (action?.enabled === true) {
      action.run();
      return;
    }
  }
}

/** Направление по крестовине и левому стику; одновременно — первое найденное. */
function heldDirection(buttons: readonly boolean[], axes: readonly number[]): Direction | undefined {
  for (const [index, direction] of DPAD) {
    if (buttons[index] === true) {
      return direction;
    }
  }
  const x = axes[0] ?? 0;
  const y = axes[1] ?? 0;
  if (Math.max(Math.abs(x), Math.abs(y)) < STICK_DEADZONE) {
    return undefined;
  }
  if (Math.abs(x) > Math.abs(y)) {
    return x > 0 ? 'right' : 'left';
  }
  return y > 0 ? 'down' : 'up';
}

/**
 * Опрос геймпада. `onInput` сообщает о любом нажатии или наклоне стика:
 * по нему интерфейс переходит в режим геймпада.
 */
export function useGamepad(actions: readonly UiAction[], onInput?: () => void): void {
  // Нажатия предыдущего кадра живут между перерисовками: иначе удержание
  // кнопки повторяет действие каждый кадр.
  const pressed = useRef<readonly boolean[]>([]);
  const held = useRef<{ direction: Direction; next: number } | undefined>(undefined);
  // Цикл кадров запускается один раз и берёт свежие действия из ref, как и клавиатура.
  const latest = useRef({ actions, onInput });
  useLayoutEffect(() => {
    latest.current = { actions, onInput };
  }, [actions, onInput]);

  useEffect(() => {
    const pads = platform().gamepads;
    if (!pads.available) {
      return;
    }
    let frame = 0;
    const tick = (time: number): void => {
      const snapshot = pads.read();
      if (snapshot.connected) {
        let input = false;
        for (const binding of PAD_BINDINGS) {
          const now = snapshot.buttons[binding.index] === true;
          if (now && pressed.current[binding.index] !== true) {
            input = true;
            run(binding.targets, latest.current.actions);
          }
        }
        pressed.current = snapshot.buttons;

        const direction = heldDirection(snapshot.buttons, snapshot.axes);
        if (direction === undefined) {
          held.current = undefined;
        } else if (held.current?.direction !== direction) {
          input = true;
          moveFocus(direction);
          held.current = { direction, next: time + REPEAT_DELAY_MS };
        } else if (time >= held.current.next) {
          moveFocus(direction);
          held.current = { direction, next: time + REPEAT_EVERY_MS };
        }
        if (input) {
          latest.current.onInput?.();
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
}
