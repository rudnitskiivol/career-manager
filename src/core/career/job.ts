/**
 * Увольнение и трудоустройство. Решение совета принимается по итогам сезона:
 * проваленная задача при исчерпанном доверии стоит работы. Предложения других
 * клубов выбираются PRNG, поэтому карьера воспроизводима по одному seed.
 */
import { boardGoals, goalsTrust } from './goals.ts';
import type { Club, ClubId, World } from '../model/types.ts';
import { clubPrestige, divisionOf, peersOf } from '../world/world.ts';
import type { DivisionMoveKind } from '../offseason/summary.ts';
import { clampInt } from '../model/rating.ts';
import type { Rng } from '../random/rng.ts';
import { shuffle } from '../random/rng.ts';
import type { Manager } from './manager.ts';
import { normalizeManager } from './manager.ts';
import { objectiveMet, targetPlace } from './objective.ts';
import { seasonBaseTrust, seasonTrustDelta, TRUST_EUROPE, verdictTrust } from './trust.ts';
import type { CareerEvent, CareerState, JobOffer } from './types.ts';
import {
  jobOfferId,
  MANAGER_REPUTATION_START,
  TRUST_FIRE,
  TRUST_START,
  TRUST_WARNING,
} from './types.ts';

/** На сколько репутация клуба может превышать репутацию тренера при найме. */
export const HIRE_REPUTATION_GAP = 10;
/** Сколько предложений работы приходит за раз. */
export const MAX_JOB_OFFERS = 3;
/** Предел движения репутации тренера за сезон. */
export const REPUTATION_STEP = 2;
/** Насколько нужно превзойти задачу, чтобы тренера начали переманивать. */
export const POACH_GAP = 3;

/** Задача совета клуба: место в его дивизионе, не ниже зоны вылета. */
export function divisionTarget(world: World, clubId: ClubId): number {
  const division = divisionOf(world, clubId);
  return targetPlace(peersOf(world, clubId), clubId, division.clubIds.length - division.relegate);
}

/** Сдвиг репутации тренера за переход клуба между дивизионами. */
export const MOVE_MANAGER_REPUTATION: Readonly<Record<DivisionMoveKind, number>> = {
  promoted: 2,
  playoff: 2,
  relegated: -2,
};

/** Назначение в клуб: доверие обнуляется до стартового, репутация сохраняется. */
export function hireAt(
  career: CareerState,
  world: World,
  clubId: ClubId,
  seasonNo: number,
): CareerState {
  const trust = TRUST_START;
  const event: CareerEvent = { seasonNo, kind: 'hired', clubId, trust };
  return {
    manager: career.manager,
    employed: true,
    trust,
    reputation: career.reputation,
    objective: { seasonNo, clubId, targetPlace: divisionTarget(world, clubId), goals: boardGoals(world, clubId, seasonNo) },
    events: [...career.events, event],
    offers: [],
    nextJobNo: career.nextJobNo,
  };
}

/** Начало карьеры: истории и предложений ещё нет. */
export function startCareer(
  world: World,
  clubId: ClubId,
  seasonNo = 1,
  manager?: Partial<Manager>,
): CareerState {
  const empty: CareerState = {
    manager: normalizeManager(manager),
    employed: false,
    trust: TRUST_START,
    reputation: MANAGER_REPUTATION_START,
    objective: { seasonNo, clubId, targetPlace: peersOf(world, clubId).length },
    events: [],
    offers: [],
    nextJobNo: 1,
  };
  return hireAt(empty, world, clubId, seasonNo);
}

/** Совет увольняет, если задача провалена и доверие ниже границы. */
export function boardFires(trust: number, met: boolean): boolean {
  return !met && trust < TRUST_FIRE;
}

/**
 * Клубы, готовые взять тренера: вес клуба не слишком высок для него.
 * `minReputation` отсекает клубы не лучше текущего при переманивании. Вес —
 * репутация клуба, а в мире из нескольких стран — с поправкой на силу страны.
 */
export function jobCandidates(
  clubs: readonly Club[],
  reputation: number,
  excludeClubId: ClubId,
  minReputation = 0,
  weight: (club: Club) => number = (club) => club.reputation,
): Club[] {
  return clubs.filter(
    (club) =>
      club.id !== excludeClubId &&
      weight(club) > minReputation &&
      weight(club) <= reputation + HIRE_REPUTATION_GAP,
  );
}

/** Предложения работы: до MAX_JOB_OFFERS клубов, порядок по репутации. */
export function jobOffers(
  career: CareerState,
  world: World,
  seasonNo: number,
  rng: Rng,
  excludeClubId: ClubId,
  minReputation = 0,
): JobOffer[] {
  const prestige = new Map(world.clubs.map((club) => [club.id, clubPrestige(world, club.id)]));
  const candidates = jobCandidates(world.clubs, career.reputation, excludeClubId, minReputation, (club) =>
    prestige.get(club.id) as number,
  );
  const chosen = shuffle(rng, candidates).slice(0, MAX_JOB_OFFERS);
  chosen.sort((a, b) => (a.reputation === b.reputation ? (a.name < b.name ? -1 : 1) : b.reputation - a.reputation));
  return chosen.map((club, index) => ({
    id: jobOfferId(career.nextJobNo + index),
    clubId: club.id,
    seasonNo,
    targetPlace: divisionTarget(world, club.id),
  }));
}

/** Решение совета по сезону: до межсезонья его показывает разбор сезона, в межсезонье — исполняет `settleCareer`. */
export interface CareerVerdict {
  /** Сезонная задача выполнена (место и еврокубок). */
  readonly met: boolean;
  /** Доверие после оценки сезона. */
  readonly trust: number;
  readonly fired: boolean;
  /** Совет предупредил: не уволил, но доверие ниже границы тревоги. */
  readonly warned: boolean;
}

export function careerVerdict(
  career: CareerState,
  place: number,
  europeMet?: boolean,
  goalsMet: readonly boolean[] = [],
): CareerVerdict {
  const objective = career.objective;
  // Задача в еврокубке — часть сезонной: провал в ней проваливает и сезон.
  const met = objectiveMet(objective.targetPlace, place) && europeMet !== false;
  const trust = verdictTrust(
    seasonBaseTrust(career),
    seasonTrustDelta(place, objective.targetPlace) +
      (europeMet === undefined ? 0 : europeMet ? TRUST_EUROPE : -TRUST_EUROPE) +
      // Дополнительные задачи двигают доверие сверх оценки за место.
      goalsTrust(objective.goals ?? [], goalsMet),
    met,
  );
  const fired = boardFires(trust, met);
  // Одно решение совета: выполнил задачу — доволен, без предупреждения.
  return { met, trust, fired, warned: !fired && !met && trust < TRUST_WARNING };
}

/**
 * Итог сезона для совета: доверие, репутация тренера, увольнение или новая задача.
 * `world` — мир уже после межсезонья: задача нового сезона считается по
 * обновлённой репутации и новому дивизиону клуба. У уволенного тренера задача не меняется:
 * последняя остаётся в состоянии до нового назначения.
 */
export function settleCareer(
  career: CareerState,
  world: World,
  place: number,
  seasonNo: number,
  rng: Rng,
  move?: DivisionMoveKind,
  europeMet?: boolean,
  goalsMet: readonly boolean[] = [],
): CareerState {
  if (!career.employed) {
    return career;
  }
  const objective = career.objective;
  const { met, trust, fired, warned } = careerVerdict(career, place, europeMet, goalsMet);
  const gap = objective.targetPlace - place;
  // Повышение и вылет говорят о тренере больше, чем место в таблице.
  const reputation = clampInt(
    career.reputation +
      clampInt(gap, -REPUTATION_STEP, REPUTATION_STEP) +
      (move === undefined ? 0 : MOVE_MANAGER_REPUTATION[move]),
    1,
    100,
  );
  const mark = (kind: CareerEvent['kind']): CareerEvent => ({
    seasonNo: objective.seasonNo,
    kind,
    clubId: objective.clubId,
    trust,
  });
  const own = world.clubs.find((club) => club.id === objective.clubId);
  const events: CareerEvent[] = [...career.events, mark(met ? 'objective-met' : 'objective-failed')];
  if (fired) {
    events.push(mark('fired'));
  } else if (warned) {
    events.push(mark('warned'));
  }
  const settled: CareerState = { ...career, trust, reputation, events };
  let offers: readonly JobOffer[] = [];
  if (fired) {
    offers = jobOffers(settled, world, seasonNo, rng, objective.clubId);
  } else if (gap >= POACH_GAP && own !== undefined) {
    // Переманивают только клубы сильнее нынешнего: иначе предложение бессмысленно.
    offers = jobOffers(settled, world, seasonNo, rng, objective.clubId, clubPrestige(world, own.id));
  }
  return {
    ...settled,
    employed: !fired,
    objective: fired
      ? objective
      : {
          seasonNo,
          clubId: objective.clubId,
          targetPlace: divisionTarget(world, objective.clubId),
          goals: boardGoals(world, objective.clubId, seasonNo),
        },
    offers,
    nextJobNo: career.nextJobNo + offers.length,
  };
}
