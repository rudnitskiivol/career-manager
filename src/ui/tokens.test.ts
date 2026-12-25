import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from './crest.ts';

const css = readFileSync('src/ui/styles/tokens.css', 'utf8');
const LIGHT = css.indexOf(":root[data-theme='light'] {");

function token(name: string, theme: 'dark' | 'light'): string {
  const block = theme === 'light' ? css.slice(LIGHT) : css;
  const value = new RegExp(`${name}: (#[0-9a-f]{6});`).exec(block)?.[1];
  if (value === undefined) throw new Error(`Нет токена ${name}`);
  return value;
}

describe('цвета текста', () => {
  // Даты, минуты и цифры таблиц набраны мелко: для них норма WCAG AA — 4,5:1.
  it('вторичный текст читается на фоне и панелях обеих тем', () => {
    for (const theme of ['dark', 'light'] as const) {
      for (const ink of ['--color-muted', '--color-dim']) {
        for (const ground of ['--color-bg', '--color-surface']) {
          expect(contrast(token(ink, theme), token(ground, theme)), `${theme} ${ink} ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
