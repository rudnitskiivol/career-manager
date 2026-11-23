import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Position } from '../../src/core/index.ts';
import { computeOverall, generateLeague, parseLeagueDataset } from '../../src/core/index.ts';
import { readLeaguePack } from '../../src/platform/packs.ts';
import type { RealName, Row } from './convert.ts';
import { convert, fitAttributes, shortNameFor, traitsOf } from './convert.ts';
import { parseCsv } from './csv.ts';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { idFromFileName, imagesById } from './images.ts';

/** Вымышленные строки в формате sofifa: реальные базы в репозиторий не кладутся. */
const SOFIFA_POSITIONS = ['GK', 'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM, CM', 'CAM', 'CAM', 'LM', 'LW', 'RM', 'RW', 'ST', 'CF'];
const NATIONS = ['Netherlands', 'Portugal', 'Brazil', 'France', 'Atlantis'];

function row(league: string, club: string, clubId: string, index: number, extra: Partial<Record<string, string>> = {}): Row {
  const id = `${clubId}${String(index).padStart(2, '0')}`;
  const keeper = index < 3;
  const value = String(60 + ((index * 7) % 25));
  return {
    player_id: id,
    short_name: `P. Player${id}`,
    long_name: `Pieter${id} Speler${id}`,
    player_positions: SOFIFA_POSITIONS[index] as string,
    overall: String(62 + ((index * 5) % 20)),
    potential: '84',
    wage_eur: '12000',
    age: String(18 + (index % 15)),
    league_id: league,
    league_name: league === '10' ? 'Eredivisie' : league === '308' ? 'Primeira Liga' : '',
    club_team_id: clubId,
    club_name: club,
    club_jersey_number: String(index + 1),
    club_contract_valid_until_year: String(2026 + (index % 4)),
    nationality_name: NATIONS[index % NATIONS.length] as string,
    player_traits: index === 23 ? 'Finesse Shot, Power Shot +, Relentless' : '',
    pace: keeper ? '' : value,
    shooting: keeper ? '' : value,
    passing: keeper ? '' : value,
    dribbling: keeper ? '' : value,
    defending: keeper ? '' : value,
    physic: keeper ? '' : value,
    movement_acceleration: '55',
    movement_sprint_speed: '57',
    attacking_finishing: '20',
    power_shot_power: '50',
    power_long_shots: '20',
    attacking_short_passing: '40',
    skill_long_passing: '45',
    mentality_vision: '40',
    skill_dribbling: '20',
    skill_ball_control: '30',
    defending_marking_awareness: '20',
    defending_standing_tackle: '15',
    defending_sliding_tackle: '15',
    power_strength: '70',
    power_stamina: '40',
    power_jumping: '65',
    goalkeeping_diving: keeper ? '78' : '10',
    goalkeeping_handling: keeper ? '76' : '10',
    goalkeeping_positioning: keeper ? '75' : '10',
    goalkeeping_reflexes: keeper ? '80' : '10',
    ...extra,
  };
}

const CLUBS = [
  ['10', 'Ajax', '1'],
  ['10', 'PSV', '2'],
  ['308', 'SL Benfica', '3'],
  ['308', 'FC Porto', '4'],
] as const;

const rows: Row[] = [
  // У Ajax нет второго LB: дыру закроет свободный агент.
  ...CLUBS.flatMap(([league, club, id]) =>
    SOFIFA_POSITIONS.map((_, index) => index).filter((index) => !(id === '1' && index === 8)).map((index) => row(league, club, id, index)),
  ),
  row('', '', '9', 8, { short_name: 'F. Agent', long_name: 'Free Agent', overall: '64' }),
];
const names = new Map<string, RealName>([['104', { firstName: 'Virgil', lastName: 'Example', commonName: '' }]]);
const options = {
  id: 'fc-test',
  name: 'Тестовая база',
  countries: ['netherlands', 'portugal'],
  europe: { main: 'Лига чемпионов', second: 'Лига Европы' },
  seasonEndYear: 2026,
};

describe('пакет из базы EA FC', () => {
  const { world, report } = convert(rows, names, options);
  const json = JSON.stringify(world);

  it('загружается игрой как zip, мир генерируется без выдуманных игроков', () => {
    const pack = readLeaguePack(zipSync({ 'world.json': strToU8(json) }));
    const league = generateLeague(parseLeagueDataset(pack.league), 7);
    expect(league.clubs.map((club) => club.name).sort()).toEqual(['Ajax', 'FC Porto', 'PSV', 'SL Benfica']);
    const real = new Set(rows.map((one) => one.short_name));
    real.add('Virgil Example');
    for (const club of league.clubs) {
      for (const player of club.squad) {
        expect(real.has(player.name) || player.name.startsWith('Pieter'), `${club.name}: ${player.name}`).toBe(true);
      }
    }
    expect(league.clubs.find((club) => club.name === 'Ajax')!.squad.some((player) => player.name === 'F. Agent')).toBe(true);
    expect(report.join('\n')).toContain('вне пакета: 1');
  });

  it('имя из официальной базы, номер, контракт, нация и сила как у EA', () => {
    const ajax = parseLeagueDataset(world).clubs.find((club) => club.name === 'Ajax')!;
    const virgil = ajax.players!.find((player) => player.name === 'Virgil Example')!;
    expect(virgil).toMatchObject({ position: 'CB', number: 5, nationality: 'atlantis', contractSeasons: 1 });
    for (const player of ajax.players!) {
      const source = rows.find((one) => one.club_team_id === '1' && (player.name === one.short_name || player.name === 'Virgil Example'));
      if (source !== undefined && player.name !== 'Virgil Example') {
        expect(computeOverall(player.attributes!, player.position)).toBe(Number(source.overall));
      }
    }
    expect(world.nations).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'atlantis', name: 'Atlantis' })]));
    expect(world.nations).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'netherlands', name: 'Нидерланды' })]));
  });

  it('фото — у игроков с картинкой, id команд EA — по shortName', () => {
    const withPhotos = convert(rows, names, { ...options, photoIds: new Set(['104', '301', '999']) });
    expect([...withPhotos.photos]).toEqual([
      ['104.jpg', '104'],
      ['301.jpg', '301'],
    ]);
    const ajax = (withPhotos.world.countries as { divisions: { clubs: { name: string; shortName: string; players: { name: string; photo?: string }[] }[] }[] }[])
      .flatMap((country) => country.divisions.flatMap((division) => division.clubs))
      .find((club) => club.name === 'Ajax')!;
    expect(ajax.players.find((player) => player.name === 'Virgil Example')?.photo).toBe('104.jpg');
    expect(ajax.players.filter((player) => player.photo !== undefined)).toHaveLength(1);
    expect(withPhotos.teamIds.get(ajax.shortName)).toBe('1');
  });

  it('одинаковый вход — одинаковый пакет', () => {
    expect(JSON.stringify(convert(rows, names, options).world)).toBe(json);
  });

  it('неизвестная страна и нечётная лига — понятные ошибки', () => {
    expect(() => convert(rows, names, { ...options, countries: ['atlantis'] })).toThrow(/Неизвестная страна «atlantis»/);
    const odd = rows.filter((one) => one.club_team_id !== '4');
    expect(() => convert(odd, names, options)).toThrow(/нечётное число клубов 1/);
  });
});

describe('части конвертера', () => {
  it('сила подгоняется под рейтинг EA с сохранением пропорций', () => {
    const attributes = { pace: 89, shooting: 88, passing: 86, dribbling: 90, defending: 45, physical: 76, goalkeeping: 14 };
    for (const [position, target] of [['RW', 91], ['CB', 70], ['ST', 99], ['GK', 30]] as [Position, number][]) {
      const fitted = fitAttributes(attributes, position, target);
      expect(Math.abs(computeOverall(fitted, position) - target)).toBeLessThanOrEqual(1);
    }
    expect(fitAttributes(attributes, 'RW', 91).dribbling).toBeGreaterThan(fitAttributes(attributes, 'RW', 91).defending);
  });

  it('короткие имена: начало названия, общее первое слово — буква и второе слово', () => {
    const taken = new Set<string>();
    const shared = new Set(['MANCHESTER', 'REAL']);
    expect(shortNameFor('Liverpool', taken, shared)).toBe('LIV');
    expect(shortNameFor('Manchester City', taken, shared)).toBe('MCI');
    expect(shortNameFor('Manchester United', taken, shared)).toBe('MUN');
    expect(shortNameFor('Real Madrid', taken, shared)).toBe('RMA');
    expect(shortNameFor('FC Bayern München', taken, shared)).toBe('BAY');
    expect(shortNameFor('Liverpool Reserves', taken, shared)).toBe('LRE');
  });

  it('черты по стилям игры', () => {
    const base = row('10', 'Ajax', '1', 23);
    expect(traitsOf(base, 'ST')).toEqual(['finisher', 'tireless']);
    expect(traitsOf({ ...base, player_traits: 'Incisive Pass' }, 'CM')).toEqual(['playmaker']);
    expect(traitsOf({ ...base, player_traits: 'Far Reach, Deflector' }, 'GK')).toEqual(['shot-stopper']);
    expect(traitsOf({ ...base, player_traits: 'Bruiser' }, 'CB')).toBeUndefined();
  });

  it('id картинки из имени файла игры', () => {
    expect(idFromFileName('p209331.png')).toBe('209331');
    expect(idFromFileName('l9.png')).toBe('9');
    expect(idFromFileName('crest_256_l0010.png')).toBe('10');
    expect(idFromFileName('face.png')).toBeUndefined();
  });

  it('выбор файла картинки: основные папки раньше особых наборов, нужный вариант, p<id> раньше n<id>', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fc-pack-'));
    try {
      for (const path of ['crest/LaLiga/light/l243.png', 'crest/light/l243.png', 'crest/dark/l243.png', 'crest/dark/l9.png', 'heads/n5.dds', 'heads/p5.dds']) {
        mkdirSync(join(dir, path, '..'), { recursive: true });
        writeFileSync(join(dir, path), '');
      }
      const light = imagesById(join(dir, 'crest'), 'light');
      expect(light.get('243')).toBe(join(dir, 'crest/light/l243.png'));
      expect(light.get('9')).toBe(join(dir, 'crest/dark/l9.png'));
      expect(imagesById(join(dir, 'crest'), 'dark').get('243')).toBe(join(dir, 'crest/dark/l243.png'));
      expect(imagesById(join(dir, 'heads')).get('5')).toBe(join(dir, 'heads/p5.dds'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('CSV с кавычками, запятыми и BOM', () => {
    expect(parseCsv('﻿a,b\n1,"x, ""y"""\r\n2,\n')).toEqual([
      { a: '1', b: 'x, "y"' },
      { a: '2', b: '' },
    ]);
  });
});
