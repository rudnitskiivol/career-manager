/**
 * Датасет лиги: вымышленные клубы и пулы имён. Ядро файлов не читает —
 * оболочка передаёт сюда уже разобранный JSON, а ядро его проверяет.
 */

export interface ClubSeed {
  readonly name: string;
  readonly shortName: string;
  /** Репутация 1..100. */
  readonly reputation: number;
  readonly stadiumCapacity: number;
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
    };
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
