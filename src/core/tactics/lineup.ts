/**
 * Разбор тактики в конкретных игроков и автосостав. Слоты закрываются не по
 * очереди, а все сразу задачей о назначениях: максимум суммы эффективных
 * рейтингов с весом слота в силе команды. Жадный обход по порядку формации
 * отдавал сильнейшего нападающего в центр защиты, потому что защитные слоты
 * идут первыми. При равенстве предпочитаются игроки, идущие раньше в составе,
 * поэтому выбор воспроизводим.
 */
import type { Club, FormationId, Player, PlayerId, Position, Tactics } from '../model/types.ts';
import type { Formation } from './formations.ts';
import { formationById, formationWeights, SLOTS_PER_LINEUP } from './formations.ts';
import { effectiveRating, positionRating } from './rating.ts';

/** Сколько запасных держим наготове для замен. */
export const BENCH_SIZE = 7;

/** Игрок доступен для выбора: не травмирован и не дисквалифицирован. */
function available(squad: readonly Player[]): Player[] {
  return squad.filter((player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0);
}

/** Вес слота в общей силе команды: сумма его долей в трёх линиях. */
function slotWeights(formation: Formation): number[] {
  const weights = formationWeights(formation);
  return formation.slots.map(
    (_, index) =>
      (weights.defence[index] as number) + (weights.midfield[index] as number) + (weights.attack[index] as number),
  );
}

/**
 * Венгерский алгоритм (вариант с потенциалами) для прямоугольной матрицы
 * стоимостей rows × cols, rows ≤ cols. Возвращает столбец для каждой строки.
 * Только целые числа: результат одинаков на любой платформе.
 */
function minCostAssignment(cost: readonly (readonly number[])[], cols: number): number[] {
  const rows = cost.length;
  const inf = Number.MAX_SAFE_INTEGER;
  const u = new Array<number>(rows + 1).fill(0);
  const v = new Array<number>(cols + 1).fill(0);
  const owner = new Array<number>(cols + 1).fill(0);
  const way = new Array<number>(cols + 1).fill(0);
  for (let row = 1; row <= rows; row += 1) {
    owner[0] = row;
    let col0 = 0;
    const minv = new Array<number>(cols + 1).fill(inf);
    const used = new Array<boolean>(cols + 1).fill(false);
    do {
      used[col0] = true;
      const row0 = owner[col0] as number;
      let delta = inf;
      let col1 = 0;
      for (let col = 1; col <= cols; col += 1) {
        if (used[col] === true) {
          continue;
        }
        const reduced =
          ((cost[row0 - 1] as readonly number[])[col - 1] as number) - (u[row0] as number) - (v[col] as number);
        if (reduced < (minv[col] as number)) {
          minv[col] = reduced;
          way[col] = col0;
        }
        if ((minv[col] as number) < delta) {
          delta = minv[col] as number;
          col1 = col;
        }
      }
      for (let col = 0; col <= cols; col += 1) {
        if (used[col] === true) {
          const holder = owner[col] as number;
          u[holder] = (u[holder] as number) + delta;
          v[col] = (v[col] as number) - delta;
        } else {
          minv[col] = (minv[col] as number) - delta;
        }
      }
      col0 = col1;
    } while (owner[col0] !== 0);
    do {
      const col1 = way[col0] as number;
      owner[col0] = owner[col1] as number;
      col0 = col1;
    } while (col0 !== 0);
  }
  const result = new Array<number>(rows).fill(-1);
  for (let col = 1; col <= cols; col += 1) {
    const row = owner[col] as number;
    if (row !== 0) {
      result[row - 1] = col - 1;
    }
  }
  return result;
}

/**
 * Лучшие игроки пула на позиции: максимум суммы рейтинг × вес слота.
 * Номер игрока в пуле добавлен к стоимости как младший разряд — он решает
 * только ничьи и никогда не перевешивает пункт рейтинга.
 */
function assignBest(pool: readonly Player[], positions: readonly Position[], weights: readonly number[]): Player[] {
  const scale = positions.length * pool.length + 1;
  const cost = positions.map((position, slot) =>
    pool.map((player, index) => -(effectiveRating(player, position) * (weights[slot] as number) * scale) + index),
  );
  return minCostAssignment(cost, pool.length).map((index) => pool[index] as Player);
}

/** Лучший рейтинг игрока среди слотов формации: мера полезности для скамейки. */
function benchValue(player: Player, formation: Formation): number {
  let best = 0;
  for (const position of formation.slots) {
    const rating = positionRating(player, position);
    if (rating > best) {
      best = rating;
    }
  }
  return best;
}

function sortedBench(pool: readonly Player[], formation: Formation): Player[] {
  const best = [...pool]
    .map((player, index) => ({ player, index, value: benchValue(player, formation) }))
    .sort((a, b) => (b.value === a.value ? a.index - b.index : b.value - a.value))
    .slice(0, BENCH_SIZE)
    .map((entry) => entry.player);
  return withKeeper(best, pool);
}

/**
 * Запасной вратарь на скамейке всегда: по одному рейтингу его вытесняли
 * полевые, и травму вратаря закрывал защитник. Лучший свободный вратарь занимает
 * последнее место — порядок остальных не меняется.
 */
function withKeeper(bench: readonly Player[], pool: readonly Player[]): Player[] {
  if (bench.some((player) => player.position === 'GK')) {
    return [...bench];
  }
  let keeper: Player | undefined;
  for (const player of pool) {
    if (player.position === 'GK' && (keeper === undefined || player.overall > keeper.overall)) {
      keeper = player;
    }
  }
  return keeper === undefined ? [...bench] : [...bench.slice(0, BENCH_SIZE - 1), keeper];
}

/** Автосостав по формации: сильнейшие на каждый слот и скамейка. */
export function autoTactics(squad: readonly Player[], formationId: FormationId): Tactics {
  const formation = formationById(formationId);
  const pool = available(squad);
  if (pool.length < SLOTS_PER_LINEUP) {
    throw new Error(`Не хватает доступных игроков на состав из ${SLOTS_PER_LINEUP}`);
  }
  const starters = assignBest(pool, formation.slots, slotWeights(formation));
  const chosen = new Set(starters.map((player) => player.id));
  const rest = pool.filter((player) => !chosen.has(player.id));
  return {
    formation: formationId,
    lineup: starters.map((player) => player.id),
    bench: sortedBench(rest, formation).map((p) => p.id),
  };
}

/**
 * Смена схемы, как в FC: те же одиннадцать расставляются по слотам новой схемы
 * лучшим образом, скамейка не трогается. Выбывшие из основы (травма,
 * дисквалификация, ушёл из клуба) заменяются, как в resolveLineup.
 */
export function reshapeTactics(squad: readonly Player[], tactics: Tactics, formationId: FormationId): Tactics {
  const formation = formationById(formationId);
  const fit = new Set(available(squad).map((player) => player.id));
  const byId = new Map(squad.map((player) => [player.id, player]));
  const starters = [...new Set(tactics.lineup)].filter((id) => fit.has(id)).map((id) => byId.get(id) as Player);
  if (starters.length < SLOTS_PER_LINEUP) {
    return autoTactics(squad, formationId);
  }
  const placed = assignBest(starters, formation.slots, slotWeights(formation));
  return { formation: formationId, lineup: placed.map((player) => player.id), bench: tactics.bench };
}

/**
 * Стартовые одиннадцать по тактике клуба. Пустые слоты, травмированные,
 * дисквалифицированные и повторы закрываются автоматически: тактика может
 * устареть после трансферов, травм и карточек.
 */
export function resolveLineup(club: Club): Player[] {
  const formation = formationById(club.tactics.formation);
  const byId = new Map(club.squad.map((player) => [player.id, player]));
  const used = new Set<PlayerId>();
  const slots: (Player | undefined)[] = formation.slots.map((_, index) => {
    const id = club.tactics.lineup[index];
    const player = id === undefined ? undefined : byId.get(id);
    if (
      player === undefined ||
      player.injuryDaysLeft > 0 ||
      player.suspendedMatches > 0 ||
      used.has(player.id)
    ) {
      return undefined;
    }
    used.add(player.id);
    return player;
  });

  const empty = slots.flatMap((player, index) => (player === undefined ? [index] : []));
  if (empty.length === 0) {
    return slots as Player[];
  }
  const pool = available(club.squad).filter((player) => !used.has(player.id));
  if (pool.length < empty.length) {
    throw new Error(`Клубу ${club.id} не хватает доступных игроков на стартовый состав`);
  }
  const weights = slotWeights(formation);
  const fillers = assignBest(
    pool,
    empty.map((index) => formation.slots[index] as Position),
    empty.map((index) => weights[index] as number),
  );
  empty.forEach((slot, order) => {
    slots[slot] = fillers[order];
  });
  return slots as Player[];
}

/** Запасные по тактике клуба: сначала заданный порядок, затем лучшие из оставшихся; вратарь — всегда. */
export function resolveBench(club: Club, lineup: readonly Player[]): Player[] {
  const formation = formationById(club.tactics.formation);
  const byId = new Map(club.squad.map((player) => [player.id, player]));
  const used = new Set<PlayerId>(lineup.map((player) => player.id));
  const bench: Player[] = [];
  for (const id of club.tactics.bench) {
    const player = byId.get(id);
    if (
      player === undefined ||
      player.injuryDaysLeft > 0 ||
      player.suspendedMatches > 0 ||
      used.has(id)
    ) {
      continue;
    }
    used.add(id);
    bench.push(player);
    if (bench.length === BENCH_SIZE) {
      break;
    }
  }
  const rest = available(club.squad).filter((player) => !used.has(player.id));
  if (bench.length === BENCH_SIZE) {
    return withKeeper(bench, rest);
  }
  for (const player of sortedBench(rest, formation)) {
    bench.push(player);
    if (bench.length === BENCH_SIZE) {
      break;
    }
  }
  return withKeeper(bench, rest);
}

/** Клуб с новой тактикой. */
export function withTactics(club: Club, tactics: Tactics): Club {
  if (tactics.lineup.length !== SLOTS_PER_LINEUP) {
    throw new Error(`Состав задаётся ${SLOTS_PER_LINEUP} игроками`);
  }
  return { ...club, tactics };
}

/**
 * Игрок ставится в слот: если он уже в составе — слоты меняются местами,
 * иначе вытесненный уходит в начало скамейки, а пришедший из неё убирается.
 */
export function assignToSlot(tactics: Tactics, slot: number, playerId: PlayerId): Tactics {
  if (slot < 0 || slot >= SLOTS_PER_LINEUP) {
    throw new Error(`Слот вне состава: ${slot}`);
  }
  const lineup = [...tactics.lineup];
  const leaving = lineup[slot] as PlayerId;
  if (leaving === playerId) {
    return tactics;
  }
  const inLineup = lineup.indexOf(playerId);
  if (inLineup >= 0) {
    lineup[inLineup] = leaving;
    lineup[slot] = playerId;
    return { ...tactics, lineup };
  }
  lineup[slot] = playerId;
  const bench = [leaving, ...tactics.bench.filter((id) => id !== playerId)];
  return { ...tactics, lineup, bench };
}
