import { describe, expect, it } from 'vitest';
import { clubAccent } from './accent.ts';
import { contrast, CREST_COLORS } from './crest.ts';

const SURFACE = { dark: '#181d24', light: '#ffffff' } as const;

describe('акцент «Цвета клуба»', () => {
  it('для любой пары цветов эмблемы читается на панели и под надписью кнопки', () => {
    for (const theme of ['dark', 'light'] as const) {
      for (const primary of CREST_COLORS) {
        for (const secondary of CREST_COLORS) {
          const vars = clubAccent(primary, secondary, theme);
          if (vars === undefined) continue;
          const accent = vars['--color-accent'];
          expect(contrast(accent, SURFACE[theme]), `${theme} ${primary}/${secondary}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(accent, vars['--color-accent-text']), `${theme} ${accent}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('берёт оттенок основного цвета, а у бесцветного — второго', () => {
    const red = clubAccent('#c8102e', '#f4f4f4', 'dark');
    const fromSecond = clubAccent('#111111', '#0a3d91', 'dark');
    expect(red?.['--color-accent']).toMatch(/^#[e-f][0-9a-f]/);
    expect(fromSecond?.['--color-accent']).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseInt(fromSecond?.['--color-accent'].slice(5, 7) ?? '0', 16)).toBeGreaterThan(
      parseInt(fromSecond?.['--color-accent'].slice(1, 3) ?? '0', 16),
    );
  });

  it('чёрно-белый клуб оставляет акцент по умолчанию', () => {
    expect(clubAccent('#111111', '#f4f4f4', 'dark')).toBeUndefined();
    expect(clubAccent('#8a8d91', '#f4f4f4', 'light')).toBeUndefined();
  });
});
