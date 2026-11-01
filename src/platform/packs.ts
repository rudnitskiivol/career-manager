/**
 * Пакет пользовательской лиги: zip с country.json (страна с дивизионами) или
 * league.json (одна лига), необязательными составами и
 * эмблемами. Здесь только распаковка и раскладка файлов; правила датасета
 * проверяет ядро (`parseLeagueDataset`), а интерфейс решает, что с ним делать.
 */
import { unzipSync } from 'fflate';
import type { IStorage } from './types.ts';

/** Предел размера самого zip. */
export const PACK_MAX_ZIP_BYTES = 20 * 1024 * 1024;
/** Предел распакованного объёма: защищает от zip-бомбы. */
export const PACK_MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
export const PACK_MAX_FILES = 500;
export const PACK_MAX_LOGO_BYTES = 512 * 1024;

/** Разобранный пакет: главный файл с подставленными составами и эмблемы по shortName. */
export interface RawLeaguePack {
  /** JSON лиги или страны; составы из squads/ уже лежат в players клубов. */
  readonly league: unknown;
  /** data:-URL эмблем по shortName клуба в нижнем регистре. */
  readonly logos: Readonly<Record<string, string>>;
}

/** Пакет в хранилище: проверенный ядром датасет и эмблемы по id клуба. */
export interface StoredLeaguePack {
  readonly id: string;
  readonly league: unknown;
  readonly logos: Readonly<Record<string, string>>;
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

function fail(message: string): never {
  throw new Error(`Пакет лиги: ${message}`);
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
    fail(`${path} не в кодировке UTF-8`);
  }
  try {
    // BOM от «Блокнота» не должен ломать разбор.
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as unknown;
  } catch (error) {
    fail(`${path} не является корректным JSON (${error instanceof Error ? error.message : ''})`);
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
    fail(`${path} больше ${PACK_MAX_LOGO_BYTES / 1024} КБ`);
  }
  if (extension === 'png') {
    if (!PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
      fail(`${path} не является PNG-файлом`);
    }
    return `data:image/png;base64,${base64(bytes)}`;
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 4096));
  if (!/<svg[\s>]/i.test(head)) {
    fail(`${path} не является SVG-файлом`);
  }
  return `data:image/svg+xml;base64,${base64(bytes)}`;
}

/** Главный файл пакета: страна с дивизионами (v2) или одна лига (v1). */
const MAIN_FILES = ['country.json', 'league.json'] as const;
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
      fail('в архиве одновременно country.json и league.json — оставьте один');
    }
    if (found[0] !== undefined) {
      return { root, main: found[0] };
    }
  }
  fail('в корне архива нет country.json или league.json');
}

/** Где в главном файле лежит клуб: в общем списке (division −1) или в дивизионе. */
interface ClubSlot {
  readonly club: Record<string, unknown>;
  readonly division: number;
  readonly index: number;
}

function asRecordOrEmpty(value: unknown): Record<string, unknown> {
  return (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
}

function clubSlots(main: MainFile, data: unknown): ClubSlot[] {
  const record = asRecordOrEmpty(data);
  const slotsOf = (value: unknown, division: number): ClubSlot[] =>
    (Array.isArray(value) ? value : []).map((club, index) => ({
      club: asRecordOrEmpty(club),
      division,
      index,
    }));
  if (main === 'league.json') {
    if (!Array.isArray(record.clubs)) {
      fail('league.json должен содержать массив clubs');
    }
    return slotsOf(record.clubs, -1);
  }
  if (!Array.isArray(record.divisions)) {
    fail('country.json должен содержать массив divisions');
  }
  return record.divisions.flatMap((division, index) => slotsOf(asRecordOrEmpty(division).clubs, index));
}

/** Главный файл с подставленными составами клубов. */
function withPlayers(main: MainFile, data: unknown, players: ReadonlyMap<ClubSlot, unknown>): unknown {
  const record = asRecordOrEmpty(data);
  const slots = [...players.keys()];
  const patch = (club: unknown, division: number, index: number): unknown => {
    const slot = slots.find((one) => one.division === division && one.index === index);
    return slot === undefined ? club : { ...asRecordOrEmpty(club), players: players.get(slot) };
  };
  if (main === 'league.json') {
    return { ...record, clubs: (record.clubs as unknown[]).map((club, index) => patch(club, -1, index)) };
  }
  return {
    ...record,
    divisions: (record.divisions as unknown[]).map((division, d) => {
      const raw = asRecordOrEmpty(division);
      return Array.isArray(raw.clubs)
        ? { ...raw, clubs: raw.clubs.map((club, index) => patch(club, d, index)) }
        : raw;
    }),
  };
}

/** Распаковывает zip пакета и раскладывает составы и эмблемы по клубам. */
export function readLeaguePack(zip: Uint8Array): RawLeaguePack {
  if (zip.length > PACK_MAX_ZIP_BYTES) {
    fail(`архив больше ${PACK_MAX_ZIP_BYTES / 1024 / 1024} МБ`);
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
          fail(`в архиве больше ${PACK_MAX_FILES} файлов или больше ${PACK_MAX_UNPACKED_BYTES / 1024 / 1024} МБ данных`);
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Пакет лиги')) {
      throw error;
    }
    fail('файл не является zip-архивом или повреждён');
  }
  const unpacked = Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0);
  if (unpacked > PACK_MAX_UNPACKED_BYTES) {
    fail(`распакованные данные больше ${PACK_MAX_UNPACKED_BYTES / 1024 / 1024} МБ`);
  }

  const { root, main } = findMain(Object.keys(files));
  const data = decodeJson(files[`${root}${main}`] as Uint8Array, main);
  const byShort = new Map<string, ClubSlot>();
  for (const slot of clubSlots(main, data)) {
    if (typeof slot.club.shortName === 'string') {
      byShort.set(slot.club.shortName.toLowerCase(), slot);
    }
  }
  const clubOf = (short: string, path: string): ClubSlot => {
    const slot = byShort.get(short.toLowerCase());
    if (slot === undefined) {
      fail(`${path}: в ${main} нет клуба с shortName «${short}»`);
    }
    return slot;
  };

  const players = new Map<ClubSlot, unknown>();
  const logos: Record<string, string> = {};
  for (const [fullPath, bytes] of Object.entries(files)) {
    if (!fullPath.startsWith(root)) {
      fail(`${fullPath} лежит вне папки пакета`);
    }
    const path = fullPath.slice(root.length);
    if (path === main) {
      continue;
    }
    const squad = /^squads\/([^/]+)\.json$/i.exec(path);
    if (squad !== null) {
      const slot = clubOf(squad[1] as string, path);
      if (slot.club.players !== undefined) {
        fail(`${path}: игроки клуба уже заданы в ${main}`);
      }
      players.set(slot, decodeJson(bytes, path));
      continue;
    }
    const logo = /^logos\/([^/]+)\.(png|svg)$/i.exec(path);
    if (logo !== null) {
      const slot = clubOf(logo[1] as string, path);
      const key = (slot.club.shortName as string).toLowerCase();
      if (logos[key] !== undefined) {
        fail(`${path}: у клуба уже есть эмблема`);
      }
      logos[key] = logoUrl(bytes, path, (logo[2] as string).toLowerCase() as 'png' | 'svg');
      continue;
    }
    fail(`неизвестный файл ${path}; ожидаются ${main}, squads/<shortName>.json, logos/<shortName>.png|svg`);
  }

  return { league: withPlayers(main, data, players), logos };
}

function packName(league: unknown, id: string): { name: string; clubCount: number } {
  const record = asRecordOrEmpty(league);
  const divisions = Array.isArray(record.divisions) ? record.divisions : [];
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
    const parsed = JSON.parse(text) as { league?: unknown; logos?: Record<string, string> };
    return { id, league: parsed.league, logos: parsed.logos ?? {} };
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
    write: (pack) => store.write(pack.id, JSON.stringify({ league: pack.league, logos: pack.logos })),
    remove: (id) => store.remove(id),
  };
}
