/**
 * Пакет пользовательской лиги: zip с world.json (несколько стран), country.json
 * (страна с дивизионами) или league.json (одна лига), необязательными составами и
 * эмблемами и фото игроков. Здесь только распаковка и раскладка файлов; правила датасета
 * проверяет ядро (`parseLeagueDataset`), а интерфейс решает, что с ним делать.
 */
import { unzipSync } from 'fflate';
import type { ErrorParams } from '@core/index';
import { CodedError, seedPlayerId } from '@core/index';
import type { IStorage } from './types.ts';

/**
 * Предел размера самого zip. Пакет мира с фото всех игроков — около 9000
 * снимков по 4–5 КБ, поэтому пределы рассчитаны на десятки мегабайт.
 */
export const PACK_MAX_ZIP_BYTES = 100 * 1024 * 1024;
/** Предел распакованного объёма: защищает от zip-бомбы. */
export const PACK_MAX_UNPACKED_BYTES = 200 * 1024 * 1024;
export const PACK_MAX_FILES = 20_000;
export const PACK_MAX_LOGO_BYTES = 512 * 1024;
export const PACK_MAX_PHOTO_BYTES = 256 * 1024;

/** Разобранный пакет: главный файл с подставленными составами и эмблемы по shortName. */
export interface RawLeaguePack {
  /** JSON лиги или страны; составы из squads/ уже лежат в players клубов. */
  readonly league: unknown;
  /** data:-URL эмблем по shortName клуба в нижнем регистре. */
  readonly logos: Readonly<Record<string, string>>;
  /** data:-URL фото по id игрока; поле `photo` из игроков пакета убрано — ядро о фото не знает. */
  readonly photos: Readonly<Record<string, string>>;
}

/** Пакет в хранилище: проверенный ядром датасет, эмблемы по id клуба и фото по id игрока. */
export interface StoredLeaguePack {
  readonly id: string;
  readonly league: unknown;
  readonly logos: Readonly<Record<string, string>>;
  readonly photos: Readonly<Record<string, string>>;
}

export interface LeaguePackInfo {
  readonly id: string;
  readonly name: string;
  readonly clubCount: number;
  readonly sizeBytes: number;
}

export interface ILeaguePacks {
  list(): Promise<LeaguePackInfo[]>;
  read(id: string): Promise<StoredLeaguePack | null>;
  write(pack: StoredLeaguePack): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Ошибки распаковки пакета: код и параметры, текст для игрока — в каталоге интерфейса. */
export type PackErrorCode =
  | 'pack.utf8'
  | 'pack.json'
  | 'pack.logo-size'
  | 'pack.png'
  | 'pack.svg'
  | 'pack.photo-size'
  | 'pack.photo-format'
  | 'pack.many-main'
  | 'pack.no-main'
  | 'pack.league-clubs'
  | 'pack.country-divisions'
  | 'pack.world-countries'
  | 'pack.zip-size'
  | 'pack.too-many'
  | 'pack.not-zip'
  | 'pack.unpacked-size'
  | 'pack.unknown-club'
  | 'pack.outside'
  | 'pack.squad-twice'
  | 'pack.logo-twice'
  | 'pack.unknown-file'
  | 'pack.photo-field'
  | 'pack.photo-missing'
  | 'pack.photo-unused';

function fail(code: PackErrorCode, params: ErrorParams, message: string): never {
  throw new CodedError(code, params, `Пакет лиги: ${message}`);
}

/** Служебные файлы архиваторов: их кладут в zip без ведома автора. */
function isJunk(path: string): boolean {
  const name = path.split('/').pop() ?? '';
  return path.startsWith('__MACOSX/') || name === '.DS_Store' || name === 'Thumbs.db';
}

function decodeJson(bytes: Uint8Array, path: string): unknown {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail('pack.utf8', { path }, `${path} не в кодировке UTF-8`);
  }
  try {
    // BOM от «Блокнота» не должен ломать разбор.
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as unknown;
  } catch (error) {
    fail('pack.json', { path, detail: error instanceof Error ? error.message : '' }, `${path} не является корректным JSON (${error instanceof Error ? error.message : ''})`);
  }
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function logoUrl(bytes: Uint8Array, path: string, extension: 'png' | 'svg'): string {
  if (bytes.length > PACK_MAX_LOGO_BYTES) {
    fail('pack.logo-size', { path, max: PACK_MAX_LOGO_BYTES / 1024 }, `${path} больше ${PACK_MAX_LOGO_BYTES / 1024} КБ`);
  }
  if (extension === 'png') {
    if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
      fail('pack.png', { path }, `${path} не является PNG-файлом`);
    }
    return `data:image/png;base64,${base64(bytes)}`;
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 4096));
  if (!/<svg[\s>]/i.test(head)) {
    fail('pack.svg', { path }, `${path} не является SVG-файлом`);
  }
  return `data:image/svg+xml;base64,${base64(bytes)}`;
}

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function photoUrl(bytes: Uint8Array, path: string): string {
  if (bytes.length > PACK_MAX_PHOTO_BYTES) {
    fail('pack.photo-size', { path, max: PACK_MAX_PHOTO_BYTES / 1024 }, `${path} больше ${PACK_MAX_PHOTO_BYTES / 1024} КБ`);
  }
  if (PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    return `data:image/png;base64,${base64(bytes)}`;
  }
  if (JPEG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    return `data:image/jpeg;base64,${base64(bytes)}`;
  }
  fail('pack.photo-format', { path }, `${path} не является PNG- или JPEG-файлом`);
}

/** Главный файл пакета: страна с дивизионами (v2) или одна лига (v1). */
const MAIN_FILES = ['world.json', 'country.json', 'league.json'] as const;
type MainFile = (typeof MAIN_FILES)[number];

/**
 * Корень пакета и его главный файл. Если всё лежит в одной папке (так zip
 * делает «Отправить → Сжатая папка»), пути считаются от неё.
 */
function findMain(paths: readonly string[]): { readonly root: string; readonly main: MainFile } {
  const roots = new Set(paths.map((path) => path.split('/')[0]));
  const [single] = roots;
  const candidates = ['', ...(roots.size === 1 && single !== undefined ? [`${single}/`] : [])];
  for (const root of candidates) {
    const found = MAIN_FILES.filter((main) => paths.includes(`${root}${main}`));
    if (found.length > 1) {
      fail('pack.many-main', { files: found.join(', ') }, `в архиве одновременно ${found.join(' и ')} — оставьте один главный файл`);
    }
    if (found[0] !== undefined) {
      return { root, main: found[0] };
    }
  }
  fail('pack.no-main', {}, 'в корне архива нет world.json, country.json или league.json');
}

function asRecordOrEmpty(value: unknown): Record<string, unknown> {
  return (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Клубы дивизионов: у каждого дивизиона свой список clubs. */
function divisionClubs(divisions: unknown): Record<string, unknown>[] {
  return listOf(divisions).flatMap((division) => listOf(asRecordOrEmpty(division).clubs).map(asRecordOrEmpty));
}

/**
 * Записи клубов главного файла — те самые объекты разобранного JSON: по ним
 * же потом подставляются составы.
 */
function clubRecords(main: MainFile, data: unknown): Record<string, unknown>[] {
  const record = asRecordOrEmpty(data);
  if (main === 'league.json') {
    if (!Array.isArray(record.clubs)) {
      fail('pack.league-clubs', {}, 'league.json должен содержать массив clubs');
    }
    return record.clubs.map(asRecordOrEmpty);
  }
  if (main === 'country.json') {
    if (!Array.isArray(record.divisions)) {
      fail('pack.country-divisions', {}, 'country.json должен содержать массив divisions');
    }
    return divisionClubs(record.divisions);
  }
  if (!Array.isArray(record.countries)) {
    fail('pack.world-countries', {}, 'world.json должен содержать массив countries');
  }
  return record.countries.flatMap((country) => divisionClubs(asRecordOrEmpty(country).divisions));
}

/** Главный файл, где у найденных клубов подставлены составы. */
function withPlayers(data: unknown, players: ReadonlyMap<object, unknown>): unknown {
  if (Array.isArray(data)) {
    return data.map((item) => withPlayers(item, players));
  }
  if (typeof data !== 'object' || data === null) {
    return data;
  }
  const squad = players.get(data);
  if (squad !== undefined) {
    return { ...data, players: squad };
  }
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, withPlayers(value, players)]));
}

/** Распаковывает zip пакета и раскладывает составы и эмблемы по клубам. */
export function readLeaguePack(zip: Uint8Array): RawLeaguePack {
  if (zip.length > PACK_MAX_ZIP_BYTES) {
    fail('pack.zip-size', { max: PACK_MAX_ZIP_BYTES / 1024 / 1024 }, `архив больше ${PACK_MAX_ZIP_BYTES / 1024 / 1024} МБ`);
  }
  let files: Record<string, Uint8Array>;
  let declared = 0;
  let count = 0;
  try {
    files = unzipSync(zip, {
      // Фильтр видит заявленные размеры до распаковки: бомба отсекается заранее.
      filter: (file) => {
        if (file.name.endsWith('/') || isJunk(file.name)) {
          return false;
        }
        count += 1;
        declared += file.originalSize;
        if (count > PACK_MAX_FILES || declared > PACK_MAX_UNPACKED_BYTES) {
          fail('pack.too-many', { files: PACK_MAX_FILES, max: PACK_MAX_UNPACKED_BYTES / 1024 / 1024 }, `в архиве больше ${PACK_MAX_FILES} файлов или больше ${PACK_MAX_UNPACKED_BYTES / 1024 / 1024} МБ данных`);
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof CodedError) {
      throw error;
    }
    fail('pack.not-zip', {}, 'файл не является zip-архивом или повреждён');
  }
  const unpacked = Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0);
  if (unpacked > PACK_MAX_UNPACKED_BYTES) {
    fail('pack.unpacked-size', { max: PACK_MAX_UNPACKED_BYTES / 1024 / 1024 }, `распакованные данные больше ${PACK_MAX_UNPACKED_BYTES / 1024 / 1024} МБ`);
  }

  const { root, main } = findMain(Object.keys(files));
  const data = decodeJson(files[`${root}${main}`] as Uint8Array, main);
  const byShort = new Map<string, Record<string, unknown>>();
  for (const club of clubRecords(main, data)) {
    if (typeof club.shortName === 'string') {
      byShort.set(club.shortName.toLowerCase(), club);
    }
  }
  const clubOf = (short: string, path: string): Record<string, unknown> => {
    const club = byShort.get(short.toLowerCase());
    if (club === undefined) {
      fail('pack.unknown-club', { path, main, club: short }, `${path}: в ${main} нет клуба с shortName «${short}»`);
    }
    return club;
  };

  const players = new Map<object, unknown>();
  const logos: Record<string, string> = {};
  const photoFiles = new Map<string, Uint8Array>();
  for (const [fullPath, bytes] of Object.entries(files)) {
    if (!fullPath.startsWith(root)) {
      fail('pack.outside', { path: fullPath }, `${fullPath} лежит вне папки пакета`);
    }
    const path = fullPath.slice(root.length);
    if (path === main) {
      continue;
    }
    const squad = /^squads\/([^/]+)\.json$/i.exec(path);
    if (squad !== null) {
      const club = clubOf(squad[1] as string, path);
      if (club.players !== undefined) {
        fail('pack.squad-twice', { path, main }, `${path}: игроки клуба уже заданы в ${main}`);
      }
      players.set(club, decodeJson(bytes, path));
      continue;
    }
    const logo = /^logos\/([^/]+)\.(png|svg)$/i.exec(path);
    if (logo !== null) {
      const club = clubOf(logo[1] as string, path);
      const key = (club.shortName as string).toLowerCase();
      if (logos[key] !== undefined) {
        fail('pack.logo-twice', { path }, `${path}: у клуба уже есть эмблема`);
      }
      logos[key] = logoUrl(bytes, path, (logo[2] as string).toLowerCase() as 'png' | 'svg');
      continue;
    }
    const photo = /^photos\/([^/]+\.(?:png|jpe?g))$/i.exec(path);
    if (photo !== null) {
      photoFiles.set((photo[1] as string).toLowerCase(), bytes);
      continue;
    }
    fail(
      'pack.unknown-file',
      { path, main },
      `неизвестный файл ${path}; ожидаются ${main}, squads/<shortName>.json, logos/<shortName>.png|svg, photos/<файл>.png|jpg`,
    );
  }

  const photos = takePhotos(byShort, players, photoFiles);
  return { league: withPlayers(data, players), logos, photos };
}

/**
 * Фото игроков: поле `photo` ссылается на файл в photos/. Поле из игрока
 * убирается, а фото ложится по id, который генератор даст игроку пакета.
 */
function takePhotos(
  byShort: ReadonlyMap<string, Record<string, unknown>>,
  players: Map<object, unknown>,
  files: ReadonlyMap<string, Uint8Array>,
): Record<string, string> {
  const photos: Record<string, string> = {};
  const used = new Set<string>();
  for (const club of byShort.values()) {
    const squad = players.get(club) ?? club.players;
    if (!Array.isArray(squad) || !squad.some((player) => asRecordOrEmpty(player).photo !== undefined)) {
      continue;
    }
    const shortName = club.shortName as string;
    const stripped = squad.map((item: unknown, index) => {
      const player = asRecordOrEmpty(item);
      if (player.photo === undefined) {
        return item;
      }
      const at = `${shortName}.players[${index}].photo`;
      if (typeof player.photo !== 'string' || player.photo === '') {
        fail('pack.photo-field', { path: at }, `${at} должно быть именем файла из photos/`);
      }
      const name = player.photo.replace(/^photos\//i, '').toLowerCase();
      const bytes = files.get(name);
      if (bytes === undefined) {
        fail('pack.photo-missing', { path: at, file: `photos/${player.photo.replace(/^photos\//i, '')}` }, `${at}: в архиве нет файла photos/${player.photo.replace(/^photos\//i, '')}`);
      }
      photos[seedPlayerId(shortName, index)] = photoUrl(bytes, `photos/${name}`);
      used.add(name);
      const rest: Record<string, unknown> = { ...player };
      delete rest.photo;
      return rest;
    });
    players.set(club, stripped);
  }
  for (const name of files.keys()) {
    if (!used.has(name)) {
      fail('pack.photo-unused', { file: `photos/${name}` }, `photos/${name} не указан ни у одного игрока в поле photo`);
    }
  }
  return photos;
}

function packName(league: unknown, id: string): { name: string; clubCount: number } {
  const record = asRecordOrEmpty(league);
  // Дивизионы страны (country.json) или всех стран мира (world.json).
  const countries = Array.isArray(record.countries) ? record.countries : [];
  const divisions = [
    ...(Array.isArray(record.divisions) ? record.divisions : []),
    ...countries.flatMap((country) => {
      const own = asRecordOrEmpty(country).divisions;
      return Array.isArray(own) ? own : [];
    }),
  ];
  const divisionClubs = divisions.reduce((sum: number, division) => {
    const clubs = asRecordOrEmpty(division).clubs;
    return sum + (Array.isArray(clubs) ? clubs.length : 0);
  }, 0);
  return {
    name: typeof record.name === 'string' ? record.name : id,
    clubCount: Array.isArray(record.clubs) ? record.clubs.length : divisionClubs,
  };
}

/** Пакеты поверх любого текстового хранилища: один пакет — один JSON-текст. */
export function storedPacks(store: IStorage): ILeaguePacks {
  const read = async (id: string): Promise<StoredLeaguePack | null> => {
    const text = await store.read(id);
    if (text === null) {
      return null;
    }
    const parsed = JSON.parse(text) as {
      league?: unknown;
      logos?: Record<string, string>;
      photos?: Record<string, string>;
    };
    return { id, league: parsed.league, logos: parsed.logos ?? {}, photos: parsed.photos ?? {} };
  };
  return {
    list: async () => {
      const slots = await store.list();
      const infos: LeaguePackInfo[] = [];
      for (const slot of slots) {
        const pack = await read(slot.id).catch(() => null);
        if (pack !== null) {
          infos.push({ id: slot.id, sizeBytes: slot.sizeBytes, ...packName(pack.league, slot.id) });
        }
      }
      return infos;
    },
    read,
    write: (pack) =>
      store.write(pack.id, JSON.stringify({ league: pack.league, logos: pack.logos, photos: pack.photos })),
    remove: (id) => store.remove(id),
  };
}
