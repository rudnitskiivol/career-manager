/**
 * Клавиатура: один обработчик на окно, который ищет действие по коду клавиши.
 * Сами действия описаны в actions.ts — здесь только разбор события.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { UiAction } from './actions.ts';
import { moveFocus } from './gamepad.ts';
import type { Direction } from './spatial.ts';

/** Стрелки ведут фокус по экрану, как крестовина геймпада. */
const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** Поля ввода забирают клавиши себе: иначе не набрать текст и не выбрать пункт. */
function isTextField(element: Element): boolean {
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (element as HTMLElement).isContentEditable;
}

/** Пробел на кнопке или ссылке — это её нажатие, горячая клавиша не мешает. */
function isActivatable(element: Element): boolean {
  return element.tagName === 'BUTTON' || element.tagName === 'A';
}

/**
 * Совпадение по коду клавиши: сначала точное по Shift, затем без учёта Shift —
 * так Shift+Slash («?» на латинице) находит действие с кодом Slash.
 */
function findAction(actions: readonly UiAction[], event: KeyboardEvent): UiAction | undefined {
  // Одна клавиша может вести к разным действиям по контексту: доступное — первым.
  const byCode = actions
    .filter((action) => action.code === event.code || action.alt === event.code)
    .sort((a, b) => Number(b.enabled) - Number(a.enabled));
  return (
    byCode.find((action) => (action.shift === true) === event.shiftKey) ??
    byCode.find((action) => action.shift !== true)
  );
}

/** `actions` — геттер: слои экранов отдают свежие обработчики в момент нажатия. */
export function useKeyboard(actions: () => readonly UiAction[]): void {
  // Обработчик ставится один раз и читает действия из ref. Если переставлять его
  // при каждой отрисовке, нажатие между отрисовкой и эффектом под нагрузкой
  // попадало к старому обработчику с устаревшими действиями и терялось.
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  }, [actions]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const target = event.target;
      // Escape закрывает панель из любого места: иначе из выпадающего списка настроек не выйти.
      if (target instanceof Element && event.code !== 'Escape') {
        if (isTextField(target)) {
          return;
        }
        if (event.code === 'Space' && isActivatable(target)) {
          return;
        }
      }
      const direction = ARROWS[event.code];
      if (direction !== undefined) {
        event.preventDefault();
        moveFocus(direction);
        return;
      }
      // Автоповтор нужен только стрелкам: удержанный пробел не играет тур за туром.
      if (event.repeat) {
        return;
      }
      const action = findAction(latest.current(), event);
      if (action === undefined || !action.enabled) {
        return;
      }
      event.preventDefault();
      action.run();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
