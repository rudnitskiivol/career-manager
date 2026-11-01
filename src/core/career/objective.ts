/**
 * Задача совета на сезон. Норма выводится из репутации клуба: богатый клуб
 * обязан бороться за титул, скромный — просто не падать. Порядок клубов
 * при равной репутации решается названием, иначе задача зависела бы
 * от порядка в датасете.
 */
import type { Club, ClubId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';

/** Запас к рангу клуба: совет не требует ровно своего места. */
export const OBJECTIVE_SLACK = 2;

/** Клубы по убыванию репутации. */
export function clubsByReputation(clubs: readonly Club[]): Club[] {
  return [...clubs].sort((a, b) =>
    a.reputation === b.reputation ? (a.name < b.name ? -1 : 1) : b.reputation - a.reputation,
  );
}

/** Ранг клуба по репутации, начиная с 1. */
export function reputationRank(clubs: readonly Club[], clubId: ClubId): number {
  const index = clubsByReputation(clubs).findIndex((club) => club.id === clubId);
  if (index < 0) {
    throw new Error(`Клуб ${clubId} отсутствует в лиге`);
  }
  return index + 1;
}

/**
 * Место, которое совет считает нормой для клуба. `lowest` — худшее
 * допустимое место: в дивизионе с вылетом это последнее место над зоной вылета,
 * поэтому скромному клубу ставят задачу сохранить прописку, а не «любое место».
 */
export function targetPlace(clubs: readonly Club[], clubId: ClubId, lowest = clubs.length): number {
  return clampInt(reputationRank(clubs, clubId) + OBJECTIVE_SLACK, 1, lowest);
}

/** Задача выполнена, если место не ниже требуемого. */
export function objectiveMet(targetPlaceValue: number, place: number): boolean {
  return place <= targetPlaceValue;
}
