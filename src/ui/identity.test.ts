import { describe, expect, it } from 'vitest';
import builtinJson from '../../data/leagues/builtin.json';
import { FLAG_PATTERNS, generateLeague, parseLeagueDataset, worldOfDataset } from '@core/index';
import { fallbackFlag, flagSvg, nationFlags } from './flag.ts';
import { HAIR_STYLES, portraitStyle, portraitSvg, SKIN_TONES } from './portrait.ts';

const dataset = parseLeagueDataset(builtinJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const players = world.clubs.flatMap((club) => club.squad);

describe('флаги', () => {
  const flags = nationFlags(dataset, world);

  it('у каждого игрока встроенного мира флаг его нации из данных', () => {
    for (const player of players) {
      const nation = dataset.nations!.find((one) => one.id === player.nationality)!;
      expect(flags.get(player.nationality)).toEqual({ name: nation.name, colors: nation.colors, pattern: nation.pattern });
    }
  });

  it('нация без записи получает детерминированный флаг с названием страны', () => {
    const withoutNations = { ...dataset };
    delete withoutNations.nations;
    const legacy = nationFlags(withoutNations, world);
    const country = world.countries[0]!;
    expect(legacy.get(country.id)).toEqual(fallbackFlag(country.id, country.name));
    expect(fallbackFlag('x')).toEqual(fallbackFlag('x'));
    expect(fallbackFlag('x').colors[0]).not.toBe(fallbackFlag('x').colors[1]);
  });

  it('SVG строится для каждого узора из 2 и 3 цветов', () => {
    for (const pattern of FLAG_PATTERNS) {
      for (const colors of [['#111111', '#f4f4f4'], ['#111111', '#f4f4f4', '#c8102e']]) {
        const svg = flagSvg({ name: 'n', colors, pattern });
        expect(svg).toMatch(/^<svg[^>]*viewBox="0 0 30 20">/);
        for (const color of colors) expect(svg).toContain(color);
      }
    }
  });
});

describe('портреты', () => {
  it('детерминированы по id, футболка — в цвет клуба', () => {
    const style = portraitStyle('ash-01', '#c8102e');
    expect(portraitStyle('ash-01', '#c8102e')).toEqual(style);
    expect(portraitStyle('ash-01', '#0a3d91')).toEqual({ ...style, shirt: '#0a3d91' });
    expect(portraitSvg(style)).toContain('#c8102e');
  });

  it('в мире встречаются все тона кожи и причёски', () => {
    const styles = players.map((player) => portraitStyle(player.id, '#111111'));
    expect(new Set(styles.map((one) => one.skin)).size).toBe(SKIN_TONES.length);
    expect(new Set(styles.map((one) => one.hairStyle)).size).toBe(HAIR_STYLES.length);
    // Борода — у четверти игроков, с запасом на разброс.
    const beards = styles.filter((one) => one.beard).length / styles.length;
    expect(beards).toBeGreaterThan(0.2);
    expect(beards).toBeLessThan(0.3);
  });
});
