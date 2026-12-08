/**
 * Сила команды из состава и формации. Рейтинг игрока в слоте учитывает позиционный
 * штраф, форму и фитнес, веса линий приходят из формации и в сумме дают 100.
 */
import type { Club, Player } from '../model/types.ts';
import type { Formation } from '../tactics/formations.ts';
import { formationById, formationWeights, SLOTS_PER_LINEUP } from '../tactics/formations.ts';
import { resolveLineup } from '../tactics/lineup.ts';
import { effectiveRating } from '../tactics/rating.ts';

export interface TeamStrength {
  /** Сила атаки 1..99. */
  readonly attack: number;
  /** Сила центра поля 1..99: определяет владение и число моментов. */
  readonly midfield: number;
  /** Сила обороны 1..99, включая вратаря. */
  readonly defence: number;
}

function weightedAverage(ratings: readonly number[], weights: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < ratings.length; i += 1) {
    total += (weights[i] as number) * (ratings[i] as number);
  }
  return Math.trunc(total / 100);
}

/** Сила линий по рейтингам слотов: нужна внутри матча, где рейтинги падают от усталости. */
export function ratingsStrength(ratings: readonly number[], formation: Formation): TeamStrength {
  if (ratings.length !== SLOTS_PER_LINEUP) {
    throw new Error(`Сила считается по составу из ${SLOTS_PER_LINEUP} игроков`);
  }
  const weights = formationWeights(formation);
  return {
    attack: weightedAverage(ratings, weights.attack),
    midfield: weightedAverage(ratings, weights.midfield),
    defence: weightedAverage(ratings, weights.defence),
  };
}

/** Рейтинги игроков по слотам формации с учётом их состояния. */
export function lineupRatings(lineup: readonly Player[], formation: Formation): number[] {
  return lineup.map((player, index) =>
    effectiveRating(player, formation.slots[index] as Player['position']),
  );
}

/** Сила линий по стартовому составу в формации. */
export function lineupStrength(lineup: readonly Player[], formation: Formation): TeamStrength {
  if (lineup.length !== SLOTS_PER_LINEUP) {
    throw new Error(`Сила считается по составу из ${SLOTS_PER_LINEUP} игроков`);
  }
  return ratingsStrength(lineupRatings(lineup, formation), formation);
}

/** Стартовые одиннадцать по тактике клуба. */
export function selectLineup(club: Club): Player[] {
  return resolveLineup(club);
}

/** Одно число силы команды, как OVR команды в FC: среднее трёх линий. */
export function teamOverall(strength: TeamStrength): number {
  return Math.round((strength.attack + strength.midfield + strength.defence) / 3);
}

/** Сила клуба по его текущей тактике. */
export function teamStrength(club: Club): TeamStrength {
  return lineupStrength(selectLineup(club), formationById(club.tactics.formation));
}
