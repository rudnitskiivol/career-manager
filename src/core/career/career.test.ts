import { describe, expect, it } from 'vitest';
import { boardGoals } from './goals.ts';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { createSeason, setManagerStyle } from '../season/season.ts';
import { playRound, playSeason } from '../season/day.ts';
import { acceptJob, rejectJob, setManagedClub } from '../season/board.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { seasonVerdict } from '../season/goals.ts';
import { worldOfLeague } from '../world/world.ts';
import { clubsByReputation, OBJECTIVE_SLACK, objectiveMet, targetPlace } from './objective.ts';
import {
  roundTrustDelta,
  seasonTrustDelta,
  TRUST_JUDGE_ROUND,
  TRUST_OFF_TRACK,
  TRUST_ON_TRACK,
  TRUST_ROUND_MAX,
  TRUST_SEASON_MAX,
  verdictTrust,
  withTrust,
} from './trust.ts';
import type { CareerState } from './types.ts';
import { TRUST_MAX, TRUST_MIN, TRUST_START } from './types.ts';
import {
  DEFAULT_MANAGER,
  MANAGER_AGE_MAX,
  MANAGER_AGE_MIN,
  MANAGER_NAME_DEFAULT,
  MANAGER_NAME_MAX,
  MANAGER_STYLES,
  normalizeManager,
  STYLE_FORMATION,
  STYLE_TRAINING_FOCUS,
} from './manager.ts';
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
const world = worldOfLeague(league);
const ranked = clubsByReputation(clubs);
const top = ranked[0] as Club;
const bottom = ranked[ranked.length - 1] as Club;

describe('тренер', () => {
  it('пустые и неизвестные значения заменяются значениями по умолчанию', () => {
    expect(normalizeManager(undefined)).toEqual(DEFAULT_MANAGER);
    expect(normalizeManager({ name: '   ' }).name).toBe(MANAGER_NAME_DEFAULT);
    const broken = normalizeManager({
      nationality: 'нет-такой',
      avatar: 'нет-такого',
      style: 'нет-такого',
      age: 40.5,
    } as never);
    expect(broken.nationality).toBe(DEFAULT_MANAGER.nationality);
    expect(broken.avatar).toBe(DEFAULT_MANAGER.avatar);
    expect(broken.style).toBe(DEFAULT_MANAGER.style);
    expect(broken.age).toBe(DEFAULT_MANAGER.age);
  });

  it('имя обрезается, возраст зажат в границах', () => {
    expect(normalizeManager({ name: `  ${'я'.repeat(MANAGER_NAME_MAX + 10)}  ` }).name.length).toBe(
      MANAGER_NAME_MAX,
    );
    expect(normalizeManager({ age: 1 }).age).toBe(MANAGER_AGE_MIN);
    expect(normalizeManager({ age: 200 }).age).toBe(MANAGER_AGE_MAX);
  });

  it('стиль задаёт стартовую формацию и акцент тренировок управляемого клуба', () => {
    for (const style of MANAGER_STYLES) {
      const season = createSeason(league, 2026, top.id, 1, { name: 'Иванов', style });
      const club = season.world.clubs.find((one) => one.id === top.id) as Club;
      expect(season.career.manager.style).toBe(style);
      expect(club.tactics.formation).toBe(STYLE_FORMATION[style]);
      expect(club.trainingFocus).toBe(STYLE_TRAINING_FOCUS[style]);
    }
  });

  it('смена стиля по ходу карьеры меняет формацию, тот же стиль ничего не меняет', () => {
    const season = createSeason(league, 2026, top.id, 1, { style: 'balanced' });
    const changed = setManagerStyle(season, 'attacking');
    const club = changed.world.clubs.find((one) => one.id === top.id) as Club;
    expect(changed.career.manager.style).toBe('attacking');
    expect(club.tactics.formation).toBe(STYLE_FORMATION.attacking);
    expect(club.trainingFocus).toBe(STYLE_TRAINING_FOCUS.attacking);
    expect(setManagerStyle(changed, 'attacking')).toBe(changed);
    expect(changed.rngState).toBe(season.rngState);
  });

  it('тренер сохраняется при новом назначении и после межсезонья', () => {
    const season = createSeason(league, 2026, top.id, 1, { name: 'Петров', age: 52 });
    const moved = setManagedClub(season, bottom.id);
    expect(moved.career.manager).toEqual(season.career.manager);
    const finished = playSeason(season);
    expect(runOffseason(finished, dataset).career.manager).toEqual(season.career.manager);
  });
});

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

/** Доверие на начало сезона: итог считается от последнего события карьеры. */
function based(career: CareerState, trust: number): CareerState {
  return { ...career, trust, events: career.events.map((event, index, all) => (index === all.length - 1 ? { ...event, trust } : event)) };
}

describe('доверие', () => {
  const round = TRUST_JUDGE_ROUND;

  it('дельта за тур не выходит за предел', () => {
    for (const trust of [0, 40, 65, 100]) {
      for (const outcome of ['win', 'draw', 'loss'] as const) {
        for (const place of [1, 10, 20]) {
          const delta = roundTrustDelta(trust, 60, outcome, place, 10, round);
          expect(Math.abs(delta)).toBeLessThanOrEqual(TRUST_ROUND_MAX);
        }
      }
    }
  });

  it('первые туры совет не судит', () => {
    expect(roundTrustDelta(60, 60, 'loss', 20, 5, 1)).toBe(0);
    expect(roundTrustDelta(60, 60, 'win', 1, 5, round - 1)).toBe(0);
  });

  it('победа наверху таблицы прибавляет, поражение внизу отнимает', () => {
    expect(roundTrustDelta(60, 60, 'win', 1, 5, round)).toBeGreaterThan(0);
    expect(roundTrustDelta(60, 60, 'loss', 20, 5, round)).toBeLessThan(0);
  });

  it('доверие тянется к уровню по задаче, а не блуждает', () => {
    // Тот же исход по ходу сезона: настроение приходит к уровню и стоит на нём.
    const settle = (place: number, outcome: 'win' | 'draw' | 'loss', base: number) => {
      let trust = base;
      for (let step = 0; step < 38; step += 1) {
        trust = withTrust(trust, roundTrustDelta(trust, base, outcome, place, 10, round));
      }
      return trust;
    };
    expect(settle(5, 'draw', 60)).toBe(TRUST_ON_TRACK);
    expect(settle(15, 'draw', 60)).toBe(TRUST_OFF_TRACK);
    // Победы и поражения качают настроение у уровня, а не уводят к краю шкалы.
    expect(settle(5, 'win', 60)).toBeLessThanOrEqual(TRUST_ON_TRACK + 1);
    expect(settle(15, 'loss', 60)).toBeGreaterThanOrEqual(TRUST_OFF_TRACK - 1);
    // Довольный совет не остывает, пока всё по плану; предупреждённый не прощает, пока клуб отстаёт.
    expect(settle(5, 'draw', 90)).toBe(90);
    expect(settle(15, 'draw', 25)).toBe(25);
    // Предупреждённый тренер, идущий по задаче, возвращает доверие.
    expect(settle(5, 'draw', 25)).toBe(TRUST_ON_TRACK);
  });

  it('выполненная задача оставляет совет довольным', () => {
    expect(verdictTrust(25, 10, true)).toBe(TRUST_START);
    expect(verdictTrust(70, 10, true)).toBe(80);
    expect(verdictTrust(25, -10, false)).toBe(15);
    // Провал хотя бы в еврокубке доверия не прибавляет, даже при хорошем месте.
    expect(verdictTrust(60, 17, false)).toBe(60);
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
  const career = startCareer(world, top.id);

  it('старт карьеры: тренер трудоустроен, задача по клубу', () => {
    expect(career.employed).toBe(true);
    expect(career.trust).toBe(TRUST_START);
    expect(career.objective.targetPlace).toBe(targetPlace(clubs, top.id));
    expect(career.events.map((event) => event.kind)).toEqual(['hired']);
  });

  it('новое назначение сохраняет репутацию и историю', () => {
    const moved = hireAt({ ...career, trust: 5, reputation: 70 }, world, bottom.id, 2);
    expect(moved.reputation).toBe(70);
    expect(moved.trust).toBe(TRUST_START);
    expect(moved.objective).toEqual({
      seasonNo: 2,
      clubId: bottom.id,
      targetPlace: targetPlace(clubs, bottom.id),
      goals: boardGoals(world, bottom.id, 2),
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
  const career = startCareer(world, bottom.id);

  it('клуб не берёт тренера намного ниже своей репутации', () => {
    const candidates = jobCandidates(clubs, career.reputation, bottom.id);
    expect(candidates.some((club) => club.id === bottom.id)).toBe(false);
    expect(
      candidates.every((club) => club.reputation <= career.reputation + HIRE_REPUTATION_GAP),
    ).toBe(true);
  });

  it('предложений не больше предела и они детерминированы по seed', () => {
    const first = jobOffers(career, world, 2, createRng(7), bottom.id);
    const second = jobOffers(career, world, 2, createRng(7), bottom.id);
    expect(first.length).toBeLessThanOrEqual(MAX_JOB_OFFERS);
    expect(first).toEqual(second);
    expect(first.map((offer) => offer.id)).toEqual([...new Set(first.map((one) => one.id))]);
  });
});

describe('итоги сезона для совета', () => {
  const career = startCareer(world, top.id);

  it('выполненная задача поднимает доверие и ставит задачу на новый сезон', () => {
    const settled = settleCareer(career, world, 1, 2, createRng(1));
    expect(settled.employed).toBe(true);
    expect(settled.trust).toBeGreaterThan(TRUST_START);
    expect(settled.objective.seasonNo).toBe(2);
    expect(settled.events.some((event) => event.kind === 'objective-met')).toBe(true);
  });

  it('провал при исчерпанном доверии стоит работы и приносит предложения', () => {
    const low: CareerState = { ...career, trust: 10 };
    const settled = settleCareer(low, world, clubs.length, 2, createRng(1));
    expect(settled.employed).toBe(false);
    expect(settled.events.some((event) => event.kind === 'fired')).toBe(true);
    expect(settled.offers.length).toBeGreaterThan(0);
    expect(settled.objective).toEqual(career.objective);
  });

  it('уволенный тренер не получает новых вердиктов', () => {
    const fired: CareerState = { ...career, employed: false };
    expect(settleCareer(fired, world, 1, 2, createRng(1))).toBe(fired);
  });
});

describe('карьера в сезоне', () => {
  it('сезон стартует с назначением в управляемый клуб', () => {
    const season = createSeason(league, 2026, top.id);
    expect(season.career.employed).toBe(true);
    expect(season.career.objective.clubId).toBe(top.id);
    expect(season.career.objective.targetPlace).toBe(targetPlace(clubs, top.id));
  });

  it('тур двигает доверие совета, но не в первые туры', () => {
    let season = createSeason(league, 2026, top.id);
    while (season.nextRound < TRUST_JUDGE_ROUND) {
      season = playRound(season);
      expect(season.career.trust).toBe(TRUST_START);
    }
    const trail: number[] = [];
    for (let round = 0; round < 6; round += 1) {
      season = playRound(season);
      trail.push(season.career.trust);
    }
    expect(trail.some((trust) => trust !== TRUST_START)).toBe(true);
    for (const trust of trail) {
      expect(trust).toBeLessThanOrEqual(TRUST_MAX);
      expect(trust).toBeGreaterThanOrEqual(TRUST_MIN);
    }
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

  it('разбор сезона показывает то же решение совета, что исполнит межсезонье', () => {
    const finished = playSeason(createSeason(league, 2026, top.id));
    const cases = [
      finished,
      // Провал при низком доверии: вердикт обязан предсказать увольнение.
      { ...finished, career: { ...based(finished.career, 5), objective: { ...finished.career.objective, targetPlace: 0 } } },
      // Провал без увольнения: предупреждение.
      { ...finished, career: { ...based(finished.career, 40), objective: { ...finished.career.objective, targetPlace: 0 } } },
    ];
    for (const state of cases) {
      const verdict = seasonVerdict(state);
      const next = runOffseason(state, dataset);
      const added = next.career.events.slice(state.career.events.length).map((event) => event.kind);
      expect(next.career.trust).toBe(verdict.trust);
      expect(next.career.employed).toBe(!verdict.fired);
      expect(added).toContain(verdict.met ? 'objective-met' : 'objective-failed');
      expect(added.includes('fired')).toBe(verdict.fired);
      expect(added.includes('warned')).toBe(verdict.warned);
    }
    expect(seasonVerdict(cases[1] as typeof finished).fired).toBe(true);
    expect(seasonVerdict(cases[2] as typeof finished).met).toBe(false);
  });

  it('уволенный тренер принимает предложение и получает задачу нового клуба', () => {
    const finished = playSeason(createSeason(league, 2026, top.id));
    // Задача заведомо невыполнима: увольнение не зависит от того, как лёг сезон.
    const doomed = {
      ...based(finished.career, 5),
      objective: { ...finished.career.objective, targetPlace: 0 },
    };
    const next = runOffseason({ ...finished, career: doomed }, dataset);
    expect(next.career.employed).toBe(false);
    const offer = next.career.offers[0] as { id: string; clubId: string };
    expect(offer).toBeDefined();
    const hired = acceptJob(next, offer.id);
    expect(hired.career.employed).toBe(true);
    expect(hired.managedClubId).toBe(offer.clubId);
    expect(hired.career.offers).toEqual([]);
  });

  it('отклонённое предложение уходит, остальные остаются', () => {
    const offers = jobOffers(startCareer(world, bottom.id), world, 2, createRng(7), bottom.id);
    const season = createSeason(league, 2026, bottom.id);
    const first = offers[0] as { id: string };
    const after = rejectJob({ ...season, career: { ...season.career, offers } }, first.id);
    expect(after.career.offers.length).toBe(offers.length - 1);
    expect(after.career.offers.some((one) => one.id === first.id)).toBe(false);
  });
});
