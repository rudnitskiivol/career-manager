/**
 * Действия экранов поверх общих: экран, панель или меню под строкой объявляют
 * свои кнопки (X, Y, L1/R1, «Назад»), и тот же список читают клавиатура,
 * геймпад и полоса подсказок. Верхний слой — смонтированный последним: панель
 * поверх экрана перекрывает его кнопки, пока открыта.
 */
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { UiAction } from './actions.ts';

interface Layer {
  readonly id: number;
  /** Модальный слой (пауза, экран игрока поверх раздела) закрывает кнопки слоёв под ним. */
  readonly modal: boolean;
  actions: readonly UiAction[];
}

export interface LayerView {
  readonly modal: boolean;
  readonly actions: readonly UiAction[];
}

let layers: readonly Layer[] = [];
let snapshot: readonly LayerView[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

/**
 * Подпись слоя для сравнения. Обработчики меняются на каждой отрисовке, а
 * подписка оболочки — нет: иначе экран и оболочка перерисовывали бы друг друга
 * бесконечно. Свежие обработчики берутся при нажатии через `freshActions`.
 */
function signature(list: readonly UiAction[]): string {
  return list.map((action) => `${action.id}:${action.title}:${action.enabled ? 1 : 0}`).join('|');
}

function sorted(): readonly LayerView[] {
  return [...layers].sort((a, b) => b.id - a.id).map((layer) => ({ modal: layer.modal, actions: layer.actions }));
}

/**
 * Кнопки слоёв сверху вниз до первого модального. `overlay` — поверх экрана
 * открыта панель: без модального слоя (старые панели) кнопки экрана молчат.
 */
export function flatten(views: readonly LayerView[], overlay: boolean): readonly UiAction[] {
  const list: UiAction[] = [];
  for (const view of views) {
    list.push(...view.actions);
    if (view.modal) {
      return list;
    }
  }
  return overlay ? [] : list;
}

function rebuild(): void {
  snapshot = sorted();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function current(): readonly LayerView[] {
  return snapshot;
}

/** Слои с обработчиками последней отрисовки, верхний — первым. */
export function freshLayers(): readonly LayerView[] {
  return sorted();
}

/** Подписка оболочки: перерисовка, только когда у слоёв меняется состав или подписи. */
export function useLayers(): readonly LayerView[] {
  return useSyncExternalStore(subscribe, current, current);
}

/** Объявить кнопки экрана; слой снимается вместе с компонентом. */
export function useScreenActions(actions: readonly UiAction[], modal = false): void {
  const layer = useRef<Layer | undefined>(undefined);
  useLayoutEffect(() => {
    const own: Layer = { id: nextId, modal, actions: [] };
    nextId += 1;
    layer.current = own;
    layers = [...layers, own];
    return () => {
      layers = layers.filter((item) => item !== own);
      layer.current = undefined;
      rebuild();
    };
    // Модальность слоя задаётся при монтировании и не меняется.
  }, []);
  useLayoutEffect(() => {
    const own = layer.current;
    if (own === undefined) {
      return;
    }
    const changed = signature(own.actions) !== signature(actions);
    own.actions = actions;
    if (changed) {
      rebuild();
    }
  });
}
