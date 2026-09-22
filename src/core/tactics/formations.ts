/**
 * Формации: набор позиционных слотов и веса линий. Веса не задаются таблицей на
 * каждую формацию, а выводятся из ролевых весов позиций и нормализуются до суммы 100.
 * Нормализация целочисленная: остаток раздаётся по наибольшей дробной части,
 * при равной части — слоту с меньшим индексом, поэтому результат воспроизводим.
 */
import type { FormationId, Position } from '../model/types.ts';
import { FORMATION_IDS } from '../model/types.ts';

export interface Formation {
  readonly id: FormationId;
  /** Ровно 11 слотов, нулевой — вратарь. */
  readonly slots: readonly Position[];
}

const SLOTS: Readonly<Record<FormationId, readonly Position[]>> = {
  '4-3-3': ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST'],
  '4-4-2': ['GK', 'CB', 'CB', 'LB', 'RB', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST'],
  '4-2-3-1': ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'DM', 'AM', 'LW', 'RW', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'DM', 'CM', 'CM', 'LW', 'RW', 'ST', 'ST'],
  '5-3-2': ['GK', 'CB', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'ST', 'ST'],
};

export const SLOTS_PER_LINEUP = 11;

interface RoleWeights {
  readonly defence: number;
  readonly midfield: number;
  readonly attack: number;
}

/** Вклад позиции в линии до нормализации. */
const ROLE_WEIGHTS: Readonly<Record<Position, RoleWeights>> = {
  GK: { defence: 24, midfield: 0, attack: 0 },
  CB: { defence: 19, midfield: 0, attack: 0 },
  LB: { defence: 12, midfield: 5, attack: 4 },
  RB: { defence: 12, midfield: 5, attack: 4 },
  DM: { defence: 14, midfield: 24, attack: 4 },
  CM: { defence: 6, midfield: 26, attack: 12 },
  AM: { defence: 3, midfield: 18, attack: 20 },
  LW: { defence: 3, midfield: 12, attack: 21 },
  RW: { defence: 3, midfield: 12, attack: 21 },
  ST: { defence: 1, midfield: 4, attack: 30 },
};

export interface LineWeights {
  readonly defence: readonly number[];
  readonly midfield: readonly number[];
  readonly attack: readonly number[];
}

/** Приводит веса к сумме 100 без дробной арифметики. */
function normalize(raw: readonly number[]): number[] {
  const total = raw.reduce((sum, value) => sum + value, 0);
  if (total === 0) {
    throw new Error('Линия формации не получила ни одного веса');
  }
  const scaled = raw.map((value) => Math.trunc((value * 100) / total));
  let left = 100 - scaled.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, remainder: (value * 100) % total }))
    .sort((a, b) => (b.remainder === a.remainder ? a.index - b.index : b.remainder - a.remainder));
  for (const entry of order) {
    if (left === 0) {
      break;
    }
    scaled[entry.index] = (scaled[entry.index] as number) + 1;
    left -= 1;
  }
  return scaled;
}

function buildFormation(id: FormationId): Formation {
  const slots = SLOTS[id];
  if (slots.length !== SLOTS_PER_LINEUP) {
    throw new Error(`Формация ${id} должна состоять из ${SLOTS_PER_LINEUP} слотов`);
  }
  return { id, slots };
}

function buildWeights(formation: Formation): LineWeights {
  const line = (key: keyof RoleWeights): number[] =>
    normalize(formation.slots.map((position) => ROLE_WEIGHTS[position][key]));
  return { defence: line('defence'), midfield: line('midfield'), attack: line('attack') };
}

export const FORMATIONS: Readonly<Record<FormationId, Formation>> = Object.fromEntries(
  FORMATION_IDS.map((id) => [id, buildFormation(id)]),
) as Record<FormationId, Formation>;

const WEIGHTS: Readonly<Record<FormationId, LineWeights>> = Object.fromEntries(
  FORMATION_IDS.map((id) => [id, buildWeights(FORMATIONS[id])]),
) as Record<FormationId, LineWeights>;

/** Формация по идентификатору. */
export function formationById(id: FormationId): Formation {
  const formation = FORMATIONS[id];
  if (formation === undefined) {
    throw new Error(`Неизвестная формация: ${String(id)}`);
  }
  return formation;
}

/** Веса линий формации: каждая сумма — ровно 100. */
export function formationWeights(formation: Formation): LineWeights {
  return WEIGHTS[formation.id];
}

/** Формация по умолчанию. */
export const DEFAULT_FORMATION: FormationId = '4-3-3';
