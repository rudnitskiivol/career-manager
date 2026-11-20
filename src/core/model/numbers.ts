/**
 * Номера игроков: 1–99, уникальны в клубе. Основа получает классические
 * номера по позициям слотов (вратарь — 1), остальные — свободные от 12.
 * Пришедший игрок сохраняет номер, если он свободен. Случайности нет: номер
 * определяется составом.
 */
import type { Club, Player, PlayerId, Position } from './types.ts';

export const NUMBER_MIN = 1;
export const NUMBER_MAX = 99;
/** С этого номера раздаются номера запасным и новичкам. */
const RESERVE_FROM = 12;

/** Классические номера основы по позиции слота, по предпочтению. */
const CLASSIC: Readonly<Record<Position, readonly number[]>> = {
  GK: [1],
  RB: [2],
  LB: [3],
  CB: [4, 5],
  DM: [6, 5],
  RW: [7],
  CM: [8, 6],
  ST: [9, 11],
  AM: [10],
  LW: [11, 7],
};

export function isValidNumber(number: number): boolean {
  return Number.isInteger(number) && number >= NUMBER_MIN && number <= NUMBER_MAX;
}

function takenOf(squad: readonly Player[]): Set<number> {
  return new Set(squad.map((player) => player.number));
}

/** Первый свободный номер из `preferred`, иначе от 12 вверх, иначе от 1. */
function firstFree(taken: ReadonlySet<number>, preferred: readonly number[]): number {
  for (const number of preferred) {
    if (isValidNumber(number) && !taken.has(number)) return number;
  }
  for (let number = RESERVE_FROM; number <= NUMBER_MAX; number += 1) {
    if (!taken.has(number)) return number;
  }
  for (let number = NUMBER_MIN; number < RESERVE_FROM; number += 1) {
    if (!taken.has(number)) return number;
  }
  throw new Error('В клубе заняты все номера 1–99');
}

/** Игрок, пришедший в состав: прежний номер, если он свободен, иначе первый свободный. */
export function joinSquad(squad: readonly Player[], player: Player): Player {
  const number = firstFree(takenOf(squad), [player.number]);
  return number === player.number ? player : { ...player, number };
}

/** Состав с новичками в конце: каждый получает номер по очереди прихода. */
export function joinAll(squad: readonly Player[], newcomers: readonly Player[]): Player[] {
  const result = [...squad];
  for (const player of newcomers) {
    result.push(joinSquad(result, player));
  }
  return result;
}

/**
 * Номера нового состава: основа по позициям слотов `slots`, остальные —
 * свободные от 12, вратари запаса первыми. Игрок с уже заданным номером
 * (из пакета) его сохраняет.
 */
export function numberSquad(squad: readonly Player[], lineup: readonly PlayerId[], slots: readonly Position[]): Player[] {
  const numbers = new Map<PlayerId, number>();
  const taken = new Set<number>();
  for (const player of squad) {
    if (isValidNumber(player.number)) {
      numbers.set(player.id, player.number);
      taken.add(player.number);
    }
  }
  const give = (id: PlayerId, preferred: readonly number[]) => {
    const number = firstFree(taken, preferred);
    numbers.set(id, number);
    taken.add(number);
  };
  lineup.forEach((id, index) => {
    if (numbers.has(id)) return;
    // Основа — в 1–11: классический номер позиции или любой свободный из них.
    give(id, [...(CLASSIC[slots[index] as Position] ?? []), 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
  const rest = squad.filter((player) => !numbers.has(player.id));
  for (const player of [...rest.filter((one) => one.position === 'GK'), ...rest.filter((one) => one.position !== 'GK')]) {
    give(player.id, []);
  }
  return squad.map((player) => ({ ...player, number: numbers.get(player.id) as number }));
}

/**
 * Клуб, где игрок взял номер `number`. Занятый номер переходит обменом: его
 * владелец получает прежний номер игрока.
 */
export function withNumber(club: Club, playerId: PlayerId, number: number): Club {
  if (!isValidNumber(number)) {
    throw new Error(`Номер должен быть от ${NUMBER_MIN} до ${NUMBER_MAX}`);
  }
  const player = club.squad.find((one) => one.id === playerId);
  if (player === undefined) {
    throw new Error(`Игрока ${playerId} нет в клубе ${club.id}`);
  }
  if (player.number === number) {
    return club;
  }
  return {
    ...club,
    squad: club.squad.map((one) => {
      if (one.id === playerId) return { ...one, number };
      return one.number === number ? { ...one, number: player.number } : one;
    }),
  };
}

/** Номера клуба уникальны и в диапазоне 1–99. */
export function numbersValid(club: Pick<Club, 'squad'>): boolean {
  const numbers = club.squad.map((player) => player.number);
  return numbers.every(isValidNumber) && new Set(numbers).size === numbers.length;
}
