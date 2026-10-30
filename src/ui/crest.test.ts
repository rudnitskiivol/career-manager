import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/default.json';
import { generateLeague, parseLeagueDataset } from '@core/index';
import { contrast, CREST_COLORS, crestStyle, MIN_PAIR_CONTRAST } from './crest.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 2026);
const styles = league.clubs.map((club) => crestStyle(club.id, club.shortName));

describe('эмблема клуба', () => {
  it('детерминирована по id клуба', () => {
    for (const club of league.clubs) {
      expect(crestStyle(club.id, club.shortName)).toEqual(crestStyle(club.id, club.shortName));
    }
  });

  it('цвета пары различимы, инициалы читаются (контраст не ниже 4.5:1)', () => {
    for (const style of styles) {
      expect(contrast(style.primary, style.secondary)).toBeGreaterThanOrEqual(MIN_PAIR_CONTRAST);
      expect(contrast(style.ink, style.primary), style.primary).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('у каждого цвета палитры есть пара и читаемые инициалы', () => {
    for (const color of CREST_COLORS) {
      const pairs = CREST_COLORS.filter((other) => contrast(color, other) >= MIN_PAIR_CONTRAST);
      expect(pairs.length, color).toBeGreaterThanOrEqual(3);
      expect(Math.max(contrast(color, '#ffffff'), contrast(color, '#111111')), color).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('клубы лиги различаются: цвета и узор не повторяются целиком', () => {
    const keys = styles.map((style) => `${style.primary}/${style.secondary}/${style.pattern}/${style.shape}`);
    expect(new Set(keys).size).toBe(keys.length);
    // Основных цветов в лиге не меньше половины палитры: лига не одноцветная.
    expect(new Set(styles.map((style) => style.primary)).size).toBeGreaterThanOrEqual(6);
  });

  it('инициалы — из короткого имени', () => {
    expect(crestStyle('x', 'ash').initials).toBe('ASH');
  });
});
