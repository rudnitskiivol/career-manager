/**
 * Акцент «Цвета клуба»: оттенок из эмблемы клуба карьеры, подогнанный по
 * яркости к теме. У эмблем бывают чёрные, белые и тёмно-синие цвета — как есть
 * на кнопке они не читаются, поэтому светлота сдвигается, пока контраст с
 * панелью не станет не ниже 4.5:1, а оттенок остаётся клубным.
 *
 * Жёлтый, оранжевый и жёлто-зелёный заняты сроками, рейтингами и ничьими —
 * такой цвет эмблемы пропускается. Красный занят поражениями — он уводится
 * в малиновый, клубный по духу, но не похожий на «плохо».
 */
import { contrast } from './crest.ts';

export type AccentTheme = 'dark' | 'light';

/** Переменные токенов, которые акцент переопределяет на корне документа. */
export const ACCENT_VARS = ['--color-accent', '--color-accent-soft', '--color-accent-ink', '--color-accent-text'] as const;

export type AccentVars = Readonly<Record<(typeof ACCENT_VARS)[number], string>>;

/** Панели тем: с ними акцент должен контрастировать (значения из tokens.css). */
const SURFACE: Record<AccentTheme, string> = { dark: '#181d24', light: '#ffffff' };
const INK_DARK = '#0b0d10';
const INK_LIGHT = '#ffffff';
const MIN_CONTRAST = 4.5;
/** Почти серые цвета (белый, чёрный, серый) не дают оттенка — акцент остаётся по умолчанию. */
const MIN_SATURATION = 0.25;
/** Оттенки (градусы), занятые предупреждениями и рейтингами: акцентом не берутся. */
const WARM_FROM = 15;
const WARM_TO = 80;
/** Красный (от 345° до 15°) уводится сюда — в малиновый. */
const RED_TO = 335;

interface Hsl {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

function toHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function toHex({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Акцент из цветов эмблемы; undefined — у клуба нет цветного тона, остаётся акцент по умолчанию. */
export function clubAccent(primary: string, secondary: string, theme: AccentTheme): AccentVars | undefined {
  const base = [primary, secondary]
    .map(toHsl)
    .filter((color) => color.s >= MIN_SATURATION && (color.h < WARM_FROM || color.h >= WARM_TO))
    .map((color) => (color.h < WARM_FROM || color.h >= 345 ? { ...color, h: RED_TO } : color))[0];
  if (base === undefined) return undefined;
  const surface = SURFACE[theme];
  // Насыщенность не ниже 0.55: блёклый оттенок на кнопке выглядит как неактивный.
  let color: Hsl = { h: base.h, s: Math.min(Math.max(base.s, 0.55), 0.9), l: theme === 'dark' ? 0.55 : 0.4 };
  const step = theme === 'dark' ? 0.02 : -0.02;
  while (contrast(toHex(color), surface) < MIN_CONTRAST && color.l > 0.05 && color.l < 0.95) {
    color = { ...color, l: color.l + step };
  }
  const accent = toHex(color);
  const ink = toHex({ ...color, l: Math.min(Math.max(color.l + step * 5, 0.05), 0.9) });
  const text = contrast(accent, INK_DARK) >= contrast(accent, INK_LIGHT) ? INK_DARK : INK_LIGHT;
  return {
    '--color-accent': accent,
    '--color-accent-soft': rgba(accent, 0.12),
    '--color-accent-ink': ink,
    '--color-accent-text': text,
  };
}
