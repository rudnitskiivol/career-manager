/**
 * Круговой календарь в два круга по таблицам Бергера: последний клуб стоит
 * на месте, остальные сдвигаются по кругу. Порядок клубов берётся из PRNG,
 * поэтому один seed даёт один и тот же календарь.
 */
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import type { ClubId, CompetitionId, Fixture } from '../model/types.ts';
import type { RoundDateOptions } from './dates.ts';
import { roundDates } from './dates.ts';

type Pair = readonly [ClubId, ClubId];

function buildFirstLeg(order: readonly ClubId[]): Pair[][] {
  const size = order.length;
  const wheel = size - 1;
  const rounds: Pair[][] = [];
  for (let round = 0; round < wheel; round += 1) {
    const fixed = order[wheel] as ClubId;
    const opponent = order[round] as ClubId;
    // Чередование по кругу и по паре: без него клуб получал бы одно и то же поле весь круг.
    const pairs: Pair[] = [round % 2 === 0 ? [fixed, opponent] : [opponent, fixed]];
    for (let step = 1; step < size / 2; step += 1) {
      const first = order[(round + step) % wheel] as ClubId;
      const second = order[(round - step + wheel) % wheel] as ClubId;
      pairs.push(step % 2 === 0 ? [first, second] : [second, first]);
    }
    rounds.push(pairs);
  }
  return rounds;
}

function toFixtures(
  rounds: readonly Pair[][],
  firstRound: number,
  dates: readonly number[],
  competitionId: CompetitionId,
): Fixture[] {
  return rounds.flatMap((pairs, index) => {
    const round = firstRound + index;
    const date = dates[round - 1] as number;
    return pairs.map(([homeId, awayId]) => ({
      id: `${String(round).padStart(2, '0')}-${homeId}-${awayId}`,
      competitionId,
      round,
      date,
      homeId,
      awayId,
    }));
  });
}

/**
 * Календарь сезона: каждая пара играет дважды, по разу на каждом поле.
 * Для 20 клубов получается 38 туров по 10 матчей. Даты туров — по сезону `seasonNo`.
 */
export function generateSchedule(
  clubIds: readonly ClubId[],
  rng: Rng,
  seasonNo: number,
  competitionId: CompetitionId,
  dateOptions: RoundDateOptions = {},
): Fixture[] {
  const size = clubIds.length;
  if (size < 2 || size % 2 !== 0) {
    throw new Error('Круговой календарь требует чётного числа клубов');
  }
  if (new Set(clubIds).size !== size) {
    throw new Error('Идентификаторы клубов должны быть уникальными');
  }

  // Порядок туров не перемешивается: «карусель» сама чередует поля,
  // а случайная перестановка туров давала бы длинные домашние серии.
  const firstLeg = buildFirstLeg(shuffle(rng, clubIds));
  const secondLeg = firstLeg.map((pairs) =>
    pairs.map(([homeId, awayId]): Pair => [awayId, homeId]),
  );

  const dates = roundDates(roundCount(size), seasonNo, dateOptions);
  return [
    ...toFixtures(firstLeg, 1, dates, competitionId),
    ...toFixtures(secondLeg, size, dates, competitionId),
  ];
}

/** Число туров в сезоне для заданного количества клубов. */
export function roundCount(clubCount: number): number {
  return (clubCount - 1) * 2;
}

/** Матчи одного тура в порядке календаря. */
export function fixturesOfRound(fixtures: readonly Fixture[], round: number): Fixture[] {
  return fixtures.filter((fixture) => fixture.round === round);
}
