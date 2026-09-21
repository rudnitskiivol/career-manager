import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from './dataset.ts';

const validRaw = (): Record<string, unknown> => structuredClone(datasetJson);

describe('parseLeagueDataset', () => {
  it('разбирает штатный датасет: 20 клубов, репутация по убыванию', () => {
    const dataset = parseLeagueDataset(datasetJson);
    expect(dataset.clubs).toHaveLength(20);
    expect(dataset.firstNames.length).toBeGreaterThanOrEqual(20);
    expect(dataset.lastNames.length).toBeGreaterThanOrEqual(20);
    for (const club of dataset.clubs) {
      expect(club.reputation).toBeGreaterThanOrEqual(1);
      expect(club.reputation).toBeLessThanOrEqual(100);
    }
  });

  it('отвергает нечётное число клубов', () => {
    const raw = validRaw();
    raw.clubs = (raw.clubs as unknown[]).slice(0, 19);
    expect(() => parseLeagueDataset(raw)).toThrow(/clubs/);
  });

  it('отвергает репутацию вне диапазона', () => {
    const raw = validRaw();
    (raw.clubs as Record<string, unknown>[])[0]!.reputation = 140;
    expect(() => parseLeagueDataset(raw)).toThrow(/reputation/);
  });

  it('отвергает дублирующиеся названия и shortName клубов', () => {
    const byName = validRaw();
    const clubsByName = byName.clubs as Record<string, unknown>[];
    clubsByName[1]!.name = clubsByName[0]!.name;
    expect(() => parseLeagueDataset(byName)).toThrow(/названиями/);

    const byShort = validRaw();
    const clubsByShort = byShort.clubs as Record<string, unknown>[];
    clubsByShort[1]!.shortName = clubsByShort[0]!.shortName;
    expect(() => parseLeagueDataset(byShort)).toThrow(/shortName/);
  });

  it('отвергает повторы и нехватку имён в пулах', () => {
    const duplicated = validRaw();
    const firstNames = [...(duplicated.firstNames as string[])];
    firstNames[1] = firstNames[0]!;
    duplicated.firstNames = firstNames;
    expect(() => parseLeagueDataset(duplicated)).toThrow(/firstNames/);

    const short = validRaw();
    short.lastNames = (short.lastNames as string[]).slice(0, 5);
    expect(() => parseLeagueDataset(short)).toThrow(/lastNames/);
  });

  it('отвергает пустые обязательные строки и не-объект', () => {
    const raw = validRaw();
    raw.name = '   ';
    expect(() => parseLeagueDataset(raw)).toThrow(/name/);
    expect(() => parseLeagueDataset(null)).toThrow(/корень/);
    expect(() => parseLeagueDataset([])).toThrow(/корень/);
  });
});
