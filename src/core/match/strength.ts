/**
 * Сила команды из состава. Пока формация одна (4-3-3) и позиционные штрафы не
 * применяются — тактика появится в итерации 6. Все веса целые и дают в сумме 100.
 */
import type { Club, Player, Position } from '../model/types.ts';

/** Слоты стартового состава: порядок важен, веса ниже привязаны к индексам. */
export const LINEUP_POSITIONS: readonly Position[] = [
  'GK',
  'CB',
  'CB',
  'LB',
  'RB',
  'DM',
  'CM',
  'CM',
  'LW',
  'RW',
  'ST',
];

const DEFENCE_WEIGHTS: readonly number[] = [24, 19, 19, 12, 12, 14, 0, 0, 0, 0, 0];
const MIDFIELD_WEIGHTS: readonly number[] = [0, 0, 0, 0, 0, 24, 26, 26, 12, 12, 0];
const ATTACK_WEIGHTS: readonly number[] = [0, 0, 0, 0, 0, 4, 12, 12, 21, 21, 30];

export interface TeamStrength {
  /** Сила атаки 1..99. */
  readonly attack: number;
  /** Сила центра поля 1..99: определяет владение и число моментов. */
  readonly midfield: number;
  /** Сила обороны 1..99, включая вратаря. */
  readonly defence: number;
}

/** Здоровые игроки: травмированных в состав не ставим. */
function available(club: Club): Player[] {
  return club.squad.filter((player) => player.injuryDaysLeft === 0);
}

function takeBest(pool: Player[], matches: (player: Player) => boolean): Player | undefined {
  let bestIndex = -1;
  for (let i = 0; i < pool.length; i += 1) {
    const player = pool[i] as Player;
    if (!matches(player)) {
      continue;
    }
    const best = bestIndex < 0 ? undefined : (pool[bestIndex] as Player);
    if (best === undefined || player.overall > best.overall) {
      bestIndex = i;
    }
  }
  if (bestIndex < 0) {
    return undefined;
  }
  return pool.splice(bestIndex, 1)[0] as Player;
}

/**
 * Стартовые одиннадцать в порядке LINEUP_POSITIONS: сначала игрок основной позиции,
 * затем умеющий играть там, в крайнем случае — сильнейший из оставшихся.
 */
export function selectLineup(club: Club): Player[] {
  const pool = available(club);
  if (pool.length < LINEUP_POSITIONS.length) {
    throw new Error(`Клубу ${club.id} не хватает здоровых игроков на стартовый состав`);
  }
  const lineup: Player[] = [];
  for (const position of LINEUP_POSITIONS) {
    const player =
      takeBest(pool, (candidate) => candidate.position === position) ??
      takeBest(pool, (candidate) => candidate.altPositions.includes(position)) ??
      takeBest(pool, () => true);
    lineup.push(player as Player);
  }
  return lineup;
}

function weightedAverage(lineup: readonly Player[], weights: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < lineup.length; i += 1) {
    total += (weights[i] as number) * (lineup[i] as Player).overall;
  }
  return Math.trunc(total / 100);
}

/** Сила линий по стартовому составу. */
export function lineupStrength(lineup: readonly Player[]): TeamStrength {
  if (lineup.length !== LINEUP_POSITIONS.length) {
    throw new Error('Сила считается по составу из 11 игроков');
  }
  return {
    attack: weightedAverage(lineup, ATTACK_WEIGHTS),
    midfield: weightedAverage(lineup, MIDFIELD_WEIGHTS),
    defence: weightedAverage(lineup, DEFENCE_WEIGHTS),
  };
}

/** Сила клуба по сильнейшему доступному составу. */
export function teamStrength(club: Club): TeamStrength {
  return lineupStrength(selectLineup(club));
}
