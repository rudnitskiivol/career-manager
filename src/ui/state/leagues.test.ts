import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { importLeaguePack } from './leagues.ts';

const pack = (id: string) =>
  zipSync({
    'league.json': strToU8(JSON.stringify({ ...datasetJson, id, name: 'Своя лига' })),
    'squads/ASH.json': strToU8(JSON.stringify([{ name: 'Ivan Petrov', position: 'ST' }])),
  });

describe('importLeaguePack', () => {
  it('отдаёт проверенный датасет и пакет для хранилища с тем же id', () => {
    const { dataset, stored } = importLeaguePack(pack('custom'));
    expect(dataset.name).toBe('Своя лига');
    expect(dataset.clubs[0]!.players).toEqual([{ name: 'Ivan Petrov', position: 'ST' }]);
    expect(stored.id).toBe('custom');
  });

  it('отвергает id встроенной лиги и id, непригодный для имени файла', () => {
    expect(() => importLeaguePack(pack('default'))).toThrow(/занят встроенной лигой/);
    expect(() => importLeaguePack(pack('DEFAULT'))).toThrow(/занят встроенной лигой/);
    expect(() => importLeaguePack(pack('моя лига'))).toThrow(/только латиницу/);
  });
});
