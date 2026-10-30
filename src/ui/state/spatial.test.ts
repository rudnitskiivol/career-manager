import { describe, expect, it } from 'vitest';
import type { Box } from './spatial.ts';
import { pickInDirection } from './spatial.ts';

const box = (left: number, top: number, width = 100, height = 40): Box => ({ left, top, width, height });

/**
 * Сетка 3×2 плиток и рельса слева:
 *   rail0  a b c
 *   rail1  d e f
 */
const rail0 = box(0, 0, 80, 40);
const rail1 = box(0, 120, 80, 40);
const a = box(120, 0);
const b = box(240, 0);
const c = box(360, 0);
const d = box(120, 120);
const e = box(240, 120);
const f = box(360, 120);
const all = [rail0, rail1, a, b, c, d, e, f];

const pick = (from: Box, direction: Parameters<typeof pickInDirection>[2]) =>
  all[pickInDirection(from, all, direction)];

describe('навигация по направлениям', () => {
  it('по строке и столбцу идёт к соседу, а не к следующему в разметке', () => {
    expect(pick(b, 'right')).toBe(c);
    expect(pick(b, 'left')).toBe(a);
    expect(pick(b, 'down')).toBe(e);
    expect(pick(e, 'up')).toBe(b);
  });

  it('из рельсы вправо — в плитку своей строки', () => {
    expect(pick(rail1, 'right')).toBe(d);
    expect(pick(a, 'left')).toBe(rail0);
  });

  it('у края идти некуда', () => {
    expect(pickInDirection(c, all, 'right')).toBe(-1);
    expect(pickInDirection(a, all, 'up')).toBe(-1);
  });

  it('вниз под широкой кнопкой выбирается элемент под ней, а не ближний сбоку', () => {
    const wide = box(0, 0, 400, 40);
    const under = box(150, 200);
    const side = box(450, 60);
    expect(pickInDirection(wide, [side, under], 'down')).toBe(1);
  });
});
