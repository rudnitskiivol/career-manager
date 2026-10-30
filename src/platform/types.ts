/**
 * Контракты платформенных сервисов. Ядро о них не знает;
 * UI работает только через эти интерфейсы, а реализации подставляет оболочка
 * (Electron, Capacitor, браузер). См. docs/plan.md, раздел 4.
 */

export interface SaveSlotInfo {
  id: string;
  updatedAtIso: string;
  sizeBytes: number;
}

export interface IStorage {
  list(): Promise<SaveSlotInfo[]>;
  read(id: string): Promise<string | null>;
  write(id: string, contents: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface IAchievements {
  unlock(id: string): Promise<void>;
  isUnlocked(id: string): Promise<boolean>;
}

export interface ICloudSaves {
  readonly available: boolean;
  sync(): Promise<void>;
}

/** Мгновенное состояние геймпада: нажатия кнопок и положения осей. */
export interface GamepadSnapshot {
  readonly connected: boolean;
  /** Нажатия по индексам стандартной раскладки (A=0, B=1, LB=4, D-pad=12..15). */
  readonly buttons: readonly boolean[];
  readonly axes: readonly number[];
}

export interface IGamepads {
  readonly available: boolean;
  read(): GamepadSnapshot;
}

/** Настройки интерфейса: пара «ключ — строка», доступна сразу, без промисов. */
export interface IPreferences {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** Звуки интерфейса и матча: считаются на месте, файлов в сборке нет. */
export type SoundId =
  | 'click'
  | 'notify'
  | 'whistle'
  | 'kickoff'
  | 'half-time'
  | 'full-time'
  | 'goal'
  | 'goal-against'
  | 'card'
  | 'injury';

/** Канал микшера: у интерфейса и матча своя громкость. */
export type SoundChannel = 'ui' | 'match';

/** Громкость каналов 0..100. */
export type SoundVolumes = Readonly<Record<SoundChannel, number>>;

export interface ISounds {
  readonly available: boolean;
  play(id: SoundId): void;
  setVolumes(volumes: SoundVolumes): void;
  /** Фон трибун 0..100; 0 — фон гаснет и останавливается. */
  ambience(level: number): void;
}

/** Часть AudioContext, которой хватает для тонов, шума и фильтров. */
export interface AudioHost {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNode;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createBiquadFilter(): BiquadFilterNode;
  createBufferSource(): AudioBufferSourceNode;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
  resume?(): Promise<void>;
}

export type { ILeaguePacks } from './packs.ts';
import type { ILeaguePacks } from './packs.ts';

export interface PlatformServices {
  readonly name: 'electron' | 'browser' | 'mobile';
  readonly storage: IStorage;
  /** Загруженные пакеты пользовательских лиг. */
  readonly leagues: ILeaguePacks;
  readonly achievements: IAchievements;
  readonly cloudSaves: ICloudSaves;
  readonly gamepads: IGamepads;
  readonly preferences: IPreferences;
  readonly sounds: ISounds;
}
