/**
 * Процедурная эмблема клуба. Всё выводится из id клуба через seedFromString:
 * одна и та же эмблема на любой платформе и в любом сейве, реальные клубные
 * цвета и гербы не нужны. Цвета живут только в интерфейсе — ядро о них не знает.
 */
import { createRng, seedFromString } from '@core/index';

export const CREST_SHAPES = ['shield', 'round', 'diamond', 'square'] as const;
export type CrestShape = (typeof CREST_SHAPES)[number];

export const CREST_PATTERNS = ['plain', 'stripes', 'hoops', 'sash', 'halves'] as const;
export type CrestPattern = (typeof CREST_PATTERNS)[number];

/** Клубные цвета: насыщенные, чтобы читались и на тёмной, и на светлой теме. */
export const CREST_COLORS = [
  '#c8102e', // красный
  '#0a3d91', // тёмно-синий
  '#157a36', // зелёный
  '#f2c200', // жёлтый
  '#6a2c91', // фиолетовый
  '#e35205', // оранжевый
  '#5bb3e6', // небесный
  '#7a1f2b', // бордовый
  '#111111', // чёрный
  '#f4f4f4', // белый
  '#00807a', // бирюзовый
  '#8a8d91', // серый
] as const;

export interface CrestStyle {
  readonly shape: CrestShape;
  readonly pattern: CrestPattern;
  readonly primary: string;
  readonly secondary: string;
  /** Цвет инициалов: тот из чёрного и белого, что контрастнее с основным. */
  readonly ink: string;
  readonly initials: string;
}

/** Относительная яркость по WCAG 2.x. */
export function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Второй цвет должен отличаться от основного, иначе узор сольётся. */
export const MIN_PAIR_CONTRAST = 1.6;

const INK_LIGHT = '#ffffff';
const INK_DARK = '#111111';

export function crestStyle(clubId: string, shortName: string): CrestStyle {
  const rng = createRng(seedFromString(`crest:${clubId}`));
  const primary = CREST_COLORS[rng.nextInt(0, CREST_COLORS.length - 1)] as string;
  const candidates = CREST_COLORS.filter((color) => contrast(color, primary) >= MIN_PAIR_CONTRAST);
  const secondary = candidates[rng.nextInt(0, candidates.length - 1)] as string;
  const shape = CREST_SHAPES[rng.nextInt(0, CREST_SHAPES.length - 1)] as CrestShape;
  const pattern = CREST_PATTERNS[rng.nextInt(0, CREST_PATTERNS.length - 1)] as CrestPattern;
  const ink = contrast(INK_LIGHT, primary) >= contrast(INK_DARK, primary) ? INK_LIGHT : INK_DARK;
  return { shape, pattern, primary, secondary, ink, initials: shortName.slice(0, 3).toUpperCase() };
}
