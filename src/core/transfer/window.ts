/**
 * Трансферные окна привязаны к турам: летнее открыто в начале сезона,
 * зимнее — в середине. Дат в состоянии пока нет, поэтому тур и есть время.
 */
export const SUMMER_WINDOW_LAST_ROUND = 4;
export const WINTER_WINDOW_FIRST_ROUND = 20;
export const WINTER_WINDOW_LAST_ROUND = 23;

export const TRANSFER_WINDOWS = ['summer', 'winter', 'closed'] as const;

export type TransferWindow = (typeof TRANSFER_WINDOWS)[number];

/** Какое окно действует перед указанным туром. */
export function windowAt(round: number): TransferWindow {
  if (round <= SUMMER_WINDOW_LAST_ROUND) {
    return 'summer';
  }
  return round >= WINTER_WINDOW_FIRST_ROUND && round <= WINTER_WINDOW_LAST_ROUND
    ? 'winter'
    : 'closed';
}

export function isWindowOpen(round: number): boolean {
  return windowAt(round) !== 'closed';
}

/** Сколько туров осталось до закрытия окна; 0 — окно закрыто. */
export function roundsLeftInWindow(round: number): number {
  const window = windowAt(round);
  if (window === 'summer') {
    return SUMMER_WINDOW_LAST_ROUND - round + 1;
  }
  return window === 'winter' ? WINTER_WINDOW_LAST_ROUND - round + 1 : 0;
}
