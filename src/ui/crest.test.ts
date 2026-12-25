import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/default.json';
import { generateLeague, parseLeagueDataset } from '@core/index';
import { colorDistance, contrast, CREST_COLORS, crestStyle, inkOn, KIT_DISTANCE, matchKits, MIN_PAIR_CONTRAST } from './crest.ts';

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

describe('форма на матч', () => {
  it('команды любых двух клубов различимы, номера читаются', () => {
    for (const home of styles) {
      for (const away of styles) {
        const kits = matchKits(home, away);
        expect(colorDistance(kits.home, kits.away), `${kits.home} ${kits.away}`).toBeGreaterThanOrEqual(KIT_DISTANCE);
        expect(contrast(inkOn(kits.away), kits.away)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('хозяева — в основном цвете, гости меняют его только при совпадении', () => {
    const red = { ...(styles[0] as (typeof styles)[number]), primary: '#c8102e', secondary: '#f4f4f4' };
    const blue = { ...red, primary: '#0a3d91' };
    const maroon = { ...red, primary: '#7a1f2b', secondary: '#5bb3e6' };
    expect(matchKits(red, blue)).toEqual({ home: '#c8102e', away: '#0a3d91' });
    expect(matchKits(red, maroon)).toEqual({ home: '#c8102e', away: '#5bb3e6' });
  });
});
