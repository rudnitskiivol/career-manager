import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { StopReason } from './day.ts';
import { continueToStop, simToEvent } from './day.ts';
import type { Letter } from './mail.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, playMatchDay } from './season.ts';
import type { StopRules } from './stops.ts';
import { DEFAULT_STOP_RULES, letterStops } from './stops.ts';

const dataset = parseLeagueDataset(datasetJson);

/** Прежнее поведение: встаёт на любом письме с ответом. */
const EVERY: StopRules = { ...DEFAULT_STOP_RULES, matches: 'all', offers: 'all', press: 'all' };
const NOTHING: StopRules = { matches: 'none', offers: 'none', press: 'none', requests: false, injuries: false, window: false };

interface Stop {
  readonly stop: StopReason;
  readonly fresh: readonly Letter[];
  readonly starters: ReadonlySet<string>;
}

/** Сезон одной кнопкой с данными правилами. */
function run(seed: number, rules: StopRules, button: 'event' | 'continue'): { season: SeasonState; stops: Stop[] } {
  let current = createSeason(generateLeague(dataset, seed), seed);
  const stops: Stop[] = [];
  for (;;) {
    if (button === 'continue' && isMatchDay(current)) {
      current = playMatchDay(current);
      continue;
    }
    const step = button === 'event' ? simToEvent(current, rules) : continueToStop(current, rules);
    stops.push({
      stop: step.stop,
      fresh: step.season.mail.letters.slice(current.mail.letters.length),
      starters: new Set(current.world.clubs.find((club) => club.id === current.managedClubId)?.tactics.lineup),
    });
    current = step.season;
    if (step.stop === 'season-end') return { season: current, stops };
  }
}

const reasons = (stops: readonly Stop[]) => new Set(stops.map((one) => one.stop));

describe('правила остановок', () => {
  it('сезон одинаков при любых правилах и любой кнопке', () => {
    const base = run(2026, DEFAULT_STOP_RULES, 'event').season;
    for (const rules of [EVERY, NOTHING]) {
      expect(run(2026, rules, 'event').season).toEqual(base);
      expect(run(2026, rules, 'continue').season).toEqual(base);
    }
  });

  it('по умолчанию предложение по запасному не останавливает, по игроку основы — останавливает', () => {
    const letter = { kind: 'offer-received', dueDay: 10, playerId: 'p1' } as const;
    expect(letterStops(letter, DEFAULT_STOP_RULES, new Set(['p1']))).toBe(true);
    expect(letterStops(letter, DEFAULT_STOP_RULES, new Set(['p2']))).toBe(false);
    expect(letterStops(letter, EVERY, new Set())).toBe(true);
    expect(letterStops(letter, NOTHING, new Set(['p1']))).toBe(false);
  });

  it('предложение работы останавливает всегда, письмо без ответа — никогда', () => {
    expect(letterStops({ kind: 'job-offer', dueDay: 10 }, NOTHING, new Set())).toBe(true);
    expect(letterStops({ kind: 'match-result' }, EVERY, new Set())).toBe(false);
  });

  it('пресса: «Продолжить» — всегда, «До события» — после громких матчей, «только «Продолжить»» — никогда', () => {
    const press = (stops: readonly Stop[]) =>
      stops.some((one) => one.stop === 'mail' && one.fresh.at(-1)?.kind === 'press-conference');
    expect(press(run(2026, DEFAULT_STOP_RULES, 'continue').stops)).toBe(true);
    const calm = { ...DEFAULT_STOP_RULES, offers: 'none', requests: false } as const;
    expect(press(run(2026, { ...calm, press: 'continue' }, 'event').stops)).toBe(false);
    const conferences = (stops: readonly Stop[]) => stops.filter((one) => one.fresh.at(-1)?.kind === 'press-conference').length;
    const all = conferences(run(2026, { ...calm, press: 'all' }, 'event').stops);
    const loud = [1, 2, 3, 4].map((seed) => conferences(run(seed, calm, 'event').stops));
    expect(loud.some((count) => count > 0)).toBe(true);
    for (const count of loud) expect(count).toBeLessThan(all);
    expect(press(run(2026, EVERY, 'event').stops)).toBe(true);
  });

  it('выключенные окно, травмы и письма не останавливают', () => {
    // Горящее обещание, увольнение и конец сезона остаются: их не выключить.
    expect([...reasons(run(2026, NOTHING, 'event').stops)]).toEqual(['season-end']);
    expect([...reasons(run(2026, NOTHING, 'continue').stops)].sort()).toEqual(['match-day', 'season-end']);
  });

  it('«До события» по умолчанию встаёт реже, чем на каждом предложении', () => {
    // Калибровка — сумма остановок за сезон по seed 1–4: 74 (без важных матчей и
    // прессы после громких — 42) против 98 с любым предложением.
    const count = (rules: StopRules) =>
      [1, 2, 3, 4].reduce((sum, seed) => sum + run(seed, rules, 'event').stops.length, 0);
    const calm = count(DEFAULT_STOP_RULES);
    const old = count({ ...DEFAULT_STOP_RULES, offers: 'all' });
    expect(calm).toBeLessThan(old);
    expect(calm).toBeGreaterThanOrEqual(56);
    expect(calm).toBeLessThanOrEqual(92);
  });
});
