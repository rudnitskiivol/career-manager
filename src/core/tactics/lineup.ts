/**
 * Разбор тактики в конкретных игроков и автосостав. Слоты закрываются жадно
 * в порядке формации: для каждого берётся сильнейший доступный по эффективному
 * рейтингу, при равенстве — идущий раньше в составе, поэтому выбор воспроизводим.
 */
import type { Club, FormationId, Player, PlayerId, Tactics } from '../model/types.ts';
import type { Formation } from './formations.ts';
import { formationById, SLOTS_PER_LINEUP } from './formations.ts';
import { effectiveRating, positionRating } from './rating.ts';

/** Сколько запасных держим наготове для замен. */
export const BENCH_SIZE = 7;

/** Игрок доступен для выбора: не травмирован и не дисквалифицирован. */
function available(squad: readonly Player[]): Player[] {
  return squad.filter((player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0);
}

/** Забирает из пула сильнейшего для слота; пул уменьшается. */
function takeBestFor(pool: Player[], position: Player['position']): Player {
  let bestIndex = 0;
  let bestRating = -1;
  for (let i = 0; i < pool.length; i += 1) {
    const rating = effectiveRating(pool[i] as Player, position);
    if (rating > bestRating) {
      bestRating = rating;
      bestIndex = i;
    }
  }
  return pool.splice(bestIndex, 1)[0] as Player;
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
  return [...pool]
    .map((player, index) => ({ player, index, value: benchValue(player, formation) }))
    .sort((a, b) => (b.value === a.value ? a.index - b.index : b.value - a.value))
    .slice(0, BENCH_SIZE)
    .map((entry) => entry.player);
}

/** Автосостав по формации: сильнейшие на каждый слот и скамейка. */
export function autoTactics(squad: readonly Player[], formationId: FormationId): Tactics {
  const formation = formationById(formationId);
  const pool = available(squad);
  if (pool.length < SLOTS_PER_LINEUP) {
    throw new Error(`Не хватает доступных игроков на состав из ${SLOTS_PER_LINEUP}`);
  }
  const lineup = formation.slots.map((position) => takeBestFor(pool, position).id);
  return { formation: formationId, lineup, bench: sortedBench(pool, formation).map((p) => p.id) };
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

  const pool = available(club.squad).filter((player) => !used.has(player.id));
  for (let index = 0; index < slots.length; index += 1) {
    if (slots[index] !== undefined) {
      continue;
    }
    if (pool.length === 0) {
      throw new Error(`Клубу ${club.id} не хватает доступных игроков на стартовый состав`);
    }
    const player = takeBestFor(pool, formation.slots[index] as Player['position']);
    used.add(player.id);
    slots[index] = player;
  }
  return slots as Player[];
}

/** Запасные по тактике клуба: сначала заданный порядок, затем лучшие из оставшихся. */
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
      return bench;
    }
  }
  const rest = available(club.squad).filter((player) => !used.has(player.id));
  for (const player of sortedBench(rest, formation)) {
    bench.push(player);
    if (bench.length === BENCH_SIZE) {
      break;
    }
  }
  return bench;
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
