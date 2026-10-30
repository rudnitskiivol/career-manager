/**
 * Пакет пользовательской лиги: zip с league.json, необязательными составами и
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

/** Разобранный пакет: league.json с подставленными составами и эмблемы по shortName. */
export interface RawLeaguePack {
  /** JSON лиги; составы из squads/ уже лежат в clubs[].players. */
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

/**
 * Если всё лежит в одной папке (так zip делает «Отправить → Сжатая папка»),
 * пути считаются от неё.
 */
function stripRoot(paths: readonly string[]): string {
  if (paths.includes('league.json')) {
    return '';
  }
  const roots = new Set(paths.map((path) => path.split('/')[0]));
  const [root] = roots;
  if (roots.size === 1 && root !== undefined && paths.includes(`${root}/league.json`)) {
    return `${root}/`;
  }
  fail('в корне архива нет league.json');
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

  const root = stripRoot(Object.keys(files));
  const leagueBytes = files[`${root}league.json`] as Uint8Array;
  const league = decodeJson(leagueBytes, 'league.json');
  const clubs =
    typeof league === 'object' && league !== null && Array.isArray((league as { clubs?: unknown }).clubs)
      ? ((league as { clubs: unknown[] }).clubs)
      : fail('league.json должен содержать массив clubs');
  const clubIndex = new Map<string, number>();
  clubs.forEach((club, index) => {
    const shortName = (club as { shortName?: unknown } | null)?.shortName;
    if (typeof shortName === 'string') {
      clubIndex.set(shortName.toLowerCase(), index);
    }
  });
  const clubOf = (short: string, path: string): number => {
    const index = clubIndex.get(short.toLowerCase());
    if (index === undefined) {
      fail(`${path}: в league.json нет клуба с shortName «${short}»`);
    }
    return index;
  };

  const players = new Map<number, unknown>();
  const logos: Record<string, string> = {};
  for (const [fullPath, bytes] of Object.entries(files)) {
    if (!fullPath.startsWith(root)) {
      fail(`${fullPath} лежит вне папки пакета`);
    }
    const path = fullPath.slice(root.length);
    if (path === 'league.json') {
      continue;
    }
    const squad = /^squads\/([^/]+)\.json$/i.exec(path);
    if (squad !== null) {
      const index = clubOf(squad[1] as string, path);
      if ((clubs[index] as { players?: unknown }).players !== undefined) {
        fail(`${path}: игроки клуба уже заданы в league.json`);
      }
      players.set(index, decodeJson(bytes, path));
      continue;
    }
    const logo = /^logos\/([^/]+)\.(png|svg)$/i.exec(path);
    if (logo !== null) {
      const index = clubOf(logo[1] as string, path);
      const key = ((clubs[index] as { shortName: string }).shortName).toLowerCase();
      if (logos[key] !== undefined) {
        fail(`${path}: у клуба уже есть эмблема`);
      }
      logos[key] = logoUrl(bytes, path, (logo[2] as string).toLowerCase() as 'png' | 'svg');
      continue;
    }
    fail(`неизвестный файл ${path}; ожидаются league.json, squads/<shortName>.json, logos/<shortName>.png|svg`);
  }

  const merged = {
    ...(league as Record<string, unknown>),
    clubs: clubs.map((club, index) =>
      players.has(index) ? { ...(club as Record<string, unknown>), players: players.get(index) } : club,
    ),
  };
  return { league: merged, logos };
}

function packName(league: unknown, id: string): { name: string; clubCount: number } {
  const record = (typeof league === 'object' && league !== null ? league : {}) as {
    name?: unknown;
    clubs?: unknown;
  };
  return {
    name: typeof record.name === 'string' ? record.name : id,
    clubCount: Array.isArray(record.clubs) ? record.clubs.length : 0,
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
