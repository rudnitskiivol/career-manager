/**
 * Выбор реализации платформенных сервисов. Игра обязана запускаться без Steam,
 * без Electron и без localStorage, поэтому у каждого сервиса есть заглушка
 * (см. docs/plan.md, раздел 4, пункт 9).
 */
import type {
  AudioHost,
  IAchievements,
  ICloudSaves,
  IGamepads,
  IPreferences,
  ISounds,
  IStorage,
  PlatformServices,
} from './types.ts';
import type { StorageBridge } from './storage.ts';
import { bridgeStorage, indexedDbStorage, memoryStorage, migratingStorage, webStorage } from './storage.ts';
import type { ILeaguePacks } from './packs.ts';
import { storedPacks } from './packs.ts';
import { navigatorGamepads, noGamepads } from './gamepad.ts';
import { memoryPreferences, webPreferences } from './preferences.ts';
import { noSounds, webAudioSounds } from './audio.ts';

interface PlatformBridge {
  readonly name?: string;
  readonly storage?: StorageBridge;
  readonly leagues?: StorageBridge;
}

function bridge(): PlatformBridge | undefined {
  return (globalThis as { platform?: PlatformBridge }).platform;
}

function localStore(): Storage | undefined {
  try {
    const store = (globalThis as { localStorage?: Storage }).localStorage;
    if (store === undefined) {
      return undefined;
    }
    // В приватном режиме объект есть, но запись бросает исключение.
    const probe = 'career.probe';
    store.setItem(probe, '1');
    store.removeItem(probe);
    return store;
  } catch {
    return undefined;
  }
}

/** Достижения без магазина: помнятся до конца сеанса. */
export function memoryAchievements(): IAchievements {
  const unlocked = new Set<string>();
  return {
    unlock: (id) => {
      unlocked.add(id);
      return Promise.resolve();
    },
    isUnlocked: (id) => Promise.resolve(unlocked.has(id)),
  };
}

/** Облако недоступно: синхронизация ничего не делает. */
export function noCloudSaves(): ICloudSaves {
  return { available: false, sync: () => Promise.resolve() };
}

/**
 * Сейв страны из трёх дивизионов весит больше мегабайта, а квота localStorage —
 * около 5 МБ на всё: сейвы живут в IndexedDB, старые слоты переезжают туда.
 */
function webSaves(store: Storage | undefined): IStorage {
  const factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (factory === undefined) {
    return store === undefined ? memoryStorage() : webStorage(store);
  }
  const saves = indexedDbStorage(factory, 'career-saves');
  return store === undefined ? saves : migratingStorage(store, saves);
}

/** Пакеты лиг весят мегабайты из-за эмблем: в браузере им место в IndexedDB, не в localStorage. */
function webLeagues(): ILeaguePacks {
  const factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  return storedPacks(
    factory === undefined ? memoryStorage() : indexedDbStorage(factory, 'career-leagues'),
  );
}

function gamepads(): IGamepads {
  const host = (globalThis as { navigator?: { getGamepads?: () => (Gamepad | null)[] } }).navigator;
  return host?.getGamepads === undefined ? noGamepads() : navigatorGamepads(host);
}

function preferences(store: Storage | undefined): IPreferences {
  return store === undefined ? memoryPreferences() : webPreferences(store);
}

function sounds(): ISounds {
  const ctor = (globalThis as { AudioContext?: new () => AudioHost }).AudioContext;
  return ctor === undefined ? noSounds() : webAudioSounds(() => new ctor());
}

function detect(): PlatformServices {
  const found = bridge();
  const store = localStore();
  if (found?.storage !== undefined) {
    return {
      name: 'electron',
      storage: bridgeStorage(found.storage),
      leagues:
        found.leagues === undefined ? webLeagues() : storedPacks(bridgeStorage(found.leagues)),
      achievements: memoryAchievements(),
      cloudSaves: noCloudSaves(),
      gamepads: gamepads(),
      preferences: preferences(store),
      sounds: sounds(),
    };
  }
  const storage = webSaves(store);
  return {
    name: 'browser',
    storage,
    leagues: webLeagues(),
    achievements: memoryAchievements(),
    cloudSaves: noCloudSaves(),
    gamepads: gamepads(),
    preferences: preferences(store),
    sounds: sounds(),
  };
}

let current: PlatformServices | undefined;

/** Сервисы текущей платформы; выбор делается один раз за сеанс. */
export function platform(): PlatformServices {
  current ??= detect();
  return current;
}

/** Подмена сервисов в тестах; без аргумента возвращает выбор по умолчанию. */
export function setPlatform(services?: PlatformServices): void {
  current = services;
}

export type {
  AudioHost,
  GamepadSnapshot,
  IAchievements,
  ICloudSaves,
  IGamepads,
  IPreferences,
  ISounds,
  ILeaguePacks,
  IStorage,
  PlatformServices,
  SaveSlotInfo,
  SoundChannel,
  SoundId,
  SoundVolumes,
} from './types.ts';
export type { StorageBridge } from './storage.ts';
export type { RestorableStorage } from './storage.ts';
export { bridgeStorage, indexedDbStorage, memoryStorage, migratingStorage, webStorage } from './storage.ts';
export type { LeaguePackInfo, RawLeaguePack, StoredLeaguePack } from './packs.ts';
export {
  PACK_MAX_FILES,
  PACK_MAX_LOGO_BYTES,
  PACK_MAX_UNPACKED_BYTES,
  PACK_MAX_ZIP_BYTES,
  readLeaguePack,
  storedPacks,
} from './packs.ts';
export { navigatorGamepads, noGamepads } from './gamepad.ts';
export { memoryPreferences, webPreferences } from './preferences.ts';
export type { NoiseStep, SoundRecipe, SoundStep, ToneStep } from './audio.ts';
export { noiseSamples, noSounds, RECIPES, webAudioSounds } from './audio.ts';
