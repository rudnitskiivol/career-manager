import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { createSeason, playRound, playSeason } from '../season/season.ts';
import { acceptJob, rejectJob, setManagedClub } from '../season/board.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { clubsByReputation, OBJECTIVE_SLACK, objectiveMet, targetPlace } from './objective.ts';
import { roundTrustDelta, seasonTrustDelta, TRUST_ROUND_MAX, TRUST_SEASON_MAX, withTrust } from './trust.ts';
import type { CareerState } from './types.ts';
import { TRUST_MAX, TRUST_MIN, TRUST_START } from './types.ts';
import {
  boardFires,
  hireAt,
  HIRE_REPUTATION_GAP,
  jobCandidates,
  jobOffers,
  MAX_JOB_OFFERS,
  settleCareer,
  startCareer,
} from './job.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const clubs = league.clubs;
const ranked = clubsByReputation(clubs);
const top = ranked[0] as Club;
const bottom = ranked[ranked.length - 1] as Club;

describe('задача совета', () => {
  it('сильнейший клуб получает место по рангу с запасом', () => {
    expect(targetPlace(clubs, top.id)).toBe(1 + OBJECTIVE_SLACK);
  });

  it('слабейшему клубу хватает последнего места', () => {
    expect(targetPlace(clubs, bottom.id)).toBe(clubs.length);
  });

  it('задача выполнена при месте не ниже требуемого', () => {
    expect(objectiveMet(5, 5)).toBe(true);
    expect(objectiveMet(5, 6)).toBe(false);
  });

  it('клуба вне лиги нет', () => {
    expect(() => targetPlace(clubs, 'нет-такого')).toThrow(/отсутствует в лиге/);
  });
});

describe('доверие', () => {
  it('дельта за тур не выходит за предел', () => {
    for (const outcome of ['win', 'draw', 'loss'] as const) {
      for (const place of [1, 10, 20]) {
        const delta = roundTrustDelta(outcome, place, 10);
        expect(Math.abs(delta)).toBeLessThanOrEqual(TRUST_ROUND_MAX);
      }
    }
  });

  it('победа наверху таблицы прибавляет, поражение внизу отнимает', () => {
    expect(roundTrustDelta('win', 1, 5)).toBeGreaterThan(0);
    expect(roundTrustDelta('loss', 20, 5)).toBeLessThan(0);
  });

  it('дельта за сезон зависит от отклонения и ограничена', () => {
    expect(seasonTrustDelta(1, 5)).toBeGreaterThan(seasonTrustDelta(5, 5));
    expect(seasonTrustDelta(5, 5)).toBeGreaterThan(0);
    expect(seasonTrustDelta(20, 1)).toBe(-TRUST_SEASON_MAX);
    expect(seasonTrustDelta(1, 20)).toBe(TRUST_SEASON_MAX);
  });

  it('доверие зажато в границах шкалы', () => {
    expect(withTrust(TRUST_MAX, 10)).toBe(TRUST_MAX);
    expect(withTrust(TRUST_MIN, -10)).toBe(TRUST_MIN);
  });
});

describe('назначение', () => {
  const career = startCareer(clubs, top.id);

  it('старт карьеры: тренер трудоустроен, задача по клубу', () => {
    expect(career.employed).toBe(true);
    expect(career.trust).toBe(TRUST_START);
    expect(career.objective.targetPlace).toBe(targetPlace(clubs, top.id));
    expect(career.events.map((event) => event.kind)).toEqual(['hired']);
  });

  it('новое назначение сохраняет репутацию и историю', () => {
    const moved = hireAt({ ...career, trust: 5, reputation: 70 }, clubs, bottom.id, 2);
    expect(moved.reputation).toBe(70);
    expect(moved.trust).toBe(TRUST_START);
    expect(moved.objective).toEqual({
      seasonNo: 2,
      clubId: bottom.id,
      targetPlace: targetPlace(clubs, bottom.id),
    });
    expect(moved.events.length).toBe(career.events.length + 1);
  });

  it('совет увольняет только при провале и низком доверии', () => {
    expect(boardFires(0, true)).toBe(false);
    expect(boardFires(TRUST_START, false)).toBe(false);
    expect(boardFires(0, false)).toBe(true);
  });
});

describe('предложения работы', () => {
  const career = startCareer(clubs, bottom.id);

  it('клуб не берёт тренера намного ниже своей репутации', () => {
    const candidates = jobCandidates(clubs, career.reputation, bottom.id);
    expect(candidates.some((club) => club.id === bottom.id)).toBe(false);
    expect(
      candidates.every((club) => club.reputation <= career.reputation + HIRE_REPUTATION_GAP),
    ).toBe(true);
  });

  it('предложений не больше предела и они детерминированы по seed', () => {
    const first = jobOffers(career, clubs, 2, createRng(7), bottom.id);
    const second = jobOffers(career, clubs, 2, createRng(7), bottom.id);
    expect(first.length).toBeLessThanOrEqual(MAX_JOB_OFFERS);
    expect(first).toEqual(second);
    expect(first.map((offer) => offer.id)).toEqual([...new Set(first.map((one) => one.id))]);
  });
});

describe('итоги сезона для совета', () => {
  const career = startCareer(clubs, top.id);

  it('выполненная задача поднимает доверие и ставит задачу на новый сезон', () => {
    const settled = settleCareer(career, clubs, 1, 2, createRng(1));
    expect(settled.employed).toBe(true);
    expect(settled.trust).toBeGreaterThan(TRUST_START);
    expect(settled.objective.seasonNo).toBe(2);
    expect(settled.events.some((event) => event.kind === 'objective-met')).toBe(true);
  });

  it('провал при исчерпанном доверии стоит работы и приносит предложения', () => {
    const low: CareerState = { ...career, trust: 10 };
    const settled = settleCareer(low, clubs, clubs.length, 2, createRng(1));
    expect(settled.employed).toBe(false);
    expect(settled.events.some((event) => event.kind === 'fired')).toBe(true);
    expect(settled.offers.length).toBeGreaterThan(0);
    expect(settled.objective).toEqual(career.objective);
  });

  it('уволенный тренер не получает новых вердиктов', () => {
    const fired: CareerState = { ...career, employed: false };
    expect(settleCareer(fired, clubs, 1, 2, createRng(1))).toBe(fired);
  });
});

describe('карьера в сезоне', () => {
  it('сезон стартует с назначением в управляемый клуб', () => {
    const season = createSeason(league, 2026, top.id);
    expect(season.career.employed).toBe(true);
    expect(season.career.objective.clubId).toBe(top.id);
    expect(season.career.objective.targetPlace).toBe(targetPlace(clubs, top.id));
  });

  it('тур двигает доверие совета', () => {
    const season = createSeason(league, 2026, top.id);
    const after = playRound(season);
    expect(after.career.trust).not.toBe(season.career.trust);
    expect(after.career.trust).toBeLessThanOrEqual(TRUST_MAX);
    expect(after.career.trust).toBeGreaterThanOrEqual(TRUST_MIN);
  });

  it('смена клуба через совет обнуляет доверие и ставит новую задачу', () => {
    const season = playRound(createSeason(league, 2026, top.id));
    const moved = setManagedClub(season, bottom.id);
    expect(moved.managedClubId).toBe(bottom.id);
    expect(moved.career.trust).toBe(TRUST_START);
    expect(moved.career.objective.clubId).toBe(bottom.id);
    expect(moved.transfer.incoming).toEqual([]);
  });

  it('межсезонье выносит вердикт совета и воспроизводимо по seed', () => {
    const finished = playSeason(createSeason(league, 2026, top.id));
    const first = runOffseason(finished, dataset);
    const second = runOffseason(finished, dataset);
    expect(first.career).toEqual(second.career);
    expect(first.career.events.length).toBeGreaterThan(finished.career.events.length);
  });

  it('уволенный тренер принимает предложение и получает задачу нового клуба', () => {
    const finished = playSeason(createSeason(league, 2026, top.id));
    const next = runOffseason({ ...finished, career: { ...finished.career, trust: 5 } }, dataset);
    expect(next.career.employed).toBe(false);
    const offer = next.career.offers[0] as { id: string; clubId: string };
    expect(offer).toBeDefined();
    const hired = acceptJob(next, offer.id);
    expect(hired.career.employed).toBe(true);
    expect(hired.managedClubId).toBe(offer.clubId);
    expect(hired.career.offers).toEqual([]);
  });

  it('отклонённое предложение уходит, остальные остаются', () => {
    const offers = jobOffers(startCareer(clubs, bottom.id), clubs, 2, createRng(7), bottom.id);
    const season = createSeason(league, 2026, bottom.id);
    const first = offers[0] as { id: string };
    const after = rejectJob({ ...season, career: { ...season.career, offers } }, first.id);
    expect(after.career.offers.length).toBe(offers.length - 1);
    expect(after.career.offers.some((one) => one.id === first.id)).toBe(false);
  });
});
