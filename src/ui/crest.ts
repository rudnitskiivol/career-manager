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

/** Ближе этого расстояния два цвета на поле путаются: красный с бордовым, синий с фиолетовым. */
export const KIT_DISTANCE = 215;

/** Различие цветов для глаза (redmean): дешёвая замена Lab, для палитры клубов хватает. */
export function colorDistance(a: string, b: string): number {
  const channel = (hex: string, offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  const red = (channel(a, 1) + channel(b, 1)) / 2;
  const dr = channel(a, 1) - channel(b, 1);
  const dg = channel(a, 3) - channel(b, 3);
  const db = channel(a, 5) - channel(b, 5);
  return Math.sqrt((2 + red / 256) * dr * dr + 4 * dg * dg + (2 + (255 - red) / 256) * db * db);
}

/**
 * Цвета формы на матч: хозяева в основном, гости при похожих цветах — в запасном,
 * а если путается и он, то в белом или чёрном.
 */
export function matchKits(home: CrestStyle, away: CrestStyle): { readonly home: string; readonly away: string } {
  const options = [away.primary, away.secondary, '#f4f4f4', '#111111'];
  const kit = options.find((color) => colorDistance(color, home.primary) >= KIT_DISTANCE) ?? away.primary;
  return { home: home.primary, away: kit };
}

/** Цвет номера на форме: тот из белого и чёрного, что контрастнее. */
export function inkOn(color: string): string {
  return contrast(INK_LIGHT, color) >= contrast(INK_DARK, color) ? INK_LIGHT : INK_DARK;
}

export function crestStyle(clubId: string, shortName: string): CrestStyle {
  const rng = createRng(seedFromString(`crest:${clubId}`));
  const primary = CREST_COLORS[rng.nextInt(0, CREST_COLORS.length - 1)] as string;
  const candidates = CREST_COLORS.filter((color) => contrast(color, primary) >= MIN_PAIR_CONTRAST);
  const secondary = candidates[rng.nextInt(0, candidates.length - 1)] as string;
  const shape = CREST_SHAPES[rng.nextInt(0, CREST_SHAPES.length - 1)] as CrestShape;
  const pattern = CREST_PATTERNS[rng.nextInt(0, CREST_PATTERNS.length - 1)] as CrestPattern;
  const ink = inkOn(primary);
  return { shape, pattern, primary, secondary, ink, initials: shortName.slice(0, 3).toUpperCase() };
}
