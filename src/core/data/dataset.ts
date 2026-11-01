/**
 * Датасет лиги: вымышленные клубы и пулы имён. Ядро файлов не читает —
 * оболочка передаёт сюда уже разобранный JSON, а ядро его проверяет.
 */
import { SQUAD_QUOTAS } from '../model/generate.ts';
import type { Attributes, AttributeKey, Club, League, Position, World } from '../model/types.ts';
import { checkWorld, worldOfLeague } from '../world/world.ts';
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

/** Дивизион формата v2: правила и клубы по shortName, по порядку пирамиды. */
export interface DivisionSeed {
  readonly id: string;
  readonly name: string;
  readonly promote: number;
  readonly relegate: number;
  readonly playoff: boolean;
  readonly clubShortNames: readonly string[];
}

export interface LeagueDataset {
  readonly id: string;
  readonly name: string;
  /** Все клубы; у формата v2 — подряд по дивизионам. */
  readonly clubs: readonly ClubSeed[];
  /** Пирамида формата v2; отсутствует — один дивизион из всех клубов. */
  readonly divisions?: readonly DivisionSeed[];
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

function asClubs(value: unknown, path: string, minSize: number): ClubSeed[] {
  if (!Array.isArray(value) || value.length < minSize || value.length % 2 !== 0) {
    fail(path, 'должно быть массивом с чётным числом клубов (нужно для календаря)');
  }
  return value.map((item, index): ClubSeed => {
    const at = `${path}[${index}]`;
    const club = asRecord(item, at);
    return {
      name: asNonEmptyString(club.name, `${at}.name`),
      shortName: asNonEmptyString(club.shortName, `${at}.shortName`),
      reputation: asIntInRange(club.reputation, `${at}.reputation`, 1, 100),
      stadiumCapacity: asIntInRange(club.stadiumCapacity, `${at}.stadiumCapacity`, 1000, 120_000),
      ...(club.players === undefined ? {} : { players: asPlayerSeeds(club.players, `${at}.players`) }),
    };
  });
}

function asBool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    fail(path, 'должно быть true или false');
  }
  return value;
}

/** Дивизионы формата v2 и их клубы по порядку пирамиды. */
function asDivisions(value: unknown): { divisions: DivisionSeed[]; clubs: ClubSeed[]; paths: string[] } {
  if (!Array.isArray(value) || value.length === 0) {
    fail('divisions', 'должно быть непустым массивом дивизионов');
  }
  const divisions: DivisionSeed[] = [];
  const clubs: ClubSeed[] = [];
  const paths: string[] = [];
  value.forEach((item, index) => {
    const at = `divisions[${index}]`;
    const raw = asRecord(item, at);
    const own = asClubs(raw.clubs, `${at}.clubs`, 2);
    divisions.push({
      id: asNonEmptyString(raw.id, `${at}.id`),
      name: asNonEmptyString(raw.name, `${at}.name`),
      promote: asIntInRange(raw.promote ?? 0, `${at}.promote`, 0, own.length),
      relegate: asIntInRange(raw.relegate ?? 0, `${at}.relegate`, 0, own.length),
      playoff: asBool(raw.playoff ?? false, `${at}.playoff`),
      clubShortNames: own.map((club) => club.shortName),
    });
    own.forEach((club, clubIndex) => {
      clubs.push(club);
      paths.push(`${at}.clubs[${clubIndex}]`);
    });
  });
  const ids = divisions.map((division) => division.id);
  if (new Set(ids).size !== ids.length) {
    fail('divisions', 'не должно содержать дивизионов с одинаковыми id');
  }
  return { divisions, clubs, paths };
}

/** Дивизионы разобранной формы: клубы по shortName из общего списка. */
function asLinkedDivisions(value: unknown, clubs: readonly ClubSeed[]): DivisionSeed[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail('divisions', 'должно быть непустым массивом дивизионов');
  }
  const known = new Set(clubs.map((club) => club.shortName));
  const divisions = value.map((item, index): DivisionSeed => {
    const at = `divisions[${index}]`;
    const raw = asRecord(item, at);
    if (raw.clubs !== undefined) {
      fail('корень', 'должно задавать либо clubs, либо divisions с клубами, но не оба сразу');
    }
    if (!Array.isArray(raw.clubShortNames)) {
      fail(`${at}.clubShortNames`, 'должно быть массивом shortName клубов');
    }
    const shortNames = raw.clubShortNames.map((name, nameIndex) => {
      const shortName = asNonEmptyString(name, `${at}.clubShortNames[${nameIndex}]`);
      if (!known.has(shortName)) {
        fail(`${at}.clubShortNames[${nameIndex}]`, `ссылается на неизвестный клуб «${shortName}»`);
      }
      return shortName;
    });
    return {
      id: asNonEmptyString(raw.id, `${at}.id`),
      name: asNonEmptyString(raw.name, `${at}.name`),
      promote: asIntInRange(raw.promote, `${at}.promote`, 0, shortNames.length),
      relegate: asIntInRange(raw.relegate, `${at}.relegate`, 0, shortNames.length),
      playoff: asBool(raw.playoff, `${at}.playoff`),
      clubShortNames: shortNames,
    };
  });
  const ids = divisions.map((division) => division.id);
  if (new Set(ids).size !== ids.length) {
    fail('divisions', 'не должно содержать дивизионов с одинаковыми id');
  }
  return divisions;
}

/**
 * Проверяет разобранный JSON и возвращает типизированный датасет. Формат v1 —
 * плоский список `clubs`, v2 — `divisions` с правилами повышения и вылета.
 */
export function parseLeagueDataset(raw: unknown): LeagueDataset {
  const root = asRecord(raw, 'корень');
  const normalized = root.clubs !== undefined && root.divisions !== undefined;
  const v2 = root.divisions === undefined || normalized ? undefined : asDivisions(root.divisions);
  const clubs = v2 === undefined ? asClubs(root.clubs, 'clubs', 2) : v2.clubs;
  // Разобранный датасет хранит клубы списком, а дивизионы — по shortName: так он
  // лежит в сейве и должен читаться обратно тем же разбором.
  const linked = normalized ? asLinkedDivisions(root.divisions, clubs) : undefined;
  const pathOf = (index: number) => v2?.paths[index] ?? `clubs[${index}]`;
  const listPath = v2 === undefined ? 'clubs' : 'divisions';

  // Имена игроков уникальны в пределах лиги: по ним генератор отсекает повторы.
  const playerNames = new Set<string>();
  clubs.forEach((club, clubIndex) => {
    club.players?.forEach((player, playerIndex) => {
      if (playerNames.has(player.name)) {
        fail(
          `${pathOf(clubIndex)}.players[${playerIndex}].name`,
          `не должно повторять имя другого игрока лиги («${player.name}»)`,
        );
      }
      playerNames.add(player.name);
    });
  });

  const names = clubs.map((club) => club.name);
  if (new Set(names).size !== names.length) {
    fail(listPath, 'не должно содержать клубов с одинаковыми названиями');
  }

  // shortName служит идентификатором клуба, поэтому обязан быть уникальным.
  const shortNames = clubs.map((club) => club.shortName.toLowerCase());
  if (new Set(shortNames).size !== shortNames.length) {
    fail(listPath, 'не должно содержать клубов с одинаковыми shortName');
  }

  const dataset: LeagueDataset = {
    id: asNonEmptyString(root.id, 'id'),
    name: asNonEmptyString(root.name, 'name'),
    clubs,
    firstNames: asStringPool(root.firstNames, 'firstNames', 20),
    lastNames: asStringPool(root.lastNames, 'lastNames', 20),
    ...(v2 === undefined ? {} : { divisions: v2.divisions }),
    ...(linked === undefined ? {} : { divisions: linked }),
  };
  if (dataset.divisions !== undefined) {
    // Баланс пирамиды проверяет та же функция, что и мир сезона: правила одни.
    try {
      checkWorld(worldShapeOf(dataset));
    } catch (error) {
      fail('divisions', `нарушают пирамиду: ${(error as Error).message.replace(/^Мир: /, '')}`);
    }
  }
  return dataset;
}

/**
 * Мир по датасету: страна с дивизионами формата v2 или, у формата v1, один
 * дивизион из всех клубов. Клубы берутся из сгенерированной лиги: id клуба —
 * shortName в нижнем регистре.
 */
export function worldOfDataset(dataset: LeagueDataset, league: League): World {
  const divisions = dataset.divisions;
  if (divisions === undefined) {
    return worldOfLeague(league);
  }
  return {
    ...league,
    countries: [
      {
        id: dataset.id,
        name: dataset.name,
        divisions: divisions.map((division, index) => ({
          id: division.id,
          name: division.name,
          tier: index + 1,
          clubIds: division.clubShortNames.map((shortName) => shortName.toLowerCase()),
          promote: division.promote,
          relegate: division.relegate,
          playoff: division.playoff,
        })),
      },
    ],
  };
}

/** Каркас мира без составов: проверке пирамиды нужны только id клубов. */
function worldShapeOf(dataset: LeagueDataset): World {
  const clubs = dataset.clubs.map((club) => ({ id: club.shortName.toLowerCase() }) as Club);
  return worldOfDataset(dataset, { id: dataset.id, name: dataset.name, clubs });
}
