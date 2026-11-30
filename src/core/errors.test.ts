import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/default.json';
import { parseLeagueDataset } from './data/dataset.ts';
import { CodedError } from './errors.ts';
import { parseSave } from './save/save.ts';
import { canonicalJson } from './save/json.ts';

/** Код и параметры ошибки, которую бросает вызов. */
function caught(run: () => unknown): { code: string; params: Readonly<Record<string, string | number>> } {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(CodedError);
    const coded = error as CodedError;
    return { code: coded.code, params: coded.params };
  }
  throw new Error('ошибки не было');
}

describe('ошибки для игрока — код и параметры', () => {
  it('сейв: не JSON, будущая версия, поле не того типа', () => {
    expect(caught(() => parseSave('{сломано')).code).toBe('save.not-json');
    expect(caught(() => parseSave(canonicalJson({ version: 999, game: {} })))).toMatchObject({
      code: 'save.version',
      params: { version: 999 },
    });
    expect(caught(() => parseSave(canonicalJson({ version: 1, game: [] })))).toEqual({
      code: 'save.object',
      params: { path: 'save.game' },
    });
  });

  it('датасет: путь поля и параметры правила', () => {
    const raw = structuredClone(datasetJson) as Record<string, unknown>;
    const clubs = raw.clubs as Record<string, unknown>[];
    (clubs[0] as Record<string, unknown>).reputation = 500;
    expect(caught(() => parseLeagueDataset(raw))).toEqual({
      code: 'dataset.int-range',
      params: { path: 'clubs[0].reputation', min: 1, max: 100 },
    });
    expect(caught(() => parseLeagueDataset(null))).toMatchObject({ code: 'dataset.object', params: { path: 'root' } });
  });
});
