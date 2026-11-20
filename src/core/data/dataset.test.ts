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

describe('parseLeagueDataset: игроки пакета', () => {
  const withPlayers = (players: unknown): Record<string, unknown> => {
    const raw = validRaw();
    (raw.clubs as Record<string, unknown>[])[0]!.players = players;
    return raw;
  };

  const attributes = {
    pace: 70,
    shooting: 70,
    passing: 70,
    dribbling: 70,
    defending: 70,
    physical: 70,
    goalkeeping: 10,
  };

  it('разбирает частично заданных игроков, не добавляя пустых полей', () => {
    const dataset = parseLeagueDataset(
      withPlayers([
        { name: 'Ivan Petrov', position: 'ST', age: 24, overall: 80 },
        { name: 'Oleg Sidorov', position: 'GK' },
      ]),
    );
    expect(dataset.clubs[0]!.players).toEqual([
      { name: 'Ivan Petrov', position: 'ST', age: 24, overall: 80 },
      { name: 'Oleg Sidorov', position: 'GK' },
    ]);
    expect(dataset.clubs[1]!.players).toBeUndefined();
  });

  it('отвергает неизвестную позицию, лишние поля и overall вместе с attributes', () => {
    expect(() => parseLeagueDataset(withPlayers([{ name: 'A B', position: 'SW' }]))).toThrow(
      /players\[0\]\.position/,
    );
    expect(() =>
      parseLeagueDataset(withPlayers([{ name: 'A B', position: 'ST', speed: 90 }])),
    ).toThrow(/players\[0\]\.speed/);
    expect(() =>
      parseLeagueDataset(withPlayers([{ name: 'A B', position: 'ST', overall: 70, attributes }])),
    ).toThrow(/либо overall, либо attributes/);
    expect(() =>
      parseLeagueDataset(
        withPlayers([{ name: 'A B', position: 'ST', attributes: { ...attributes, pace: 120 } }]),
      ),
    ).toThrow(/attributes\.pace/);
  });

  it('отвергает потенциал ниже силы и повтор основной позиции в дополнительных', () => {
    expect(() =>
      parseLeagueDataset(withPlayers([{ name: 'A B', position: 'ST', overall: 80, potential: 70 }])),
    ).toThrow(/potential/);
    expect(() =>
      parseLeagueDataset(withPlayers([{ name: 'A B', position: 'ST', altPositions: ['ST'] }])),
    ).toThrow(/altPositions/);
  });

  it('отвергает одинаковые имена игроков в разных клубах', () => {
    const raw = withPlayers([{ name: 'A B', position: 'ST' }]);
    (raw.clubs as Record<string, unknown>[])[5]!.players = [{ name: 'A B', position: 'CB' }];
    expect(() => parseLeagueDataset(raw)).toThrow(/clubs\[5\]\.players\[0\]\.name/);
  });

  it('разбирает нацию, черты и номер; черты — в порядке списка', () => {
    const dataset = parseLeagueDataset(
      withPlayers([{ name: 'A B', position: 'ST', nationality: datasetJson.id, traits: ['leader', 'finisher'], number: 9 }]),
    );
    expect(dataset.clubs[0]!.players).toEqual([
      { name: 'A B', position: 'ST', nationality: datasetJson.id, traits: ['finisher', 'leader'], number: 9 },
    ]);
  });

  it('отвергает неизвестную нацию, черту, несовместимые черты и плохой номер', () => {
    const one = (extra: Record<string, unknown>) => () =>
      parseLeagueDataset(withPlayers([{ name: 'A B', position: 'ST', ...extra }]));
    expect(one({ nationality: 'atlantis' })).toThrow(/players\[0\]\.nationality.*«atlantis»/);
    expect(one({ traits: ['wizard'] })).toThrow(/traits\[0\]/);
    expect(one({ traits: ['finisher', 'finisher'] })).toThrow(/не должно повторяться/);
    expect(one({ traits: ['fragile', 'iron'] })).toThrow(/fragile и iron/);
    expect(one({ traits: ['finisher', 'leader', 'composed', 'tireless'] })).toThrow(/не длиннее 3/);
    expect(one({ number: 0 })).toThrow(/number/);
    expect(one({ number: 100 })).toThrow(/number/);
    expect(one({ number: 7.5 })).toThrow(/number/);
    expect(one({ photo: 'a.png' })).toThrow(/players\[0\]\.photo/);
    expect(() =>
      parseLeagueDataset(
        withPlayers([
          { name: 'A B', position: 'ST', number: 9 },
          { name: 'C D', position: 'CB', number: 9 },
        ]),
      ),
    ).toThrow(/одинаковыми number/);
  });

  it('нация игрока проверяется по списку nations, если он есть', () => {
    const raw = withPlayers([{ name: 'A B', position: 'ST', nationality: 'isle' }]);
    expect(() => parseLeagueDataset(raw)).toThrow(/nationality/);
    raw.nations = [
      { id: datasetJson.id, name: 'Своя', colors: ['#000000', '#ffffff'], pattern: 'vertical' },
      { id: 'isle', name: 'Остров', colors: ['#00ff00', '#ffffff'], pattern: 'nordic' },
    ];
    expect(parseLeagueDataset(raw).clubs[0]!.players![0]!.nationality).toBe('isle');
  });

  it('отвергает состав, который после достройки квот больше MAX_SQUAD_SIZE', () => {
    // Квота нападающих — 2, поэтому 8 нападающих дают 25 − 2 + 8 = 31.
    const strikers = Array.from({ length: 8 }, (_, i) => ({ name: `Striker ${i}`, position: 'ST' }));
    expect(() => parseLeagueDataset(withPlayers(strikers))).toThrow(/31 игроков/);
    expect(() => parseLeagueDataset(withPlayers(strikers.slice(0, 7)))).not.toThrow();
  });
});
