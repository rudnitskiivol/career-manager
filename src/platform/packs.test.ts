import { readdirSync, readFileSync, statSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/default.json';
import { generateLeague, parseLeagueDataset } from '@core/index';
import { PACK_MAX_LOGO_BYTES, PACK_MAX_PHOTO_BYTES, PACK_MAX_UNPACKED_BYTES, readLeaguePack, storedPacks } from './packs.ts';
import { memoryStorage } from './storage.ts';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const SVG = strToU8('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>');

const league = { ...datasetJson, id: 'custom', name: 'Своя лига' };
const json = (value: unknown) => strToU8(JSON.stringify(value));

function zip(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files);
}

describe('readLeaguePack', () => {
  it('подставляет составы в клубы и собирает эмблемы по shortName', () => {
    const pack = readLeaguePack(
      zip({
        'league.json': json(league),
        'squads/ASH.json': json([{ name: 'Ivan Petrov', position: 'ST' }]),
        'logos/ash.png': PNG,
        'logos/NOR.svg': SVG,
      }),
    );
    const dataset = parseLeagueDataset(pack.league);
    expect(dataset.id).toBe('custom');
    expect(dataset.clubs[0]!.players).toEqual([{ name: 'Ivan Petrov', position: 'ST' }]);
    expect(dataset.clubs[1]!.players).toBeUndefined();
    expect(Object.keys(pack.logos).sort()).toEqual(['ash', 'nor']);
    expect(pack.logos.ash).toMatch(/^data:image\/png;base64,/);
    expect(pack.logos.nor).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('понимает архив с одной папкой в корне и пропускает служебные файлы', () => {
    const pack = readLeaguePack(
      zip({
        'my-league/league.json': json(league),
        'my-league/logos/ASH.png': PNG,
        '__MACOSX/my-league/._league.json': new Uint8Array([0]),
        'my-league/.DS_Store': new Uint8Array([0]),
      }),
    );
    expect(Object.keys(pack.logos)).toEqual(['ash']);
  });

  it('снимает BOM в начале JSON', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...json(league)]);
    expect(() => readLeaguePack(zip({ 'league.json': withBom }))).not.toThrow();
  });

  it('отвергает не-zip, архив без league.json и битый JSON', () => {
    expect(() => readLeaguePack(strToU8('не архив'))).toThrow(/не является zip/);
    expect(() => readLeaguePack(zip({ 'readme.txt': strToU8('x') }))).toThrow(/нет world.json, country.json или league.json/);
    expect(() => readLeaguePack(zip({ 'league.json': strToU8('{') }))).toThrow(
      /league\.json не является корректным JSON/,
    );
  });

  it('ошибка пакета — код и параметры для каталога интерфейса', () => {
    expect(() => readLeaguePack(strToU8('не архив'))).toThrow(expect.objectContaining({ code: 'pack.not-zip' }));
    expect(() => readLeaguePack(zip({ 'league.json': strToU8('{') }))).toThrow(
      expect.objectContaining({ code: 'pack.json', params: expect.objectContaining({ path: 'league.json' }) }),
    );
  });

  it('отвергает неизвестные файлы и клубы, которых нет в лиге', () => {
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'notes.txt': strToU8('x') })),
    ).toThrow(/неизвестный файл notes\.txt/);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'logos/XXX.png': PNG })),
    ).toThrow(/logos\/XXX\.png: в league\.json нет клуба/);
  });

  it('отвергает двойные составы и двойные эмблемы клуба', () => {
    const inline = {
      ...league,
      clubs: league.clubs.map((club, index) =>
        index === 0 ? { ...club, players: [{ name: 'A B', position: 'ST' }] } : club,
      ),
    };
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(inline), 'squads/ASH.json': json([]) })),
    ).toThrow(/уже заданы в league\.json/);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'logos/ASH.png': PNG, 'logos/ASH.svg': SVG })),
    ).toThrow(/уже есть эмблема/);
  });

  it('отвергает подделанные и слишком большие эмблемы', () => {
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'logos/ASH.png': SVG })),
    ).toThrow(/не является PNG/);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'logos/ASH.svg': PNG })),
    ).toThrow(/не является SVG/);
    const huge = new Uint8Array(PACK_MAX_LOGO_BYTES + 1);
    huge.set(PNG);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'logos/ASH.png': huge })),
    ).toThrow(/больше 512 КБ/);
  });

  it('отвергает архив, распакованный объём которого слишком велик', () => {
    // Сотни мегабайт нулей сжимаются до мегабайта — так выглядит zip-бомба.
    const bomb = zip({ 'league.json': json(league), 'squads/ASH.json': new Uint8Array(PACK_MAX_UNPACKED_BYTES + 1) });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(() => readLeaguePack(bomb)).toThrow(/МБ данных/);
  });
});

describe('readLeaguePack: фото игроков', () => {
  it('фото ложатся по id игрока, поле photo из игроков убирается', () => {
    const inline = {
      ...league,
      clubs: league.clubs.map((club, index) =>
        index === 1 ? { ...club, players: [{ name: 'Inline Keeper', position: 'GK', photo: 'photos/Keeper.PNG' }] } : club,
      ),
    };
    const pack = readLeaguePack(
      zip({
        'league.json': json(inline),
        'squads/ASH.json': json([
          { name: 'Ivan Petrov', position: 'ST', photo: 'ivan.jpg' },
          { name: 'No Photo', position: 'CB' },
          { name: 'Oleg Sidorov', position: 'GK', photo: 'oleg.png' },
        ]),
        'photos/ivan.jpg': JPEG,
        'photos/oleg.png': PNG,
        'photos/keeper.png': PNG,
      }),
    );
    expect(Object.keys(pack.photos).sort()).toEqual(['ash-01', 'ash-03', 'nor-01']);
    expect(pack.photos['ash-01']).toMatch(/^data:image\/jpeg;base64,/);
    expect(pack.photos['ash-03']).toMatch(/^data:image\/png;base64,/);
    const dataset = parseLeagueDataset(pack.league);
    expect(dataset.clubs[0]!.players!.map((player) => Object.keys(player))).toEqual([
      ['name', 'position'],
      ['name', 'position'],
      ['name', 'position'],
    ]);
    expect(dataset.clubs[1]!.players).toEqual([{ name: 'Inline Keeper', position: 'GK' }]);
  });

  it('нет файла, лишний файл, не картинка и слишком большое фото — ошибки', () => {
    const squad = (photo: unknown) => json([{ name: 'Ivan Petrov', position: 'ST', photo }]);
    expect(() => readLeaguePack(zip({ 'league.json': json(league), 'squads/ASH.json': squad('x.png') }))).toThrow(
      /ASH\.players\[0\]\.photo: в архиве нет файла photos\/x\.png/,
    );
    expect(() => readLeaguePack(zip({ 'league.json': json(league), 'photos/x.png': PNG }))).toThrow(
      /photos\/x\.png не указан ни у одного игрока/,
    );
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'squads/ASH.json': squad(5), 'photos/x.png': PNG })),
    ).toThrow(/photo должно быть именем файла/);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'squads/ASH.json': squad('x.png'), 'photos/x.png': SVG })),
    ).toThrow(/не является PNG- или JPEG-файлом/);
    const huge = new Uint8Array(PACK_MAX_PHOTO_BYTES + 1);
    huge.set(PNG);
    expect(() =>
      readLeaguePack(zip({ 'league.json': json(league), 'squads/ASH.json': squad('x.png'), 'photos/x.png': huge })),
    ).toThrow(/больше 256 КБ/);
    expect(() => readLeaguePack(zip({ 'league.json': json(league), 'photos/x.gif': PNG }))).toThrow(/неизвестный файл/);
  });

  it('пример data/packs/example грузится с фото, чертами и номерами', () => {
    const files: Record<string, Uint8Array> = {};
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = `${dir}/${name}`;
        if (statSync(path).isDirectory()) walk(path);
        else files[path.slice('data/packs/example/'.length)] = readFileSync(path);
      }
    };
    walk('data/packs/example');
    const pack = readLeaguePack(zip(files));
    expect(Object.keys(pack.photos).sort()).toEqual(['hbt-01', 'hbt-02']);
    const dataset = parseLeagueDataset(pack.league);
    const hbt = generateLeague(dataset, 7).clubs.find((club) => club.id === 'hbt')!;
    expect(hbt.squad[0]).toMatchObject({ name: 'Mikael Strand', number: 9, traits: ['finisher', 'leader'] });
    expect(hbt.squad[2]).toMatchObject({ name: 'Aron Vestby', number: 1, traits: ['shot-stopper'] });
  });
});

describe('readLeaguePack: страна с дивизионами (v2)', () => {
  const country = JSON.parse(readFileSync('data/packs/example-country/country.json', 'utf8')) as {
    divisions: { clubs: unknown[] }[];
  };

  it('country.json грузится, состав встаёт к клубу внутри дивизиона', () => {
    const pack = readLeaguePack(
      zip({
        'country.json': json(country),
        'squads/SMT.json': json([{ name: 'Rune Halvorsen', position: 'ST' }]),
        'logos/HBT.png': PNG,
      }),
    );
    const dataset = parseLeagueDataset(pack.league);
    expect(dataset.divisions?.map((division) => division.clubShortNames.length)).toEqual([8, 8]);
    const smt = dataset.clubs.find((club) => club.shortName === 'SMT');
    expect(smt?.players).toEqual([{ name: 'Rune Halvorsen', position: 'ST' }]);
    expect(Object.keys(pack.logos)).toEqual(['hbt']);
  });

  it('оба главных файла сразу и клуб вне страны — ошибки', () => {
    expect(() => readLeaguePack(zip({ 'country.json': json(country), 'league.json': json(league) }))).toThrow(
      /одновременно country\.json и league\.json/,
    );
    expect(() => readLeaguePack(zip({ 'country.json': json(country), 'logos/XXX.png': PNG }))).toThrow(
      /в country\.json нет клуба с shortName «XXX»/,
    );
  });

  it('несбалансированная пирамида отвергается при разборе', () => {
    const broken = { ...country, divisions: country.divisions.map((d, i) => (i === 0 ? { ...d, relegate: 3 } : d)) };
    const pack = readLeaguePack(zip({ 'country.json': json(broken) }));
    expect(() => parseLeagueDataset(pack.league)).toThrow(/divisions.*нарушают пирамиду.*вылетают 3/);
  });

  it('в списке пакетов число клубов — по всем дивизионам', async () => {
    const packs = storedPacks(memoryStorage());
    const raw = readLeaguePack(zip({ 'country.json': json(country) }));
    await packs.write({ id: 'example-country', league: raw.league, logos: raw.logos, photos: raw.photos });
    expect((await packs.list())[0]).toMatchObject({ name: 'Прибрежная страна', clubCount: 16 });
  });

  it('у мира из нескольких стран число клубов — по дивизионам всех стран', async () => {
    const packs = storedPacks(memoryStorage());
    const world = {
      id: 'two-countries',
      name: 'Два берега',
      countries: [
        { id: 'a', name: 'А', divisions: country.divisions },
        { id: 'b', name: 'Б', divisions: country.divisions },
      ],
    };
    await packs.write({ id: 'two-countries', league: world, logos: {}, photos: {} });
    expect((await packs.list())[0]).toMatchObject({ name: 'Два берега', clubCount: 32 });
  });
});

describe('storedPacks', () => {
  it('пишет, перечисляет, читает и удаляет пакеты', async () => {
    const packs = storedPacks(memoryStorage());
    const raw = readLeaguePack(zip({ 'league.json': json(league), 'logos/ASH.png': PNG }));
    await packs.write({ id: 'custom', league: raw.league, logos: raw.logos, photos: raw.photos });

    const list = await packs.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'custom', name: 'Своя лига', clubCount: 20 });

    const read = await packs.read('custom');
    expect(read?.logos).toEqual(raw.logos);
    expect(parseLeagueDataset(read?.league).name).toBe('Своя лига');

    await packs.remove('custom');
    expect(await packs.list()).toEqual([]);
    expect(await packs.read('custom')).toBeNull();
  });

  it('не даёт записать пакет с id, опасным для пути файла', async () => {
    const packs = storedPacks(memoryStorage());
    await expect(packs.write({ id: '../evil', league: {}, logos: {}, photos: {} })).rejects.toThrow(
      /Недопустимое имя/,
    );
  });
});

describe('readLeaguePack: мир из нескольких стран (v3)', () => {
  const world = JSON.parse(readFileSync('data/packs/example-world/world.json', 'utf8')) as {
    countries: { coefficients?: number[] }[];
  };

  it('world.json грузится: страны, стартовые коэффициенты, названия еврокубков, состав в клубе страны', () => {
    const pack = readLeaguePack(
      zip({
        'my-world/world.json': json(world),
        'my-world/squads/BHO.json': json([{ name: 'Erik Stolz', position: 'GK' }]),
        'my-world/logos/HBT.svg': SVG,
      }),
    );
    const dataset = parseLeagueDataset(pack.league);
    expect(dataset.countries?.map((country) => country.id)).toEqual(['coast', 'mountain']);
    expect(dataset.countries?.[0]?.coefficientMilli).toEqual([5500, 6250, 4750]);
    expect(dataset.europe).toEqual({ main: 'Кубок двух морей', second: 'Трофей перевалов' });
    expect(dataset.clubs.find((club) => club.shortName === 'BHO')?.players).toEqual([
      { name: 'Erik Stolz', position: 'GK' },
    ]);
    expect(Object.keys(pack.logos)).toEqual(['hbt']);
    // Разобранная форма читается обратно в себя: так датасет лежит в сейве.
    expect(parseLeagueDataset(JSON.parse(JSON.stringify(dataset)))).toEqual(dataset);
  });

  it('повтор id страны, дивизион с id из другой страны и плохой коэффициент — ошибки', () => {
    const twin = { ...world, countries: world.countries.map((country) => ({ ...country, id: 'coast' })) };
    expect(() => parseLeagueDataset(readLeaguePack(zip({ 'world.json': json(twin) })).league)).toThrow(
      /стран с одинаковыми id/,
    );
    const clash = JSON.parse(JSON.stringify(world)) as { countries: { divisions: { id: string }[] }[] };
    clash.countries[1]!.divisions[0]!.id = 'coast-1';
    expect(() => parseLeagueDataset(clash)).toThrow(/дивизионов с одинаковыми id даже в разных странах/);
    const bad = { ...world, countries: world.countries.map((country, index) => (index === 0 ? { ...country, coefficients: [-1] } : country)) };
    expect(() => parseLeagueDataset(bad)).toThrow(/countries\[0\]\.coefficients\[0\]/);
  });

  it('world.json вместе с country.json — ошибка', () => {
    const country = JSON.parse(readFileSync('data/packs/example-country/country.json', 'utf8')) as unknown;
    expect(() => readLeaguePack(zip({ 'world.json': json(world), 'country.json': json(country) }))).toThrow(
      /одновременно world\.json и country\.json/,
    );
  });
});
