/**
 * Координаты слотов формации на поле, в процентах от ширины и высоты поля:
 * свои ворота снизу. Линия задаётся позицией, игроки одной линии расходятся
 * от центра; фланговые позиции прижаты к краям.
 */
import type { Position } from '@core/index';

export interface PitchPoint {
  readonly x: number;
  readonly y: number;
}

/** Размер карточки слота в процентах поля: по нему проверяется, что слоты не налезают. */
export const SLOT_WIDTH = 22;
export const SLOT_HEIGHT = 11;

const ROW_Y: Record<Position, number> = {
  GK: 90,
  CB: 74,
  LB: 70,
  RB: 70,
  DM: 58,
  CM: 45,
  AM: 32,
  LW: 25,
  RW: 25,
  ST: 11,
};

const WING_BACK_Y = 56;

const FLANK_X: Partial<Record<Position, number>> = { LB: 12, RB: 88, LW: 12, RW: 88 };

/** Шаг между игроками одной линии. */
const SPREAD = 26;

export function slotPoints(slots: readonly Position[]): PitchPoint[] {
  const counts = new Map<Position, number>();
  for (const position of slots) counts.set(position, (counts.get(position) ?? 0) + 1);
  const seen = new Map<Position, number>();
  return slots.map((position) => {
    const index = seen.get(position) ?? 0;
    seen.set(position, index + 1);
    const flank = FLANK_X[position];
    if (flank !== undefined) {
      // При трёх центральных защитниках крайние — это фланговые полузащитники.
      const wingBack = (position === 'LB' || position === 'RB') && (counts.get('CB') ?? 0) >= 3;
      return { x: flank, y: wingBack ? WING_BACK_Y : ROW_Y[position] };
    }
    const count = counts.get(position) ?? 1;
    const x = 50 + (index - (count - 1) / 2) * SPREAD;
    return { x: Math.min(Math.max(x, SLOT_WIDTH / 2 + 1), 99 - SLOT_WIDTH / 2), y: ROW_Y[position] };
  });
}
