import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Fixture, Player } from '../model/types.ts';
import type { RoundOutcome } from '../career/trust.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { advanceDay, playRound } from './day.ts';
import type { PressConference } from './press.ts';
import {
  answerConference,
  conferenceOutcome,
  HERO_RATING,
  leaveConference,
  POOR_RATING,
  PRESS_ANSWERS,
  PRESS_EFFECTS,
  PRESS_PLAYER_REST_DAYS,
  PRESS_STREAK,
  PRESS_TOPIC_EFFECTS,
  pressEffect,
  pressWorthy,
} from './press.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, isSeasonFinished, playMatchDay } from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const fresh = createSeason(league, 2026);

const clubOf = (state: SeasonState) =>
  state.world.clubs.find((club) => club.id === state.managedClubId) as Club;
const clamp = (value: number) => Math.min(Math.max(value, 0), 100);

const seasons = new Map<number, SeasonState[]>();
/** Состояния в день прихода каждой конференции сезона. */
function seasonConferences(seed: number): SeasonState[] {
  const known = seasons.get(seed);
  if (known !== undefined) return known;
  const found: SeasonState[] = [];
  let state = createSeason(generateLeague(dataset, seed), seed);
  while (!isSeasonFinished(state)) {
    const next = isMatchDay(state) ? playMatchDay(state) : advanceDay(state).season;
    if (next.conferences.length > 0 && next.conferences.at(-1)?.id !== state.conferences.at(-1)?.id) found.push(next);
    state = next;
  }
  seasons.set(seed, found);
  return found;
}

/** Первый тур, после которого пресса собирается, и день после него. */
function firstConference(): SeasonState {
  let state = fresh;
  for (let round = 0; round < 10; round += 1) {
    state = playRound(state);
    const next = advanceDay(state).season;
    if (next.conferences.length > 0) return next;
  }
  throw new Error('За 10 туров пресса так и не собралась');
}

describe('пресс-конференция', () => {
  it('собирается после разгромов и раз в пять туров', () => {
    expect(pressWorthy(3, 1, 1)).toBe(true);
    expect(pressWorthy(0, 2, 1)).toBe(true);
    expect(pressWorthy(1, 0, 3)).toBe(false);
    expect(pressWorthy(1, 1, 5)).toBe(true);
  });

  it('приходит письмом со сроком на следующий день после матча', () => {
    const state = firstConference();
    const conference = state.conferences[0];
    const letter = state.mail.letters.find((one) => one.offerId === conference?.id);
    expect(letter).toMatchObject({ kind: 'press-conference', fixtureId: conference?.fixtureId });
    expect(letter?.dueDay).toBeGreaterThanOrEqual(state.date);
  });

  it('первый вопрос — о матче, всего их два-три, без повторов темы', () => {
    for (const state of seasonConferences(2026)) {
      const conference = state.conferences.at(-1) as PressConference;
      expect(conference.questions[0]).toEqual({ topic: 'match' });
      expect(conference.questions.length).toBeGreaterThanOrEqual(2);
      expect(conference.questions.length).toBeLessThanOrEqual(3);
      expect(new Set(conference.questions.map((one) => one.topic)).size).toBe(conference.questions.length);
      expect(conference.answers).toEqual([]);
    }
  });

  it('вопросы — о том, что было: герой и удалённый взяты из матча, соперник — ближайший', () => {
    for (const state of [2026, 1, 2].flatMap((seed) => seasonConferences(seed))) {
      const conference = state.conferences.at(-1) as PressConference;
      const fixture = state.fixtures.find((one) => one.id === conference.fixtureId) as Fixture;
      const own = (fixture.ratings ?? []).filter((one) => one.clubId === state.managedClubId);
      for (const question of conference.questions) {
        const rating = own.find((one) => one.playerId === question.playerId)?.rating ?? 0;
        if (question.topic === 'hero') expect(rating).toBeGreaterThanOrEqual(HERO_RATING);
        if (question.topic === 'poor') expect(rating).toBeLessThanOrEqual(POOR_RATING);
        if (question.topic === 'red') {
          expect(fixture.events?.some((event) => event.kind === 'red-card' && event.playerId === question.playerId)).toBe(true);
        }
        if (question.topic === 'wins' || question.topic === 'winless') expect(question.value).toBeGreaterThanOrEqual(PRESS_STREAK);
        if (question.topic === 'next') {
          const next = state.fixtures
            .filter((one) => one.result === undefined && [one.homeId, one.awayId].includes(state.managedClubId))
            .sort((a, b) => a.date - b.date)[0] as Fixture;
          expect([next.homeId, next.awayId]).toContain(question.clubId);
        }
        if (question.playerId !== undefined) {
          expect(question.playerName).toBe(clubOf(state).squad.find((one) => one.id === question.playerId)?.name);
        }
      }
    }
  });

  it('вопросы разнообразны, а об одном игроке не спрашивают подряд', () => {
    const topics = new Set<string>();
    for (const seed of [2026, 1, 2]) {
      const lastAsked = new Map<string, number>();
      for (const state of seasonConferences(seed)) {
        for (const question of state.conferences.at(-1)?.questions ?? []) {
          topics.add(question.topic);
          if (question.playerId === undefined || question.topic === 'red') continue;
          const before = lastAsked.get(question.playerId);
          if (before !== undefined) expect(state.date - before).toBeGreaterThanOrEqual(PRESS_PLAYER_REST_DAYS);
          lastAsked.set(question.playerId, state.date);
        }
      }
    }
    // Калибровка: за три сезона встречается не меньше восьми тем из одиннадцати.
    expect(topics.size, [...topics].join()).toBeGreaterThanOrEqual(8);
  });

  it('ответ действует сразу: состав, игрок вопроса и доверие — по таблице', () => {
    const states = seasonConferences(2026);
    const state = states.find((one) => one.conferences.at(-1)?.questions[1]?.playerId !== undefined) as SeasonState;
    const conference = state.conferences.at(-1) as PressConference;
    const outcome = conferenceOutcome(state, conference) as RoundOutcome;
    for (const answer of PRESS_ANSWERS) {
      let current = state;
      for (const question of conference.questions) {
        const effect = pressEffect(question, outcome, answer);
        const next = answerConference(current, conference.id, answer);
        expect(next.career.trust).toBe(clamp(current.career.trust + effect.trust));
        const before = clubOf(current).squad;
        clubOf(next).squad.forEach((player, index) => {
          const own = player.id === question.playerId ? effect.player : 0;
          expect(player.morale).toBe(clamp((before[index] as Player).morale + effect.morale + own));
        });
        current = next;
      }
      expect(current.conferences.some((one) => one.id === conference.id)).toBe(false);
      expect(current.mail.letters.find((one) => one.offerId === conference.id)?.resolution).toBe(
        answer === 'silent' ? 'rejected' : 'accepted',
      );
    }
    expect(answerConference(state, 'нет-такой', 'praise')).toBe(state);
  });

  it('между вопросами конференция ждёт и переживает сейв', () => {
    const state = seasonConferences(2026).at(-1) as SeasonState;
    const id = state.conferences.at(-1)?.id as string;
    const mid = answerConference(state, id, 'praise');
    expect(mid.conferences.at(-1)?.answers).toEqual(['praise']);
    expect(mid.mail.letters.find((one) => one.offerId === id)?.resolution).toBeUndefined();
    const save = { seed: 2026, clubId: mid.managedClubId, season: mid, dataset };
    expect(parseSave(serializeSave(save)).season).toEqual(mid);
    // Сейв версии 34 вопросов не знал: остаётся вопрос о матче.
    const root = JSON.parse(serializeSave(save)) as {
      version: number;
      game: { season: { conferences: Record<string, unknown>[] } };
    };
    root.version = 34;
    for (const one of root.game.season.conferences) {
      delete one.questions;
      delete one.answers;
    }
    expect(parseSave(canonicalJson(root)).season.conferences.at(-1)).toMatchObject({ questions: [{ topic: 'match' }], answers: [] });
    // Уход посреди разговора: сказанное остаётся, остальное — без комментариев.
    const left = leaveConference(mid, id);
    expect(left.conferences.some((one) => one.id === id)).toBe(false);
    expect(left.career.trust).toBe(mid.career.trust);
    expect(left.mail.letters.find((one) => one.offerId === id)?.resolution).toBe('accepted');
  });

  it('уместность зависит от результата, молчание ничего не меняет', () => {
    const nothing = { morale: 0, trust: 0, player: 0 };
    expect(PRESS_EFFECTS.win.praise.morale).toBeGreaterThan(PRESS_EFFECTS.win.demand.morale);
    expect(PRESS_EFFECTS.loss.demand.morale).toBeGreaterThan(PRESS_EFFECTS.loss.praise.morale);
    for (const outcome of ['win', 'draw', 'loss'] as const) {
      expect(PRESS_EFFECTS[outcome].silent).toEqual(nothing);
    }
  });

  it('у каждого ответа на вопрос об игроке и сезоне есть цена', () => {
    for (const [topic, effects] of Object.entries(PRESS_TOPIC_EFFECTS)) {
      expect(effects.silent, topic).toEqual({ morale: 0, trust: 0, player: 0 });
      for (const answer of ['praise', 'demand'] as const) {
        const parts = Object.values(effects[answer]);
        expect(parts.some((one) => one > 0), `${topic} ${answer}`).toBe(true);
        expect(parts.some((one) => one < 0), `${topic} ${answer}`).toBe(true);
      }
    }
  });
});
