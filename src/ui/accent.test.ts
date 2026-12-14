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
    const fromSky = clubAccent('#5bb3e6', '#f4f4f4', 'dark');
    const fromSecond = clubAccent('#111111', '#0a3d91', 'dark');
    // Небесный остаётся голубым: синий канал сильнее красного.
    const sky = fromSky?.['--color-accent'] ?? '#000000';
    expect(parseInt(sky.slice(5, 7), 16)).toBeGreaterThan(parseInt(sky.slice(1, 3), 16));
    expect(fromSecond?.['--color-accent']).toMatch(/^#[0-9a-f]{6}$/);
    expect(parseInt(fromSecond?.['--color-accent'].slice(5, 7) ?? '0', 16)).toBeGreaterThan(
      parseInt(fromSecond?.['--color-accent'].slice(1, 3) ?? '0', 16),
    );
  });

  it('не берёт оттенки предупреждений: жёлтый и оранжевый пропускаются, красный уходит в малиновый', () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((o) => parseInt(hex.slice(o, o + 2), 16));
      const max = Math.max(r!, g!, b!);
      const min = Math.min(r!, g!, b!);
      const d = max - min;
      const h = max === r ? ((g! - b!) / d + 6) % 6 : max === g ? (b! - r!) / d + 2 : (r! - g!) / d + 4;
      return h * 60;
    };
    for (const primary of CREST_COLORS) {
      for (const secondary of CREST_COLORS) {
        const vars = clubAccent(primary, secondary, 'dark');
        if (vars === undefined) continue;
        const h = hue(vars['--color-accent']);
        expect(h >= 80 && h < 345, `${primary}/${secondary} → ${vars['--color-accent']}`).toBe(true);
      }
    }
    // Оранжевый клуб с белым: оттенка нет — акцент по умолчанию.
    expect(clubAccent('#e35205', '#f4f4f4', 'dark')).toBeUndefined();
  });

  it('чёрно-белый клуб оставляет акцент по умолчанию', () => {
    expect(clubAccent('#111111', '#f4f4f4', 'dark')).toBeUndefined();
    expect(clubAccent('#8a8d91', '#f4f4f4', 'light')).toBeUndefined();
  });
});
