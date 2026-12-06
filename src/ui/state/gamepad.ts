/**
 * Геймпад: кнопки вызывают те же действия, что клавиатура и мышь, а крестовина
 * и левый стик ведут фокус по направлениям, как в консольных меню.
 * Состояние кнопок читается опросом (Gamepad API событий не даёт), поэтому
 * опрос идёт на кадрах анимации, а действие срабатывает на переходе 0→1;
 * удержание направления повторяет шаг, как автоповтор клавиши.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { platform } from '@platform/index';
import type { PadButton, UiAction } from './actions.ts';
import type { Direction } from './spatial.ts';
import { pickInDirection } from './spatial.ts';

export interface PadBinding {
  /** Индекс кнопки стандартной раскладки. */
  readonly index: number;
  readonly button: PadButton;
}

/** Кнопки стандартной раскладки: A и крестовина работают с фокусом, остальные — через действия. */
export const PAD_BINDINGS: readonly PadBinding[] = [
  { index: 0, button: 'A' },
  { index: 1, button: 'B' },
  { index: 2, button: 'X' },
  { index: 3, button: 'Y' },
  { index: 4, button: 'L1' },
  { index: 5, button: 'R1' },
  { index: 8, button: 'VIEW' },
  { index: 9, button: 'MENU' },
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
  // tabindex=-1 — кнопки для мыши (стрелки строки, подсказки): фокус по ним не ходит.
  return [...scope().querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => {
    if (element.getAttribute('tabindex') === '-1') {
      return false;
    }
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
  const primary = items.find(
    (item) => item.dataset.primary !== undefined || item.classList.contains('button--primary'),
  );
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
  // Строка «◄ значение ►»: стрелки нажимают соседние кнопки строки.
  if (element instanceof HTMLElement && element.dataset.stepper !== undefined) {
    const arrows = element.parentElement?.querySelectorAll<HTMLButtonElement>('.arr');
    arrows?.[step > 0 ? 1 : 0]?.click();
    return true;
  }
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

/** Кнопка геймпада: A нажимает элемент под фокусом, остальные — первое доступное действие кнопки. */
function press(button: PadButton, actions: readonly UiAction[]): void {
  if (button === 'A') {
    activate();
    return;
  }
  actions.find((item) => item.pad === button && item.enabled)?.run();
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
export function useGamepad(actions: () => readonly UiAction[], onInput?: () => void): void {
  // Нажатия предыдущего кадра живут между перерисовками: иначе удержание
  // кнопки повторяет действие каждый кадр.
  const pressed = useRef<readonly boolean[]>([]);
  const held = useRef<{ direction: Direction; next: number } | undefined>(undefined);
  const stick = useRef(0);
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
            press(binding.button, latest.current.actions());
          }
        }
        pressed.current = snapshot.buttons;

        // Правый стик вбок листает карточки: срабатывает на отклонении, не на удержании.
        const rs = snapshot.axes[2] ?? 0;
        const side = rs > STICK_DEADZONE ? 1 : rs < -STICK_DEADZONE ? -1 : 0;
        if (side !== 0 && side !== stick.current) {
          input = true;
          press(side > 0 ? 'RS_RIGHT' : 'RS_LEFT', latest.current.actions());
        }
        stick.current = side;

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
