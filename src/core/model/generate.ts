/**
 * Генератор стартовой лиги от seed. Все расчёты целочисленные, порядок обхода
 * фиксирован, поэтому одинаковый seed даёт одинаковую лигу на любой платформе.
 */
import type { LeagueDataset } from '../data/dataset.ts';
import type { Rng } from '../random/rng.ts';
import { createRng, pick } from '../random/rng.ts';
import { DEFAULT_FORMATION } from '../tactics/formations.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { bestPositions, clampInt, computeOverall, POSITION_WEIGHTS } from './rating.ts';
import type { Attributes, AttributeKey, Club, League, Player, Position } from './types.ts';
import { ATTRIBUTE_KEYS } from './types.ts';

/** Позиционные квоты состава: ровно 25 игроков. */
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

/** Уникальное в пределах лиги имя игрока. */
function generateName(rng: Rng, dataset: LeagueDataset, used: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const name = `${pick(rng, dataset.firstNames)} ${pick(rng, dataset.lastNames)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  // Запасной вариант с двойной фамилией: гарантирует завершение при узких пулах.
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const name = `${pick(rng, dataset.firstNames)} ${pick(rng, dataset.lastNames)}-${pick(rng, dataset.lastNames)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  throw new Error('Пулы имён слишком малы для генерации уникальных игроков');
}

/** Трансферный бюджет клуба по репутации, округлён до 100 тысяч. */
export function transferBudget(reputation: number): number {
  return Math.trunc((reputation * reputation * 8000) / 100_000) * 100_000;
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
): Player {
  const target = clampInt(targetOverall(rng, reputation) - penalty, 30, 95);
  const attributes = generateAttributes(rng, position, target);
  const overall = computeOverall(attributes, position);
  const potential = generatePotential(rng, age, overall);
  const value = marketValue(overall, potential, age);
  const altCount = rng.nextInt(0, 2);
  const altPositions = bestPositions(attributes, 4)
    .filter((candidate) => candidate !== position)
    .slice(0, altCount);

  return {
    id,
    name: generateName(rng, dataset, used),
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

function generatePlayer(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  id: string,
  position: Position,
  reputation: number,
  currentSeason: number,
): Player {
  // Треугольное распределение возраста: середина карьеры встречается чаще краёв.
  const age = Math.trunc((rng.nextInt(17, 35) + rng.nextInt(17, 35)) / 2);
  return makePlayer(rng, dataset, used, id, position, reputation, currentSeason, age, 0);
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
  );
}

function generateClub(
  rng: Rng,
  dataset: LeagueDataset,
  used: Set<string>,
  index: number,
  currentSeason: number,
): Club {
  const seed = dataset.clubs[index] as LeagueDataset['clubs'][number];
  const id = seed.shortName.toLowerCase();
  const squad: Player[] = [];
  for (const [position, count] of SQUAD_QUOTAS) {
    for (let i = 0; i < count; i += 1) {
      const playerId = `${id}-${String(squad.length + 1).padStart(2, '0')}`;
      squad.push(
        generatePlayer(rng, dataset, used, playerId, position, seed.reputation, currentSeason),
      );
    }
  }

  const payroll = squad.reduce((sum, player) => sum + player.contract.wage, 0);
  return {
    id,
    tactics: autoTactics(squad, DEFAULT_FORMATION),
    name: seed.name,
    shortName: seed.shortName,
    reputation: seed.reputation,
    budget: { transfer: transferBudget(seed.reputation), wage: wageBudget(payroll) },
    stadiumCapacity: seed.stadiumCapacity,
    squad,
    trainingFocus: 'balanced',
  };
}

/** Собирает лигу: клубы из датасета, каждому — состав из SQUAD_SIZE игроков. */
export function generateLeague(dataset: LeagueDataset, seed: number, currentSeason = 1): League {
  const rng = createRng(seed);
  const used = new Set<string>();
  const clubs: Club[] = [];
  for (let index = 0; index < dataset.clubs.length; index += 1) {
    clubs.push(generateClub(rng, dataset, used, index, currentSeason));
  }
  return { id: dataset.id, name: dataset.name, clubs };
}

/** Средняя сила состава, округлённая до целого. */
export function squadStrength(club: Club): number {
  if (club.squad.length === 0) {
    return 0;
  }
  const total = club.squad.reduce((sum, player) => sum + player.overall, 0);
  return Math.trunc((2 * total + club.squad.length) / (2 * club.squad.length));
}
