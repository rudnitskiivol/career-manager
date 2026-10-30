/**
 * Навигация по направлениям, как в консольных меню: крестовина или стрелки
 * ведут фокус к ближайшему элементу в выбранную сторону, а не к следующему по
 * разметке. Геометрия — чистая функция, DOM только поставляет прямоугольники.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Перекос в сторону от оси штрафуется сильнее расстояния вдоль неё. */
const CROSS_WEIGHT = 3;

/** Расстояние между отрезками на прямой: 0, если они пересекаются. */
function gap(fromStart: number, fromEnd: number, toStart: number, toEnd: number): number {
  return Math.max(0, toStart - fromEnd, fromStart - toEnd);
}

/**
 * Индекс ближайшего элемента в направлении `direction` от `from`; −1 — в эту
 * сторону идти некуда. Кандидат должен лежать по ту сторону от центра `from`.
 */
export function pickInDirection(from: Box, candidates: readonly Box[], direction: Direction): number {
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'right' || direction === 'down' ? 1 : -1;
  const fromCenterX = from.left + from.width / 2;
  const fromCenterY = from.top + from.height / 2;
  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  candidates.forEach((box, index) => {
    const centerX = box.left + box.width / 2;
    const centerY = box.top + box.height / 2;
    const along = horizontal ? (centerX - fromCenterX) * sign : (centerY - fromCenterY) * sign;
    // Кандидат должен заметно уйти в сторону шага: соседей по строке вверх не выбираем.
    if (along <= 1) {
      return;
    }
    const edge = horizontal
      ? gap(from.left, from.left + from.width, box.left, box.left + box.width)
      : gap(from.top, from.top + from.height, box.top, box.top + box.height);
    const cross = horizontal
      ? gap(from.top, from.top + from.height, box.top, box.top + box.height)
      : gap(from.left, from.left + from.width, box.left, box.left + box.width);
    const score = edge + cross * CROSS_WEIGHT + along / 100;
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
}
