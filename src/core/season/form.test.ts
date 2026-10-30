import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Player } from '../model/types.ts';
import { playSeason } from './day.ts';
import { applyMatchForm, FORM_MAX, FORM_MIN, nextForm } from './form.ts';
import { createSeason } from './season.ts';
import { averageRating } from './stats.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const finished = playSeason(createSeason(league, 2026));
const players = (state: typeof finished): Player[] => state.league.clubs.flatMap((club) => club.squad);

describe('nextForm', () => {
  it('средний матч тянет форму к нулю, яркий — вверх, провал — вниз', () => {
    expect(nextForm(0, 65)).toBe(0);
    expect(nextForm(3, 65)).toBe(2);
    expect(nextForm(-3, 65)).toBe(-2);
    expect(nextForm(0, 85)).toBe(2);
    expect(nextForm(0, 45)).toBe(-2);
    expect(nextForm(4, 100)).toBe(FORM_MAX - 1);
    expect(nextForm(FORM_MAX, 100)).toBe(FORM_MAX);
    expect(nextForm(FORM_MIN, 30)).toBe(FORM_MIN);
  });

  it('ноль формы — положительный ноль: иначе сейв не совпадёт с состоянием', () => {
    expect(Object.is(nextForm(0, 62), 0)).toBe(true);
    expect(Object.is(nextForm(-1, 69), 0)).toBe(true);
  });
});

describe('applyMatchForm', () => {
  it('меняет только сыгравших, остальные — те же объекты', () => {
    const [club] = league.clubs;
    const [first, second] = club?.squad ?? [];
    const next = applyMatchForm(league, [
      { playerId: first?.id ?? '', clubId: club?.id ?? '', minutes: 90, goals: 2, assists: 0, rating: 90 },
    ]);
    const squad = next.clubs[0]?.squad ?? [];
    expect(squad[0]?.form).toBe(2);
    expect(squad[1]).toBe(second);
    expect(next.clubs[1]).toBe(league.clubs[1]);
  });
});

describe('форма за сезон', () => {
  it('расходится от нуля в обе стороны и остаётся в пределах', () => {
    const forms = players(finished).map((player) => player.form);
    expect(Math.min(...forms)).toBeLessThan(0);
    expect(Math.max(...forms)).toBeGreaterThan(0);
    for (const form of forms) {
      expect(form).toBeGreaterThanOrEqual(FORM_MIN);
      expect(form).toBeLessThanOrEqual(FORM_MAX);
    }
    // Не всё в одну сторону: средняя форма лиги около нуля.
    const average = forms.reduce((sum, form) => sum + form, 0) / forms.length;
    expect(Math.abs(average)).toBeLessThan(1);
  });

  it('у сыгравших за сезон есть средняя оценка, у лучших она выше 7,0', () => {
    const rated = finished.playerStats.filter((row) => row.ratedMatches > 0);
    expect(rated.length).toBeGreaterThan(300);
    for (const row of rated) {
      expect(row.ratedMatches).toBe(row.matches);
    }
    const averages = rated.map((row) => averageRating(row) as number).sort((a, b) => b - a);
    expect(averages[0]).toBeGreaterThan(70);
  });
});
