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

export interface PlatformServices {
  readonly name: 'electron' | 'browser' | 'mobile';
  readonly storage: IStorage;
  readonly achievements: IAchievements;
  readonly cloudSaves: ICloudSaves;
}
