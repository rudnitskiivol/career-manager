/**
 * Генератор стартовой лиги от seed. Все расчёты целочисленные, порядок обхода
 * фиксирован, поэтому одинаковый seed даёт одинаковую лигу на любой платформе.
 */
import type { LeagueDataset, PlayerSeed } from '../data/dataset.ts';
import type { Rng } from '../random/rng.ts';
import { createRng, pick, seedFromString } from '../random/rng.ts';
import { DEFAULT_FORMATION, formationById } from '../tactics/formations.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { bestPositions, clampInt, computeOverall, POSITION_WEIGHTS } from './rating.ts';
import type { Attributes, AttributeKey, Club, League, Player, PlayerId, Position } from './types.ts';
import { ATTRIBUTE_KEYS } from './types.ts';
import { clubHomeNations, namePools, nationIds, nationStream, pickNationality } from './nations.ts';
import { pickTraits, traitStream } from './traits.ts';
import { numberSquad } from './numbers.ts';

/** Позиционные квоты состава: ровно 25 игроков. */

/**
 * Вторые позиции — лучшие по атрибутам, кроме своей. У вратаря их нет, и
 * полевой не получает вратаря: вратарь с «опорным» вторым амплуа читается
 * как ошибка, а в поле его всё равно не выпустят.
 */
function altPositionsFor(attributes: Attributes, position: Position, count: number): Position[] {
  if (position === 'GK') {
    return [];
  }
  return bestPositions(attributes, 5)
    .filter((candidate) => candidate !== position && candidate !== 'GK')
    .slice(0, count);
}

export const SQUAD_QUOTAS: readonly (readonly [Position, number])[] = [
  ['GK', 3],
  ['CB', 4],
  ['LB', 2],
  ['RB', 2],
  ['DM', 2],
  ['CM', 4],
  ['AM', 2],
  ['LW', 2],
  ['RW', 2],
  ['ST', 2],
];

export const SQUAD_SIZE = SQUAD_QUOTAS.reduce((sum, [, count]) => sum + count, 0);

/** Возрастные коэффициенты стоимости в процентах. */
function ageValuePct(age: number): number {
  if (age <= 20) {
    return 130;
  }
  if (age <= 24) {
    return 120;
  }
  if (age <= 28) {
    return 100;
  }
  if (age <= 31) {
    return 70;
  }
  return age <= 33 ? 45 : 25;
}

/** Целевая сила игрока: база от репутации клуба плюс разброс внутри состава. */
function targetOverall(rng: Rng, reputation: number): number {
  const base = 40 + Math.trunc((reputation * 45) / 100);
  return clampInt(base + rng.nextInt(-7, 7), 30, 95);
}

/** Атрибуты вокруг целевой силы: важные для позиции выше, второстепенные ниже. */
function generateAttributes(rng: Rng, position: Position, target: number): Attributes {
  const weights = POSITION_WEIGHTS[position];
  const values = {} as Record<AttributeKey, number>;
  for (const key of ATTRIBUTE_KEYS) {
    const weight = weights[key];
    let value: number;
    if (weight === 0) {
      value = rng.nextInt(8, 25);
    } else if (weight >= 20) {
      value = target + rng.nextInt(-3, 4);
    } else if (weight >= 8) {
      value = target + rng.nextInt(-10, 4);
    } else {
      value = target - rng.nextInt(4, 22);
    }
    values[key] = clampInt(value, 1, 99);
  }
  return values;
}

function generatePotential(rng: Rng, age: number, overall: number): number {
  let bonus: number;
  if (age <= 21) {
    bonus = rng.nextInt(4, 14);
  } else if (age <= 25) {
    bonus = rng.nextInt(1, 7);
  } else {
    bonus = rng.nextInt(0, 2);
  }
  return clampInt(overall + bonus, overall, 99);
}

/** Рыночная стоимость в евро, округлённая до 25 тысяч. */
export function marketValue(overall: number, potential: number, age: number): number {
  const above = Math.max(overall - 40, 1);
  const base = above * above * above * 250;
  const pct = ageValuePct(age) + (potential - overall) * 2;
  const raw = Math.trunc((base * pct) / 100);
  return Math.max(Math.trunc(raw / 25_000) * 25_000, 25_000);
}

/** Недельная зарплата в евро, округлённая до 500. */
export function weeklyWage(value: number, overall: number): number {
  const raw = Math.trunc(value / 260) + overall * 40;
  return Math.max(Math.trunc(raw / 500) * 500, 1500);
}

/**
 * Уникальное в пределах лиги имя игрока из пулов его нации. Броски основного
 * PRNG те же при любом размере пула: нации не сдвигают генерацию атрибутов.
 */
export function generateName(rng: Rng, dataset: LeagueDataset, nationality: string, used: Set<string>): string {
  const { firstNames, lastNames } = namePools(dataset, nationality);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const name = `${pick(rng, firstNames)} ${pick(rng, lastNames)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  // Запасной вариант с двойной фамилией: гарантирует завершение при узких пулах.
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const name = `${pick(rng, firstNames)} ${pick(rng, lastNames)}-${pick(rng, lastNames)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  throw new Error('Пулы имён слишком малы для генерации уникальных игроков');
}

/** Фамилия — всё после имени: пулы имён состоят из одиночных слов. */
function surname(name: string): string {
  return name.slice(name.indexOf(' ') + 1);
}

/**
 * Разводит однофамильцев одного состава: в ленте матча и списках фамилия — почти
 * всё имя. Первый носитель остаётся, остальным фамилия выбирается заново из пула
 * их нации. Поток свой, а проход — после генерации всех клубов: занятое раньше
 * времени имя сдвинуло бы броски следующих. Имена из пакета (`fixed` первых
 * игроков) не трогаются.
 */
function withDistinctSurnames(squad: readonly Player[], fixed: number, dataset: LeagueDataset, used: Set<string>, key: string): Player[] {
  const rng = createRng(seedFromString(`surnames:${key}`));
  const taken = new Set(squad.slice(0, fixed).map((player) => surname(player.name)));
  return squad.map((player, index) => {
    if (index < fixed) {
      return player;
    }
    if (!taken.has(surname(player.name))) {
      taken.add(surname(player.name));
      return player;
    }
    const first = player.name.slice(0, player.name.indexOf(' '));
    const { firstNames, lastNames } = namePools(dataset, player.nationality);
    const spare = lastNames.filter((last) => !taken.has(last) && !squad.some((one) => surname(one.name) === last));
    // Сперва новая фамилия к своему имени; все такие пары заняты — меняется и имя.
    const own = spare.map((last) => `${first} ${last}`).filter((name) => !used.has(name));
    const free = own.length > 0 ? own : firstNames.flatMap((one) => spare.map((last) => `${one} ${last}`)).filter((name) => !used.has(name));
    // Пул нации исчерпан: однофамилец остаётся.
    if (free.length === 0) {
      return player;
    }
    const name = pick(rng, free);
    taken.add(surname(name));
    used.add(name);
    return { ...player, name };
  });
}

/** Трансферный бюджет клуба по репутации, округлён до 100 тысяч. */
export function transferBudget(reputation: number): number {
  return Math.trunc((reputation * reputation * 8000) / 100_000) * 100_000;
}

/**
 * Доля трансферного бюджета по уровню дивизиона, в процентах: телеправа и
 * призовые низших лиг несравнимо меньше, поэтому поднявшийся клуб получает
 * прибавку, а вылетевший — сокращение. Ниже четвёртого уровня — как у четвёртого.
 */
export const TIER_BUDGET_PCT: readonly number[] = [100, 40, 15, 6];

/** Трансферный бюджет с учётом уровня дивизиона, округлён до 100 тысяч. */
export function divisionTransferBudget(reputation: number, tier: number): number {
  const pct = TIER_BUDGET_PCT[Math.min(tier, TIER_BUDGET_PCT.length) - 1] as number;
  return Math.trunc((transferBudget(reputation) * pct) / 100 / 100_000) * 100_000;
}

/** Доля фонда зарплат, которую клуб держит свободной, в процентах. */
export const WAGE_BUDGET_PCT = 15;

/** Свободная зарплатная ведомость: доля от фонда зарплат, округлена до 500. */
export function wageBudget(payroll: number): number {
  return Math.trunc(Math.trunc((payroll * WAGE_BUDGET_PCT) / 100) / 500) * 500;
}

/** Возраст молодого игрока при доукомплектовании состава. */
export const YOUTH_AGE_MIN = 17;
export const YOUTH_AGE_MAX = 19;

/** На сколько пунктов целевая сила молодого игрока ниже обычной. */
export const YOUTH_PENALTY = 10;

/**
 * Игрок с заданным возрастом. `penalty` опускает целевую силу: молодёжь слабее
 * состава, но получает потенциал по возрасту.
 */
function makePlayer(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  id: string,
  position: Position,
  reputation: number,
  currentSeason: number,
  age: number,
  penalty: number,
  nationality: string,
): Player {
  const target = clampInt(targetOverall(rng, reputation) - penalty, 30, 95);
  const attributes = generateAttributes(rng, position, target);
  const overall = computeOverall(attributes, position);
  const potential = generatePotential(rng, age, overall);
  const value = marketValue(overall, potential, age);
  const altCount = rng.nextInt(0, 2);
  const altPositions = altPositionsFor(attributes, position, altCount);

  return {
    id,
    name: generateName(rng, dataset, nationality, used),
    nationality,
    traits: [],
    // Номер раздаёт клуб, когда состав собран.
    number: 0,
    age,
    position,
    altPositions,
    attributes,
    overall,
    potential,
    form: 0,
    fitness: 100,
    morale: rng.nextInt(55, 85),
    contract: { wage: weeklyWage(value, overall), untilSeason: currentSeason + rng.nextInt(1, 4) },
    value,
    injuryDaysLeft: 0,
    yellowCards: 0,
    suspendedMatches: 0,
  };
}

/** Возраст середины карьеры: треугольное распределение, края встречаются реже. */
function generateAge(rng: Rng): number {
  return Math.trunc((rng.nextInt(17, 35) + rng.nextInt(17, 35)) / 2);
}

/**
 * Сдвигает значимые для позиции атрибуты так, чтобы сила стала ровно `target`.
 * Веса значимых атрибутов в сумме дают 100, поэтому сдвиг на d меняет силу
 * ровно на d — пока атрибуты не упираются в границы 1..99.
 */
function fitAttributes(attributes: Attributes, position: Position, target: number): Attributes {
  const weights = POSITION_WEIGHTS[position];
  let current = attributes;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const delta = target - computeOverall(current, position);
    if (delta === 0) {
      break;
    }
    const next = { ...current } as Record<AttributeKey, number>;
    for (const key of ATTRIBUTE_KEYS) {
      if (weights[key] > 0) {
        next[key] = clampInt(next[key] + delta, 1, 99);
      }
    }
    current = next;
  }
  return current;
}

/** Игрок из пакета: заданные поля берутся как есть, остальные генерируются. */
function seededPlayer(
  rng: Rng,
  seed: PlayerSeed,
  id: string,
  reputation: number,
  currentSeason: number,
  nationality: string,
): Player {
  const age = seed.age ?? generateAge(rng);
  let attributes: Attributes;
  if (seed.attributes !== undefined) {
    attributes = seed.attributes;
  } else {
    const target = seed.overall ?? targetOverall(rng, reputation);
    attributes = fitAttributes(generateAttributes(rng, seed.position, target), seed.position, target);
  }
  const overall = computeOverall(attributes, seed.position);
  const potential = Math.max(seed.potential ?? generatePotential(rng, age, overall), overall);
  const value = marketValue(overall, potential, age);
  let altPositions = seed.altPositions;
  if (altPositions === undefined) {
    const altCount = rng.nextInt(0, 2);
    altPositions = altPositionsFor(attributes, seed.position, altCount);
  }
  const untilSeason =
    seed.contractSeasons === undefined
      ? currentSeason + rng.nextInt(1, 4)
      : currentSeason + seed.contractSeasons - 1;

  return {
    id,
    name: seed.name,
    nationality: seed.nationality ?? nationality,
    traits: [],
    number: seed.number ?? 0,
    age,
    position: seed.position,
    altPositions,
    attributes,
    overall,
    potential,
    form: 0,
    fitness: 100,
    morale: rng.nextInt(55, 85),
    contract: { wage: seed.wage ?? weeklyWage(value, overall), untilSeason },
    value,
    injuryDaysLeft: 0,
    yellowCards: 0,
    suspendedMatches: 0,
  };
}

function generatePlayer(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  id: string,
  position: Position,
  reputation: number,
  currentSeason: number,
  nationality: string,
): Player {
  const age = generateAge(rng);
  return makePlayer(rng, dataset, used, id, position, reputation, currentSeason, age, 0, nationality);
}

/** Молодой игрок для доукомплектования состава в межсезонье. */
export function generateYouth(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  id: string,
  position: Position,
  reputation: number,
  currentSeason: number,
  nationality: string,
): Player {
  const age = rng.nextInt(YOUTH_AGE_MIN, YOUTH_AGE_MAX);
  return makePlayer(
    rng,
    dataset,
    used,
    id,
    position,
    reputation,
    currentSeason,
    age,
    YOUTH_PENALTY,
    nationality,
  );
}

/**
 * Юный игрок академии: сила ровно `overall`, потенциал задан снаружи —
 * его определяет скаут, а не возраст. Контракта у игрока академии ещё нет:
 * условный контракт выдаётся при переводе в основу.
 */
export function generateProspect(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  id: string,
  position: Position,
  overall: number,
  potential: number,
  age: number,
  nationality: string,
): Player {
  const attributes = fitAttributes(generateAttributes(rng, position, overall), position, overall);
  const actual = computeOverall(attributes, position);
  const ceiling = Math.max(potential, actual);
  const altCount = rng.nextInt(0, 1);
  const altPositions = altPositionsFor(attributes, position, altCount);
  return {
    id,
    name: generateName(rng, dataset, nationality, used),
    nationality,
    traits: [],
    number: 0,
    age,
    position,
    altPositions,
    attributes,
    overall: actual,
    potential: ceiling,
    form: 0,
    fitness: 100,
    morale: 70,
    contract: { wage: 0, untilSeason: 0 },
    value: marketValue(actual, ceiling, age),
    injuryDaysLeft: 0,
    yellowCards: 0,
    suspendedMatches: 0,
  };
}

/**
 * id игрока клуба по его месту в составе генератора: игроки пакета идут
 * первыми, поэтому `index` — их номер в `players` пакета.
 */
export function seedPlayerId(shortName: string, index: number): PlayerId {
  return `${shortName.toLowerCase()}-${String(index + 1).padStart(2, '0')}`;
}

/** Нации для генерации: свой поток PRNG, нация каждого клуба и все нации мира. */
interface NationDraw {
  readonly rng: Rng;
  /** Поток черт: свой, как и у наций. */
  readonly traitRng: Rng;
  readonly homes: ReadonlyMap<string, string>;
  readonly ids: readonly string[];
}

function generateClub(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  index: number,
  currentSeason: number,
  nations: NationDraw,
): Club {
  const seed = dataset.clubs[index] as LeagueDataset['clubs'][number];
  const id = seed.shortName.toLowerCase();
  const home = nations.homes.get(id) ?? dataset.id;
  const nationality = () => pickNationality(nations.rng, home, nations.ids);
  const withTraits = (player: Player): Player => ({ ...player, traits: pickTraits(nations.traitRng, player) });
  const squad: Player[] = [];
  const nextId = () => seedPlayerId(seed.shortName, squad.length);
  for (const player of seed.players ?? []) {
    // Бросок нации и черт делается и у заданных пакетом: так поля пакета не сдвигают соседей.
    const made = withTraits(seededPlayer(rng, player, nextId(), seed.reputation, currentSeason, nationality()));
    squad.push(player.traits === undefined ? made : { ...made, traits: [...player.traits] });
  }
  // Квоты достраиваются только недостающими: лишние игроки пакета остаются в составе.
  for (const [position, count] of SQUAD_QUOTAS) {
    const seeded = squad.filter((player) => player.position === position).length;
    for (let i = seeded; i < count; i += 1) {
      squad.push(
        withTraits(generatePlayer(rng, dataset, used, nextId(), position, seed.reputation, currentSeason, nationality())),
      );
    }
  }

  const payroll = squad.reduce((sum, player) => sum + player.contract.wage, 0);
  const tactics = autoTactics(squad, DEFAULT_FORMATION);
  return {
    id,
    tactics,
    name: seed.name,
    shortName: seed.shortName,
    reputation: seed.reputation,
    budget: { transfer: transferBudget(seed.reputation), wage: wageBudget(payroll) },
    stadiumCapacity: seed.stadiumCapacity,
    squad: numberSquad(squad, tactics.lineup, formationById(DEFAULT_FORMATION).slots),
    trainingFocus: 'balanced',
  };
}

/** Собирает лигу: клубы из датасета, каждому — состав из SQUAD_SIZE игроков. */
export function generateLeague(dataset: LeagueDataset, seed: number, currentSeason = 1): League {
  const rng = createRng(seed);
  // Имена из пакета занимаются заранее, иначе генератор мог бы выдать их клубу выше по списку.
  const used = new Set<string>(
    dataset.clubs.flatMap((club) => (club.players ?? []).map((player) => player.name)),
  );
  const nations: NationDraw = { rng: nationStream(seed), traitRng: traitStream(seed), homes: clubHomeNations(dataset), ids: nationIds(dataset) };
  const clubs: Club[] = [];
  for (let index = 0; index < dataset.clubs.length; index += 1) {
    clubs.push(generateClub(rng, dataset, used, index, currentSeason, nations));
  }
  return {
    id: dataset.id,
    name: dataset.name,
    clubs: clubs.map((club, index) => ({
      ...club,
      squad: withDistinctSurnames(club.squad, dataset.clubs[index]?.players?.length ?? 0, dataset, used, `${seed}:${club.id}`),
    })),
  };
}

/** Средняя сила состава, округлённая до целого. */
export function squadStrength(club: Club): number {
  if (club.squad.length === 0) {
    return 0;
  }
  const total = club.squad.reduce((sum, player) => sum + player.overall, 0);
  return Math.trunc((2 * total + club.squad.length) / (2 * club.squad.length));
}
