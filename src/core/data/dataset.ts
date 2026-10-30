/**
 * Датасет лиги: вымышленные клубы и пулы имён. Ядро файлов не читает —
 * оболочка передаёт сюда уже разобранный JSON, а ядро его проверяет.
 */
import { SQUAD_QUOTAS } from '../model/generate.ts';
import type { Attributes, AttributeKey, Position } from '../model/types.ts';
import { ATTRIBUTE_KEYS, POSITIONS } from '../model/types.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';

/** Размер состава после того, как генератор достроит квоты позиций. */
export function filledSquadSize(players: readonly PlayerSeed[]): number {
  let size = players.length;
  for (const [position, count] of SQUAD_QUOTAS) {
    const seeded = players.filter((player) => player.position === position).length;
    size += Math.max(count - seeded, 0);
  }
  return size;
}

/**
 * Игрок из пользовательского пакета. Обязательны имя и позиция, остальное
 * при отсутствии достраивает генератор от seed.
 */
export interface PlayerSeed {
  readonly name: string;
  readonly position: Position;
  readonly age?: number;
  readonly altPositions?: readonly Position[];
  /** Целевая сила; взаимоисключается с `attributes`. */
  readonly overall?: number;
  readonly attributes?: Attributes;
  readonly potential?: number;
  /** Зарплата в евро в неделю. */
  readonly wage?: number;
  /** Сколько сезонов осталось по контракту, включая текущий. */
  readonly contractSeasons?: number;
}

export interface ClubSeed {
  readonly name: string;
  readonly shortName: string;
  /** Репутация 1..100. */
  readonly reputation: number;
  readonly stadiumCapacity: number;
  /** Заданные пакетом игроки; отсутствует — состав генерируется целиком. */
  readonly players?: readonly PlayerSeed[];
}

export interface LeagueDataset {
  readonly id: string;
  readonly name: string;
  readonly clubs: readonly ClubSeed[];
  readonly firstNames: readonly string[];
  readonly lastNames: readonly string[];
}

function fail(path: string, expectation: string): never {
  throw new Error(`Датасет: поле «${path}» ${expectation}`);
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'должно быть объектом');
  }
  return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(path, 'должно быть непустой строкой');
  }
  return value;
}

function asIntInRange(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(path, `должно быть целым в диапазоне ${min}..${max}`);
  }
  return value;
}

function asStringPool(value: unknown, path: string, minSize: number): string[] {
  if (!Array.isArray(value) || value.length < minSize) {
    fail(path, `должно быть массивом минимум из ${minSize} строк`);
  }
  const pool = value.map((item, index) => asNonEmptyString(item, `${path}[${index}]`));
  if (new Set(pool).size !== pool.length) {
    fail(path, 'не должно содержать повторов');
  }
  return pool;
}

function asPosition(value: unknown, path: string): Position {
  if (!(POSITIONS as readonly unknown[]).includes(value)) {
    fail(path, `должно быть одной из позиций ${POSITIONS.join(', ')}`);
  }
  return value as Position;
}

function asAttributes(value: unknown, path: string): Attributes {
  const record = asRecord(value, path);
  const attributes = {} as Record<AttributeKey, number>;
  for (const key of ATTRIBUTE_KEYS) {
    attributes[key] = asIntInRange(record[key], `${path}.${key}`, 1, 99);
  }
  for (const key of Object.keys(record)) {
    if (!(ATTRIBUTE_KEYS as readonly string[]).includes(key)) {
      fail(`${path}.${key}`, `не является атрибутом; допустимы ${ATTRIBUTE_KEYS.join(', ')}`);
    }
  }
  return attributes;
}

const PLAYER_FIELDS = [
  'name',
  'position',
  'age',
  'altPositions',
  'overall',
  'attributes',
  'potential',
  'wage',
  'contractSeasons',
] as const;

function asPlayerSeed(value: unknown, path: string): PlayerSeed {
  const raw = asRecord(value, path);
  for (const key of Object.keys(raw)) {
    if (!(PLAYER_FIELDS as readonly string[]).includes(key)) {
      fail(`${path}.${key}`, `не поддерживается; допустимы ${PLAYER_FIELDS.join(', ')}`);
    }
  }
  if (raw.overall !== undefined && raw.attributes !== undefined) {
    fail(path, 'должно задавать либо overall, либо attributes, но не оба сразу');
  }

  const position = asPosition(raw.position, `${path}.position`);
  let altPositions: Position[] | undefined;
  if (raw.altPositions !== undefined) {
    if (!Array.isArray(raw.altPositions) || raw.altPositions.length > 3) {
      fail(`${path}.altPositions`, 'должно быть массивом не длиннее 3 позиций');
    }
    altPositions = raw.altPositions.map((item, index) =>
      asPosition(item, `${path}.altPositions[${index}]`),
    );
    if (new Set(altPositions).size !== altPositions.length || altPositions.includes(position)) {
      fail(`${path}.altPositions`, 'не должно повторяться и совпадать с position');
    }
  }

  const overall =
    raw.overall === undefined ? undefined : asIntInRange(raw.overall, `${path}.overall`, 1, 99);
  const potential =
    raw.potential === undefined
      ? undefined
      : asIntInRange(raw.potential, `${path}.potential`, 1, 99);
  if (overall !== undefined && potential !== undefined && potential < overall) {
    fail(`${path}.potential`, 'не должно быть ниже overall');
  }

  // Необязательные поля в объект не попадают вовсе: так сейв остаётся каноничным.
  return {
    name: asNonEmptyString(raw.name, `${path}.name`),
    position,
    ...(raw.age === undefined ? {} : { age: asIntInRange(raw.age, `${path}.age`, 15, 45) }),
    ...(altPositions === undefined ? {} : { altPositions }),
    ...(overall === undefined ? {} : { overall }),
    ...(raw.attributes === undefined
      ? {}
      : { attributes: asAttributes(raw.attributes, `${path}.attributes`) }),
    ...(potential === undefined ? {} : { potential }),
    ...(raw.wage === undefined
      ? {}
      : { wage: asIntInRange(raw.wage, `${path}.wage`, 0, 10_000_000) }),
    ...(raw.contractSeasons === undefined
      ? {}
      : { contractSeasons: asIntInRange(raw.contractSeasons, `${path}.contractSeasons`, 1, 6) }),
  };
}

function asPlayerSeeds(value: unknown, path: string): PlayerSeed[] {
  if (!Array.isArray(value)) {
    fail(path, 'должно быть массивом игроков');
  }
  const players = value.map((item, index) => asPlayerSeed(item, `${path}[${index}]`));
  // Иначе клуб начнёт с составом, в который по трансферным правилам нельзя никого купить.
  const size = filledSquadSize(players);
  if (size > MAX_SQUAD_SIZE) {
    fail(
      path,
      `вместе с достроенными по квотам позициями даёт ${size} игроков, а допустимо не больше ${MAX_SQUAD_SIZE}`,
    );
  }
  return players;
}

/** Проверяет разобранный JSON и возвращает типизированный датасет. */
export function parseLeagueDataset(raw: unknown): LeagueDataset {
  const root = asRecord(raw, 'корень');
  const clubsRaw = root.clubs;
  if (!Array.isArray(clubsRaw) || clubsRaw.length < 2 || clubsRaw.length % 2 !== 0) {
    fail('clubs', 'должно быть массивом с чётным числом клубов (нужно для календаря)');
  }

  const clubs = clubsRaw.map((item, index): ClubSeed => {
    const club = asRecord(item, `clubs[${index}]`);
    return {
      name: asNonEmptyString(club.name, `clubs[${index}].name`),
      shortName: asNonEmptyString(club.shortName, `clubs[${index}].shortName`),
      reputation: asIntInRange(club.reputation, `clubs[${index}].reputation`, 1, 100),
      stadiumCapacity: asIntInRange(
        club.stadiumCapacity,
        `clubs[${index}].stadiumCapacity`,
        1000,
        120_000,
      ),
      ...(club.players === undefined
        ? {}
        : { players: asPlayerSeeds(club.players, `clubs[${index}].players`) }),
    };
  });

  // Имена игроков уникальны в пределах лиги: по ним генератор отсекает повторы.
  const playerNames = new Set<string>();
  clubs.forEach((club, clubIndex) => {
    club.players?.forEach((player, playerIndex) => {
      if (playerNames.has(player.name)) {
        fail(
          `clubs[${clubIndex}].players[${playerIndex}].name`,
          `не должно повторять имя другого игрока лиги («${player.name}»)`,
        );
      }
      playerNames.add(player.name);
    });
  });

  const names = clubs.map((club) => club.name);
  if (new Set(names).size !== names.length) {
    fail('clubs', 'не должно содержать клубов с одинаковыми названиями');
  }

  // shortName служит идентификатором клуба, поэтому обязан быть уникальным.
  const shortNames = clubs.map((club) => club.shortName.toLowerCase());
  if (new Set(shortNames).size !== shortNames.length) {
    fail('clubs', 'не должно содержать клубов с одинаковыми shortName');
  }

  return {
    id: asNonEmptyString(root.id, 'id'),
    name: asNonEmptyString(root.name, 'name'),
    clubs,
    firstNames: asStringPool(root.firstNames, 'firstNames', 20),
    lastNames: asStringPool(root.lastNames, 'lastNames', 20),
  };
}
