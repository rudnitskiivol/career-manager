import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { numbersValid } from '../model/numbers.ts';
import type { Club, Player } from '../model/types.ts';
import { developPlayer } from '../offseason/progress.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV21 } from '../save/testing.ts';
import { setManagedClub } from '../season/board.ts';
import { advanceDay, playRound } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';
import type { AcademyState, Prospect } from './academy.ts';
import {
  ACADEMY_CAPACITY,
  ACADEMY_MINUTES,
  academyOffseason,
  academyPlayers,
  DAYS_PER_REPORT,
  EMPTY_ACADEMY,
  fireScout,
  hireScout,
  LEAVE_AGE,
  MAX_SCOUTS,
  PROMOTE_AGE,
  promoteProspect,
  rangeWidth,
  releaseProspect,
  REPORT_LIFETIME_DAYS,
  revealReports,
  scoutFee,
  scoutReports,
  sendScout,
  signProspect,
} from './academy.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);
const clubs = fresh.world.clubs;
const own = (state: SeasonState): Club =>
  state.world.clubs.find((club) => club.id === state.managedClubId) as Club;
const nation = own(fresh).squad[0]?.nationality as string;

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) {
    throw new Error(`ожидался успех, получено ${result.error}`);
  }
  return result.value;
}

/** Академия с одним скаутом данного уровня. */
function withScout(experience: number, judgement: number, rngState = 7): AcademyState {
  const club = { ...own(fresh), budget: { ...own(fresh).budget, transfer: 10_000_000 } };
  return unwrap(hireScout(club, EMPTY_ACADEMY, clubs, dataset, nation, experience, judgement, rngState)).academy;
}

function mission(academy: AcademyState, rngState: number, months: 1 | 3 | 6 = 6): AcademyState {
  const scoutId = academy.scouts[0]?.id as string;
  return unwrap(sendScout(academy, clubs, dataset, scoutId, nation, 'any', months, 0, rngState));
}

/** Сезон с академией: состояние академии подставляется напрямую. */
function seasonWith(academy: AcademyState): SeasonState {
  return { ...fresh, academy };
}

/** Дни до `day` с турами по пути. */
function advanceTo(state: SeasonState, day: number): SeasonState {
  let current = state;
  while (current.date < day) {
    const step = advanceDay(current);
    current = step.stop === 'match-day' ? playRound(current) : step.season;
  }
  return current;
}

function reported(academy: AcademyState): AcademyState {
  return revealReports(academy, 10_000).academy;
}

describe('скауты', () => {
  it('найм списывает плату из трансферного бюджета', () => {
    const club = { ...own(fresh), budget: { ...own(fresh).budget, transfer: 1_000_000 } };
    const hired = unwrap(hireScout(club, EMPTY_ACADEMY, clubs, dataset, nation, 3, 2, 1));
    expect(hired.club.budget.transfer).toBe(1_000_000 - scoutFee(3, 2));
    expect(hired.academy.scouts).toHaveLength(1);
    expect(hired.academy.scouts[0]?.name).not.toBe('');
  });

  it('не больше трёх скаутов и не дороже бюджета', () => {
    const poor = { ...own(fresh), budget: { ...own(fresh).budget, transfer: scoutFee(5, 5) - 1 } };
    expect(hireScout(poor, EMPTY_ACADEMY, clubs, dataset, nation, 5, 5, 1)).toEqual({ ok: false, error: 'budget' });
    let club = { ...own(fresh), budget: { ...own(fresh).budget, transfer: 10_000_000 } };
    let academy = EMPTY_ACADEMY;
    for (let index = 0; index < MAX_SCOUTS; index += 1) {
      ({ club, academy } = unwrap(hireScout(club, academy, clubs, dataset, nation, 1, 1, index)));
    }
    expect(hireScout(club, academy, clubs, dataset, nation, 1, 1, 9)).toEqual({ ok: false, error: 'scouts-full' });
  });

  it('скаут на миссии не уходит на вторую, уволенный забирает скрытые находки', () => {
    const sent = mission(withScout(3, 3), 11, 3);
    const scoutId = sent.scouts[0]?.id as string;
    expect(sendScout(sent, clubs, dataset, scoutId, nation, 'attack', 1, 10, 1)).toEqual({ ok: false, error: 'busy' });
    expect(unwrap(sendScout(sent, clubs, dataset, scoutId, nation, 'attack', 1, 3 * DAYS_PER_REPORT, 1)).scouts).toHaveLength(1);
    const fired = unwrap(fireScout(sent, scoutId));
    expect(fired.scouts).toHaveLength(0);
    expect(fired.prospects).toHaveLength(0);
  });
});

describe('миссия', () => {
  it('детерминирована по состоянию PRNG', () => {
    expect(mission(withScout(3, 3), 42)).toEqual(mission(withScout(3, 3), 42));
    expect(mission(withScout(3, 3), 42)).not.toEqual(mission(withScout(3, 3), 43));
  });

  it('находки скрыты до дня отчёта, по одной-две в месяц, в линии миссии', () => {
    const academy = withScout(3, 3);
    const scoutId = academy.scouts[0]?.id as string;
    const sent = unwrap(sendScout(academy, clubs, dataset, scoutId, nation, 'goalkeepers', 3, 0, 5));
    expect(sent.prospects.length).toBeGreaterThanOrEqual(3);
    expect(sent.prospects.length).toBeLessThanOrEqual(6);
    for (const prospect of sent.prospects) {
      expect(prospect.status).toBe('hidden');
      expect(prospect.player.position).toBe('GK');
      expect(prospect.player.nationality).toBe(nation);
      expect([30, 60, 90]).toContain(prospect.reportDay);
    }
  });

  it('калибровка: опытный скаут находит потенциал выше, диапазон всегда содержит истину', () => {
    const found = (experience: number, judgement: number): Prospect[] =>
      Array.from({ length: 40 }, (_, index) => mission(withScout(experience, judgement, index), 1000 + index).prospects).flat();
    const mean = (list: Prospect[]) =>
      Math.trunc(list.reduce((sum, one) => sum + one.player.potential, 0) / list.length);
    const novice = found(1, 1);
    const expert = found(5, 5);
    expect(mean(expert) - mean(novice)).toBeGreaterThanOrEqual(12);
    expect(mean(expert) - mean(novice)).toBeLessThanOrEqual(20);
    for (const [list, judgement] of [[novice, 1], [expert, 5]] as const) {
      for (const one of list) {
        expect(one.potentialLow).toBeLessThanOrEqual(one.player.potential);
        expect(one.potentialHigh).toBeGreaterThanOrEqual(one.player.potential);
        expect(one.potentialHigh - one.potentialLow).toBeLessThanOrEqual(rangeWidth(judgement));
        expect(one.player.potential).toBeGreaterThan(one.player.overall);
        expect(one.player.age).toBeGreaterThanOrEqual(14);
        expect(one.player.age).toBeLessThanOrEqual(16);
      }
    }
    expect(rangeWidth(5)).toBeLessThan(rangeWidth(1));
  });
});

describe('отчёты в шаге дня', () => {
  it('через 30 дней приходит письмо, находки ждут решения 30 дней и уходят', () => {
    const start = seasonWith(mission(withScout(3, 3), 3, 1));
    const shifted: SeasonState = {
      ...start,
      academy: {
        ...start.academy,
        prospects: start.academy.prospects.map((one) => ({ ...one, reportDay: start.date + DAYS_PER_REPORT })),
      },
    };
    const before = advanceTo(shifted, shifted.date + DAYS_PER_REPORT - 1);
    expect(scoutReports(before.academy)).toHaveLength(0);
    const after = advanceTo(before, shifted.date + DAYS_PER_REPORT);
    expect(scoutReports(after.academy).length).toBeGreaterThan(0);
    expect(after.mail.letters.some((letter) => letter.kind === 'scout-report')).toBe(true);
    const gone = advanceTo(after, shifted.date + DAYS_PER_REPORT + REPORT_LIFETIME_DAYS + 1);
    expect(scoutReports(gone.academy)).toHaveLength(0);
  });

  it('академия не сдвигает остальную симуляцию', () => {
    const plain = advanceTo(fresh, fresh.date + 40);
    const scouted = advanceTo(seasonWith(mission(withScout(3, 3), 3, 1)), fresh.date + 40);
    expect(scouted.fixtures).toEqual(plain.fixtures);
    expect(scouted.rngState).toBe(plain.rngState);
  });
});

describe('академия', () => {
  const reports = reported(mission(withScout(5, 5), 77));

  it('подписание из отчёта, предел академии', () => {
    const first = scoutReports(reports)[0] as Prospect;
    const signed = unwrap(signProspect(reports, first.player.id));
    expect(academyPlayers(signed)).toHaveLength(1);
    expect(signProspect(signed, first.player.id)).toEqual({ ok: false, error: 'unknown' });
    const full: AcademyState = {
      ...reports,
      prospects: [
        ...Array.from({ length: ACADEMY_CAPACITY }, (_, index) => ({
          ...first,
          status: 'academy' as const,
          player: { ...first.player, id: `full-${index}` },
        })),
        ...reports.prospects,
      ],
    };
    expect(signProspect(full, first.player.id)).toEqual({ ok: false, error: 'academy-full' });
    expect(unwrap(releaseProspect(signed, first.player.id)).prospects).toHaveLength(reports.prospects.length - 1);
  });

  it('перевод в основу: с 16 лет, контракт, свободный номер', () => {
    const first = scoutReports(reports)[0] as Prospect;
    const signed = unwrap(signProspect(reports, first.player.id));
    const young = { ...signed, prospects: signed.prospects.map((one) => one.player.id === first.player.id ? { ...one, player: { ...one.player, age: PROMOTE_AGE - 1 } } : one) };
    expect(promoteProspect(own(fresh), young, first.player.id, 1)).toEqual({ ok: false, error: 'too-young' });
    const ready = { ...signed, prospects: signed.prospects.map((one) => one.player.id === first.player.id ? { ...one, player: { ...one.player, age: PROMOTE_AGE } } : one) };
    const promoted = unwrap(promoteProspect(own(fresh), ready, first.player.id, 1));
    const player = promoted.club.squad.find((one) => one.id === first.player.id) as Player;
    expect(player.contract.wage).toBeGreaterThan(0);
    expect(player.contract.untilSeason).toBe(3);
    expect(numbersValid(promoted.club)).toBe(true);
    expect(academyPlayers(promoted.academy)).toHaveLength(0);
    const crowded = { ...own(fresh), squad: Array.from({ length: MAX_SQUAD_SIZE }, (_, index) => ({ ...(own(fresh).squad[0] as Player), id: `p${index}` })) };
    expect(promoteProspect(crowded, ready, first.player.id, 1)).toEqual({ ok: false, error: 'squad-full' });
  });

  it('межсезонье: игроки взрослеют, диапазон сужается, в 19 уходят, отчёты сгорают', () => {
    const [a, b] = scoutReports(reports) as [Prospect, Prospect];
    let academy = unwrap(signProspect(reports, a.player.id));
    academy = unwrap(signProspect(academy, b.player.id));
    academy = {
      ...academy,
      prospects: academy.prospects.map((one) =>
        one.player.id === b.player.id ? { ...one, player: { ...one.player, age: LEAVE_AGE - 1 } } : one,
      ),
    };
    let seed = 1;
    const next = academyOffseason(academy, (player) =>
      developPlayer(player, ACADEMY_MINUTES, 'balanced', { nextInt: (lo) => lo, nextUint32: () => seed++, getState: () => seed }),
    );
    expect(next.left.map((player) => player.id)).toEqual([b.player.id]);
    const grown = academyPlayers(next.academy)[0] as Prospect;
    expect(grown.player.age).toBe(a.player.age + 1);
    expect(grown.player.overall).toBeGreaterThanOrEqual(a.player.overall);
    expect(grown.potentialHigh - grown.potentialLow).toBeLessThanOrEqual(Math.trunc((a.potentialHigh - a.potentialLow) / 2));
    expect(grown.potentialLow).toBeLessThanOrEqual(grown.player.potential);
    expect(grown.potentialHigh).toBeGreaterThanOrEqual(grown.player.potential);
    expect(scoutReports(next.academy)).toHaveLength(0);
  });

  it('смена клуба обнуляет академию', () => {
    const state = seasonWith(reports);
    const other = state.world.clubs.find((club) => club.id !== state.managedClubId) as Club;
    expect(setManagedClub(state, other.id).academy).toEqual(EMPTY_ACADEMY);
  });
});

describe('сейв', () => {
  const academy = reported(mission(withScout(4, 2), 9));
  const game = { seed: 2026, clubId: fresh.managedClubId, season: seasonWith(academy) };

  it('академия переживает сохранение', () => {
    expect(parseSave(serializeSave(game)).season.academy).toEqual(academy);
  });

  it('сейв версии 21 получает пустую академию', () => {
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV21(root);
    root.version = 21;
    expect(parseSave(JSON.stringify(root)).season.academy).toEqual(EMPTY_ACADEMY);
  });
});
