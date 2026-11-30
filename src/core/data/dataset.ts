/**
 * Датасет лиги: вымышленные клубы и пулы имён. Ядро файлов не читает —
 * оболочка передаёт сюда уже разобранный JSON, а ядро его проверяет.
 */
import { SQUAD_QUOTAS } from '../model/generate.ts';
import type { Attributes, AttributeKey, Club, League, Position, World } from '../model/types.ts';
import { checkWorld, worldOfLeague } from '../world/world.ts';
import { ATTRIBUTE_KEYS, POSITIONS } from '../model/types.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';
import type { CountryCoefficient } from '../europe/places.ts';
import { COEFFICIENT_SEASONS } from '../europe/places.ts';
import type { Trait } from '../model/traits.ts';
import { MAX_TRAITS, TRAITS, traitsConflict } from '../model/traits.ts';
import { isValidNumber, NUMBER_MAX, NUMBER_MIN } from '../model/numbers.ts';
import { nationIds } from '../model/nations.ts';
import type { DatasetErrorCode, ErrorParams } from '../errors.ts';
import { CodedError } from '../errors.ts';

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
  /** id нации из `nations`; без списка наций — id страны. */
  readonly nationality?: string;
  readonly traits?: readonly Trait[];
  /** Номер в клубе 1–99, без повторов внутри клуба. */
  readonly number?: number;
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

/** Узоры процедурного флага: полосы, скандинавский крест, диагональ. */
export const FLAG_PATTERNS = ['horizontal', 'vertical', 'nordic', 'diagonal', 'cross', 'disc'] as const;

export type FlagPattern = (typeof FLAG_PATTERNS)[number];

/**
 * Нация: код, название, флаг и пулы имён её игроков. Цвета флага ядро не
 * читает — они лежат в данных, чтобы интерфейс нарисовал флаг.
 */
export interface NationSeed {
  readonly id: string;
  readonly name: string;
  /** Два-три цвета `#rrggbb` по порядку узора. */
  readonly colors: readonly string[];
  readonly pattern: FlagPattern;
  /** Пулы имён нации; отсутствуют — берутся общие пулы датасета. */
  readonly firstNames?: readonly string[];
  readonly lastNames?: readonly string[];
  /** Язык нации; отсутствует — у нации свой язык. */
  readonly language?: string;
  /** Семья языков: родственный язык ускоряет вживание. */
  readonly languageFamily?: string;
}

/** Страна формата v3: пирамида и стартовый коэффициент. */
export interface CountrySeed {
  readonly id: string;
  readonly name: string;
  readonly divisions: readonly DivisionSeed[];
  /** Нация по умолчанию для игроков клубов страны; отсутствует — нация с id страны. */
  readonly nation?: string;
  /** Очки страны за прошлые сезоны в тысячных, старые первыми, не больше пяти. */
  readonly coefficientMilli?: readonly number[];
}

/** Названия еврокубков мира. */
export interface EuropeNames {
  readonly main: string;
  readonly second: string;
}

export interface LeagueDataset {
  readonly id: string;
  readonly name: string;
  /** Все клубы; у форматов v2 и v3 — подряд по дивизионам (и странам). */
  readonly clubs: readonly ClubSeed[];
  /** Пирамида формата v2; отсутствует — один дивизион из всех клубов. */
  readonly divisions?: readonly DivisionSeed[];
  /** Страны формата v3 — вместо `divisions`. */
  readonly countries?: readonly CountrySeed[];
  readonly europe?: EuropeNames;
  /** Нации игроков; отсутствуют — нация игрока совпадает со страной. */
  readonly nations?: readonly NationSeed[];
  readonly firstNames: readonly string[];
  readonly lastNames: readonly string[];
}

function fail(path: string, code: DatasetErrorCode, expectation: string, params: ErrorParams = {}): never {
  throw new CodedError(code, { path, ...params }, `Датасет: поле «${path}» ${expectation}`);
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'dataset.object', 'должно быть объектом');
  }
  return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(path, 'dataset.string', 'должно быть непустой строкой');
  }
  return value;
}

function asIntInRange(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(path, 'dataset.int-range', `должно быть целым в диапазоне ${min}..${max}`, { min, max });
  }
  return value;
}

function asStringPool(value: unknown, path: string, minSize: number): string[] {
  if (!Array.isArray(value) || value.length < minSize) {
    fail(path, 'dataset.strings', `должно быть массивом минимум из ${minSize} строк`, { min: minSize });
  }
  const pool = value.map((item, index) => asNonEmptyString(item, `${path}[${index}]`));
  if (new Set(pool).size !== pool.length) {
    fail(path, 'dataset.unique', 'не должно содержать повторов');
  }
  return pool;
}

function asPosition(value: unknown, path: string): Position {
  if (!(POSITIONS as readonly unknown[]).includes(value)) {
    fail(path, 'dataset.position', `должно быть одной из позиций ${POSITIONS.join(', ')}`, { allowed: POSITIONS.join(', ') });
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
      fail(`${path}.${key}`, 'dataset.attribute', `не является атрибутом; допустимы ${ATTRIBUTE_KEYS.join(', ')}`, { allowed: ATTRIBUTE_KEYS.join(', ') });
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
  'nationality',
  'traits',
  'number',
] as const;

function asPlayerSeed(value: unknown, path: string): PlayerSeed {
  const raw = asRecord(value, path);
  for (const key of Object.keys(raw)) {
    if (!(PLAYER_FIELDS as readonly string[]).includes(key)) {
      fail(`${path}.${key}`, 'dataset.player-field', `не поддерживается; допустимы ${PLAYER_FIELDS.join(', ')}`, { allowed: PLAYER_FIELDS.join(', ') });
    }
  }
  if (raw.overall !== undefined && raw.attributes !== undefined) {
    fail(path, 'dataset.overall-or-attributes', 'должно задавать либо overall, либо attributes, но не оба сразу');
  }

  const position = asPosition(raw.position, `${path}.position`);
  let altPositions: Position[] | undefined;
  if (raw.altPositions !== undefined) {
    if (!Array.isArray(raw.altPositions) || raw.altPositions.length > 3) {
      fail(`${path}.altPositions`, 'dataset.alt-positions-size', 'должно быть массивом не длиннее 3 позиций', { max: 3 });
    }
    altPositions = raw.altPositions.map((item, index) =>
      asPosition(item, `${path}.altPositions[${index}]`),
    );
    if (new Set(altPositions).size !== altPositions.length || altPositions.includes(position)) {
      fail(`${path}.altPositions`, 'dataset.alt-positions-unique', 'не должно повторяться и совпадать с position');
    }
  }

  const overall =
    raw.overall === undefined ? undefined : asIntInRange(raw.overall, `${path}.overall`, 1, 99);
  const potential =
    raw.potential === undefined
      ? undefined
      : asIntInRange(raw.potential, `${path}.potential`, 1, 99);
  if (overall !== undefined && potential !== undefined && potential < overall) {
    fail(`${path}.potential`, 'dataset.potential', 'не должно быть ниже overall');
  }

  let traits: Trait[] | undefined;
  if (raw.traits !== undefined) {
    if (!Array.isArray(raw.traits) || raw.traits.length > MAX_TRAITS) {
      fail(`${path}.traits`, 'dataset.traits-size', `должно быть массивом не длиннее ${MAX_TRAITS} черт`, { max: MAX_TRAITS });
    }
    raw.traits.forEach((trait, index) => {
      if (!(TRAITS as readonly unknown[]).includes(trait)) {
        fail(`${path}.traits[${index}]`, 'dataset.trait', `должно быть одной из черт ${TRAITS.join(', ')}`, { allowed: TRAITS.join(', ') });
      }
    });
    const given = raw.traits as Trait[];
    if (new Set(given).size !== given.length) {
      fail(`${path}.traits`, 'dataset.traits-unique', 'не должно повторяться');
    }
    const conflict = traitsConflict(given);
    if (conflict !== undefined) {
      fail(`${path}.traits`, 'dataset.traits-conflict', `не может сочетать ${conflict[0]} и ${conflict[1]}`, { a: conflict[0], b: conflict[1] });
    }
    // Порядок — как в списке черт, как у сгенерированных игроков.
    traits = TRAITS.filter((trait) => given.includes(trait));
  }
  if (raw.number !== undefined && !isValidNumber(raw.number as number)) {
    fail(`${path}.number`, 'dataset.number', `должно быть целым числом от ${NUMBER_MIN} до ${NUMBER_MAX}`, { min: NUMBER_MIN, max: NUMBER_MAX });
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
    ...(raw.nationality === undefined
      ? {}
      : { nationality: asNonEmptyString(raw.nationality, `${path}.nationality`) }),
    ...(traits === undefined ? {} : { traits }),
    ...(raw.number === undefined ? {} : { number: raw.number as number }),
  };
}

function asPlayerSeeds(value: unknown, path: string): PlayerSeed[] {
  if (!Array.isArray(value)) {
    fail(path, 'dataset.players', 'должно быть массивом игроков');
  }
  const players = value.map((item, index) => asPlayerSeed(item, `${path}[${index}]`));
  const numbers = players.flatMap((player) => (player.number === undefined ? [] : [player.number]));
  if (new Set(numbers).size !== numbers.length) {
    fail(path, 'dataset.numbers-unique', 'не должно содержать игроков с одинаковыми number');
  }
  // Иначе клуб начнёт с составом, в который по трансферным правилам нельзя никого купить.
  const size = filledSquadSize(players);
  if (size > MAX_SQUAD_SIZE) {
    fail(
      path,
      'dataset.squad-size',
      `вместе с достроенными по квотам позициями даёт ${size} игроков, а допустимо не больше ${MAX_SQUAD_SIZE}`,
      { size, max: MAX_SQUAD_SIZE },
    );
  }
  return players;
}

function asClubs(value: unknown, path: string, minSize: number): ClubSeed[] {
  if (!Array.isArray(value) || value.length < minSize || value.length % 2 !== 0) {
    fail(path, 'dataset.clubs-even', 'должно быть массивом с чётным числом клубов (нужно для календаря)');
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
    fail(path, 'dataset.bool', 'должно быть true или false');
  }
  return value;
}

/** Дивизионы формата v2 и их клубы по порядку пирамиды. */
function asDivisions(
  value: unknown,
  base = 'divisions',
): { divisions: DivisionSeed[]; clubs: ClubSeed[]; paths: string[] } {
  if (!Array.isArray(value) || value.length === 0) {
    fail(base, 'dataset.divisions', 'должно быть непустым массивом дивизионов');
  }
  const divisions: DivisionSeed[] = [];
  const clubs: ClubSeed[] = [];
  const paths: string[] = [];
  value.forEach((item, index) => {
    const at = `${base}[${index}]`;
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
    fail(base, 'dataset.division-ids', 'не должно содержать дивизионов с одинаковыми id');
  }
  return { divisions, clubs, paths };
}

/** Очки стартового коэффициента: в пакете — с дробью, в датасете — в тысячных. */
function asCoefficients(value: unknown, path: string, milli: boolean): number[] {
  if (!Array.isArray(value) || value.length > COEFFICIENT_SEASONS) {
    fail(path, 'dataset.coefficients', `должно быть массивом не длиннее ${COEFFICIENT_SEASONS} чисел`, { max: COEFFICIENT_SEASONS });
  }
  return value.map((item, index) => {
    if (milli) {
      return asIntInRange(item, `${path}[${index}]`, 0, 100_000);
    }
    if (typeof item !== 'number' || !Number.isFinite(item) || item < 0 || item > 100) {
      fail(`${path}[${index}]`, 'dataset.coefficient', 'должно быть числом очков 0..100');
    }
    return Math.round(item * 1000);
  });
}

function uniqueCountries(countries: CountrySeed[]): CountrySeed[] {
  const ids = countries.map((country) => country.id);
  if (new Set(ids).size !== ids.length) {
    fail('countries', 'dataset.country-ids', 'не должно содержать стран с одинаковыми id');
  }
  const divisions = countries.flatMap((country) => country.divisions.map((division) => division.id));
  if (new Set(divisions).size !== divisions.length) {
    fail('countries', 'dataset.division-ids-world', 'не должно содержать дивизионов с одинаковыми id даже в разных странах');
  }
  return countries;
}

/** Страны формата v3: их пирамиды и клубы подряд по странам. */
function asCountries(value: unknown): { countries: CountrySeed[]; clubs: ClubSeed[]; paths: string[] } {
  if (!Array.isArray(value) || value.length === 0) {
    fail('countries', 'dataset.countries', 'должно быть непустым массивом стран');
  }
  const countries: CountrySeed[] = [];
  const clubs: ClubSeed[] = [];
  const paths: string[] = [];
  value.forEach((item, index) => {
    const at = `countries[${index}]`;
    const raw = asRecord(item, at);
    const own = asDivisions(raw.divisions, `${at}.divisions`);
    countries.push({
      id: asNonEmptyString(raw.id, `${at}.id`),
      name: asNonEmptyString(raw.name, `${at}.name`),
      divisions: own.divisions,
      ...(raw.nation === undefined ? {} : { nation: asNonEmptyString(raw.nation, `${at}.nation`) }),
      ...(raw.coefficients === undefined
        ? {}
        : { coefficientMilli: asCoefficients(raw.coefficients, `${at}.coefficients`, false) }),
    });
    clubs.push(...own.clubs);
    paths.push(...own.paths);
  });
  return { countries: uniqueCountries(countries), clubs, paths };
}

/** Страны разобранной формы: дивизионы по shortName, коэффициенты в тысячных. */
function asLinkedCountries(value: unknown, clubs: readonly ClubSeed[]): CountrySeed[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail('countries', 'dataset.countries', 'должно быть непустым массивом стран');
  }
  return uniqueCountries(
    value.map((item, index): CountrySeed => {
      const at = `countries[${index}]`;
      const raw = asRecord(item, at);
      return {
        id: asNonEmptyString(raw.id, `${at}.id`),
        name: asNonEmptyString(raw.name, `${at}.name`),
        divisions: asLinkedDivisions(raw.divisions, clubs, `${at}.divisions`),
        ...(raw.nation === undefined ? {} : { nation: asNonEmptyString(raw.nation, `${at}.nation`) }),
        ...(raw.coefficientMilli === undefined
          ? {}
          : { coefficientMilli: asCoefficients(raw.coefficientMilli, `${at}.coefficientMilli`, true) }),
      };
    }),
  );
}

const NATION_POOL_MIN = 10;

function asNations(value: unknown): NationSeed[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail('nations', 'dataset.nations', 'должно быть непустым массивом наций');
  }
  const nations = value.map((item, index): NationSeed => {
    const at = `nations[${index}]`;
    const raw = asRecord(item, at);
    if (!Array.isArray(raw.colors) || raw.colors.length < 2 || raw.colors.length > 3) {
      fail(`${at}.colors`, 'dataset.colors', 'должно быть массивом из 2–3 цветов');
    }
    const colors = raw.colors.map((color, colorIndex) => {
      if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) {
        fail(`${at}.colors[${colorIndex}]`, 'dataset.color', 'должно быть цветом вида #rrggbb');
      }
      return color.toLowerCase();
    });
    if (!(FLAG_PATTERNS as readonly unknown[]).includes(raw.pattern)) {
      fail(`${at}.pattern`, 'dataset.pattern', `должно быть одним из узоров ${FLAG_PATTERNS.join(', ')}`, { allowed: FLAG_PATTERNS.join(', ') });
    }
    if ((raw.firstNames === undefined) !== (raw.lastNames === undefined)) {
      fail(at, 'dataset.name-pools', 'должно задавать firstNames и lastNames вместе или не задавать их');
    }
    return {
      id: asNonEmptyString(raw.id, `${at}.id`),
      name: asNonEmptyString(raw.name, `${at}.name`),
      colors,
      pattern: raw.pattern as FlagPattern,
      ...(raw.language === undefined ? {} : { language: asNonEmptyString(raw.language, `${at}.language`) }),
      ...(raw.languageFamily === undefined
        ? {}
        : { languageFamily: asNonEmptyString(raw.languageFamily, `${at}.languageFamily`) }),
      ...(raw.firstNames === undefined
        ? {}
        : {
            firstNames: asStringPool(raw.firstNames, `${at}.firstNames`, NATION_POOL_MIN),
            lastNames: asStringPool(raw.lastNames, `${at}.lastNames`, NATION_POOL_MIN),
          }),
    };
  });
  const ids = nations.map((nation) => nation.id);
  if (new Set(ids).size !== ids.length) {
    fail('nations', 'dataset.nation-ids', 'не должно содержать наций с одинаковыми id');
  }
  return nations;
}

function asEuropeNames(value: unknown): EuropeNames {
  const raw = asRecord(value, 'europe');
  return { main: asNonEmptyString(raw.main, 'europe.main'), second: asNonEmptyString(raw.second, 'europe.second') };
}

/** Дивизионы разобранной формы: клубы по shortName из общего списка. */
function asLinkedDivisions(value: unknown, clubs: readonly ClubSeed[], base = 'divisions'): DivisionSeed[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail(base, 'dataset.divisions', 'должно быть непустым массивом дивизионов');
  }
  const known = new Set(clubs.map((club) => club.shortName));
  const divisions = value.map((item, index): DivisionSeed => {
    const at = `${base}[${index}]`;
    const raw = asRecord(item, at);
    if (raw.clubs !== undefined) {
      fail('root', 'dataset.clubs-or-divisions', 'должно задавать либо clubs, либо divisions с клубами, но не оба сразу');
    }
    if (!Array.isArray(raw.clubShortNames)) {
      fail(`${at}.clubShortNames`, 'dataset.club-short-names', 'должно быть массивом shortName клубов');
    }
    const shortNames = raw.clubShortNames.map((name, nameIndex) => {
      const shortName = asNonEmptyString(name, `${at}.clubShortNames[${nameIndex}]`);
      if (!known.has(shortName)) {
        fail(`${at}.clubShortNames[${nameIndex}]`, 'dataset.unknown-club', `ссылается на неизвестный клуб «${shortName}»`, { club: shortName });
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
    fail(base, 'dataset.division-ids', 'не должно содержать дивизионов с одинаковыми id');
  }
  return divisions;
}

/**
 * Проверяет разобранный JSON и возвращает типизированный датасет. Формат v1 —
 * плоский список `clubs`, v2 — `divisions` с правилами повышения и вылета,
 * v3 — `countries`, у каждой свои дивизионы и стартовый коэффициент.
 */
export function parseLeagueDataset(raw: unknown): LeagueDataset {
  const root = asRecord(raw, 'root');
  if (root.divisions !== undefined && root.countries !== undefined) {
    fail('root', 'dataset.divisions-or-countries', 'должно задавать либо divisions, либо countries, но не оба сразу');
  }
  const normalized = root.clubs !== undefined && (root.divisions !== undefined || root.countries !== undefined);
  const v3 = root.countries === undefined || normalized ? undefined : asCountries(root.countries);
  const v2 = root.divisions === undefined || normalized ? undefined : asDivisions(root.divisions);
  const nested = v3 ?? v2;
  const clubs = nested === undefined ? asClubs(root.clubs, 'clubs', 2) : nested.clubs;
  // Разобранный датасет хранит клубы списком, а дивизионы — по shortName: так он
  // лежит в сейве и должен читаться обратно тем же разбором.
  const linked = normalized && root.divisions !== undefined ? asLinkedDivisions(root.divisions, clubs) : undefined;
  const linkedCountries =
    normalized && root.countries !== undefined ? asLinkedCountries(root.countries, clubs) : undefined;
  const pathOf = (index: number) => nested?.paths[index] ?? `clubs[${index}]`;
  const listPath = v3 !== undefined ? 'countries' : v2 !== undefined ? 'divisions' : 'clubs';

  // Имена игроков уникальны в пределах лиги: по ним генератор отсекает повторы.
  const playerNames = new Set<string>();
  clubs.forEach((club, clubIndex) => {
    club.players?.forEach((player, playerIndex) => {
      if (playerNames.has(player.name)) {
        fail(
          `${pathOf(clubIndex)}.players[${playerIndex}].name`,
          'dataset.player-name',
          `не должно повторять имя другого игрока лиги («${player.name}»)`,
          { name: player.name },
        );
      }
      playerNames.add(player.name);
    });
  });

  const names = clubs.map((club) => club.name);
  if (new Set(names).size !== names.length) {
    fail(listPath, 'dataset.club-names', 'не должно содержать клубов с одинаковыми названиями');
  }

  // shortName служит идентификатором клуба, поэтому обязан быть уникальным.
  const shortNames = clubs.map((club) => club.shortName.toLowerCase());
  if (new Set(shortNames).size !== shortNames.length) {
    fail(listPath, 'dataset.club-short-unique', 'не должно содержать клубов с одинаковыми shortName');
  }

  const dataset: LeagueDataset = {
    id: asNonEmptyString(root.id, 'id'),
    name: asNonEmptyString(root.name, 'name'),
    clubs,
    firstNames: asStringPool(root.firstNames, 'firstNames', 20),
    lastNames: asStringPool(root.lastNames, 'lastNames', 20),
    ...(v2 === undefined ? {} : { divisions: v2.divisions }),
    ...(linked === undefined ? {} : { divisions: linked }),
    ...(v3 === undefined ? {} : { countries: v3.countries }),
    ...(linkedCountries === undefined ? {} : { countries: linkedCountries }),
    ...(root.europe === undefined ? {} : { europe: asEuropeNames(root.europe) }),
    ...(root.nations === undefined ? {} : { nations: asNations(root.nations) }),
  };
  if (dataset.nations !== undefined) {
    const known = new Set(dataset.nations.map((nation) => nation.id));
    (dataset.countries ?? []).forEach((country, index) => {
      const nation = country.nation ?? country.id;
      if (!known.has(nation)) {
        fail(`countries[${index}].nation`, 'dataset.nation', `должно ссылаться на нацию из nations, а «${nation}» там нет`, { nation });
      }
    });
  } else if (dataset.countries?.some((country) => country.nation !== undefined) === true) {
    fail('countries', 'dataset.no-nations', 'задают nation, но списка nations нет');
  }
  checkPlayerNations(dataset);
  if (dataset.divisions !== undefined || dataset.countries !== undefined) {
    // Баланс пирамиды проверяет та же функция, что и мир сезона: правила одни.
    try {
      checkWorld(worldShapeOf(dataset));
    } catch (error) {
      // Код ошибки — пирамиды мира: игроку важнее, что именно не сходится.
      const path = dataset.countries === undefined ? 'divisions' : 'countries';
      const message = `Датасет: поле «${path}» нарушают пирамиду: ${(error as Error).message.replace(/^Мир: /, '')}`;
      throw error instanceof CodedError ? new CodedError(error.code, { ...error.params, path }, message) : new Error(message);
    }
  }
  return dataset;
}

/** Нации игроков пакета есть среди наций мира. */
function checkPlayerNations(dataset: LeagueDataset): void {
  const known = new Set(nationIds(dataset));
  dataset.clubs.forEach((club) => {
    (club.players ?? []).forEach((player, index) => {
      if (player.nationality !== undefined && !known.has(player.nationality)) {
        fail(
          `${club.shortName}.players[${index}].nationality`,
          'dataset.player-nation',
          `должно ссылаться на нацию мира (${[...known].join(', ')}), а «${player.nationality}» нет`,
          { known: [...known].join(', '), nation: player.nationality },
        );
      }
    });
  });
}

/**
 * Мир по датасету: страна с дивизионами формата v2 или, у формата v1, один
 * дивизион из всех клубов. Клубы берутся из сгенерированной лиги: id клуба —
 * shortName в нижнем регистре.
 */
export function worldOfDataset(dataset: LeagueDataset, league: League): World {
  const countries: readonly CountrySeed[] | undefined =
    dataset.countries ??
    (dataset.divisions === undefined
      ? undefined
      : [{ id: dataset.id, name: dataset.name, divisions: dataset.divisions }]);
  if (countries === undefined) {
    return worldOfLeague(league);
  }
  // Нация страны — по тому же правилу, что и нация игроков её клубов.
  const singleNation = dataset.countries === undefined ? (dataset.nations?.[0]?.id ?? dataset.id) : undefined;
  return {
    ...league,
    ...(dataset.nations === undefined
      ? {}
      : {
          languages: dataset.nations.map((nation) => ({
            nation: nation.id,
            language: nation.language ?? nation.id,
            ...(nation.languageFamily === undefined ? {} : { family: nation.languageFamily }),
          })),
        }),
    countries: countries.map((country) => ({
      id: country.id,
      name: country.name,
      nation: singleNation ?? country.nation ?? country.id,
      divisions: country.divisions.map((division, index) => ({
        id: division.id,
        name: division.name,
        tier: index + 1,
        clubIds: division.clubShortNames.map((shortName) => shortName.toLowerCase()),
        promote: division.promote,
        relegate: division.relegate,
        playoff: division.playoff,
      })),
    })),
  };
}

/** Стартовые коэффициенты стран из датасета; без них — пустая история. */
export function datasetCoefficients(dataset: LeagueDataset): CountryCoefficient[] {
  return (dataset.countries ?? []).flatMap((country) =>
    country.coefficientMilli === undefined ? [] : [{ countryId: country.id, seasons: country.coefficientMilli }],
  );
}

/** Каркас мира без составов: проверке пирамиды нужны только id клубов. */
function worldShapeOf(dataset: LeagueDataset): World {
  const clubs = dataset.clubs.map((club) => ({ id: club.shortName.toLowerCase() }) as Club);
  return worldOfDataset(dataset, { id: dataset.id, name: dataset.name, clubs });
}
