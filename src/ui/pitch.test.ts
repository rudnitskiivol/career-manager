import { describe, expect, it } from 'vitest';
import { FORMATION_IDS, formationById } from '@core/index';
import { SLOT_HEIGHT, SLOT_WIDTH, slotPoints } from './pitch.ts';

describe('слоты на поле', () => {
  for (const id of FORMATION_IDS) {
    it(`${id}: 11 слотов внутри поля без наложений`, () => {
      const points = slotPoints(formationById(id).slots);
      expect(points).toHaveLength(11);
      for (const point of points) {
        expect(point.x - SLOT_WIDTH / 2).toBeGreaterThanOrEqual(0);
        expect(point.x + SLOT_WIDTH / 2).toBeLessThanOrEqual(100);
        expect(point.y - SLOT_HEIGHT / 2).toBeGreaterThanOrEqual(0);
        expect(point.y + SLOT_HEIGHT / 2).toBeLessThanOrEqual(100);
      }
      for (let a = 0; a < points.length; a += 1) {
        for (let b = a + 1; b < points.length; b += 1) {
          const p = points[a] as { x: number; y: number };
          const q = points[b] as { x: number; y: number };
          const apart = Math.abs(p.x - q.x) >= SLOT_WIDTH || Math.abs(p.y - q.y) >= SLOT_HEIGHT;
          expect(apart, `слоты ${a} и ${b}`).toBe(true);
        }
      }
    });
  }

  it('вратарь у своих ворот, нападающие впереди всех', () => {
    const points = slotPoints(formationById('4-4-2').slots);
    const ys = points.map((point) => point.y);
    expect(points[0]?.y).toBe(Math.max(...ys));
    expect(points[10]?.y).toBe(Math.min(...ys));
  });
});
