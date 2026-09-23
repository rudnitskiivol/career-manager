/**
 * Тренер: кем играет игрок. Национальность и аватар — только коды, подписи
 * собирает интерфейс. Стиль задаёт стартовую формацию и акцент тренировок и
 * меняется по ходу карьеры, поэтому живёт в состоянии, а не в настройках.
 */
import type { Club, FormationId, TrainingFocusId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { autoTactics } from '../tactics/lineup.ts';

export const MANAGER_STYLES = ['defensive', 'balanced', 'attacking'] as const;

export type ManagerStyle = (typeof MANAGER_STYLES)[number];

/** Национальности тренера кодами: подписи — в интерфейсе. */
export const MANAGER_NATIONALITIES = [
  'ru',
  'by',
  'ua',
  'kz',
  'en',
  'de',
  'es',
  'it',
  'fr',
  'pt',
  'nl',
  'br',
  'ar',
] as const;

export type ManagerNationality = (typeof MANAGER_NATIONALITIES)[number];

/** Заготовки аватаров: интерфейс рисует по коду, ядру важна только его валидность. */
export const MANAGER_AVATARS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'] as const;

export type ManagerAvatar = (typeof MANAGER_AVATARS)[number];

export const MANAGER_AGE_MIN = 25;
export const MANAGER_AGE_MAX = 75;
export const MANAGER_AGE_DEFAULT = 40;

/** Длина имени ограничена: строка попадает в сейв и в заголовки экранов. */
export const MANAGER_NAME_MAX = 40;
export const MANAGER_NAME_DEFAULT = 'Новый тренер';

export interface Manager {
  readonly name: string;
  readonly nationality: ManagerNationality;
  readonly avatar: ManagerAvatar;
  readonly age: number;
  readonly style: ManagerStyle;
}

export const DEFAULT_MANAGER: Manager = {
  name: MANAGER_NAME_DEFAULT,
  nationality: 'ru',
  avatar: 'a1',
  age: MANAGER_AGE_DEFAULT,
  style: 'balanced',
};

/** Формация под стиль: с неё начинается работа в клубе. */
export const STYLE_FORMATION: Readonly<Record<ManagerStyle, FormationId>> = {
  defensive: '5-3-2',
  balanced: '4-4-2',
  attacking: '4-3-3',
};

/** Акцент тренировок под стиль. */
export const STYLE_TRAINING_FOCUS: Readonly<Record<ManagerStyle, TrainingFocusId>> = {
  defensive: 'defending',
  balanced: 'balanced',
  attacking: 'attacking',
};

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.includes(value as T);
}

/** Имя без краевых пробелов и длиннее предела; пустое заменяется подписью по умолчанию. */
export function managerName(value: unknown): string {
  if (typeof value !== 'string') {
    return MANAGER_NAME_DEFAULT;
  }
  const trimmed = value.trim().slice(0, MANAGER_NAME_MAX);
  return trimmed === '' ? MANAGER_NAME_DEFAULT : trimmed;
}

/**
 * Тренер из частичных данных: форма создания карьеры и старый сейв заполняют
 * не все поля, а ядро обязано получить корректное значение.
 */
export function normalizeManager(input: Partial<Manager> | undefined): Manager {
  const source = input ?? {};
  return {
    name: managerName(source.name),
    nationality: isOneOf(source.nationality, MANAGER_NATIONALITIES)
      ? source.nationality
      : DEFAULT_MANAGER.nationality,
    avatar: isOneOf(source.avatar, MANAGER_AVATARS) ? source.avatar : DEFAULT_MANAGER.avatar,
    age:
      typeof source.age === 'number' && Number.isInteger(source.age)
        ? clampInt(source.age, MANAGER_AGE_MIN, MANAGER_AGE_MAX)
        : MANAGER_AGE_DEFAULT,
    style: isOneOf(source.style, MANAGER_STYLES) ? source.style : DEFAULT_MANAGER.style,
  };
}

/** Клуб под стиль тренера: формация и акцент тренировок, состав пересобран. */
export function applyStyleToClub(club: Club, style: ManagerStyle): Club {
  const formation = STYLE_FORMATION[style];
  return {
    ...club,
    tactics: autoTactics(club.squad, formation),
    trainingFocus: STYLE_TRAINING_FOCUS[style],
  };
}
