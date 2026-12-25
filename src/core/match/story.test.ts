import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import type { RunningMatch } from './minutes.ts';
import { simulateQuickMatch } from './quick.ts';
import { beginMatch, endMatch, matchSideOf, MINUTES_PER_MATCH, playMinute } from './minutes.ts';
import type { StoryMatch } from './story.ts';
import {
  matchPossession,
  matchPressure,
  matchStats,
  matchStory,
  MAX_PRESSURE,
  minuteAttack,
  reportStory,
  runningStory,
} from './story.ts';

const { clubs } = generateLeague(parseLeagueDataset(datasetJson), 2026);

function playRaw(seed: number, minutes = MINUTES_PER_MATCH): RunningMatch {
  const home = clubs[seed % clubs.length] as Club;
  const away = clubs[(seed * 7 + 3) % clubs.length] as Club;
  const match = beginMatch(matchSideOf(home), matchSideOf(away));
  const rng = createRng(seed);
  for (let i = 0; i < minutes; i += 1) playMinute(match, rng);
  return match;
}

const play = (seed: number, minutes?: number): StoryMatch => runningStory(playRaw(seed, minutes));

const seeds = Array.from({ length: 200 }, (_, index) => index + 1).filter(
  (seed) => seed % clubs.length !== (seed * 7 + 3) % clubs.length,
);

describe('рассказ о матче', () => {
  it('удары сходятся с отчётом, голы — с лентой', () => {
    for (const seed of seeds.slice(0, 40)) {
      const match = playRaw(seed);
      const report = endMatch(match);
      const story = matchStory(`m${seed}`, runningStory(match));
      expect(story).toHaveLength(report.homeShots + report.awayShots);
      expect(story.filter((shot) => shot.outcome === 'goal').map((shot) => [shot.minute, shot.playerId])).toEqual(
        report.events.filter((event) => event.kind === 'goal').map((event) => [event.minute, event.playerId]),
      );
    }
  });

  it('итоги матча называют те же цифры, что табло живого матча', () => {
    for (const seed of seeds.slice(0, 20)) {
      const match = playRaw(seed);
      const story = reportStory(match.home.clubId, endMatch(match));
      expect(matchStats('m', story as StoryMatch)).toEqual(matchStats('m', runningStory(match)));
    }
  });

  it('у быстрой симуляции ударов по минутам нет — нет и статистики', () => {
    const [home, away] = clubs as [Club, Club];
    const report = simulateQuickMatch(matchSideOf(home), matchSideOf(away), createRng(1));
    expect(reportStory(home.id, report)).toBeUndefined();
  });

  it('детерминирован, а сыгранное не переписывается следующими минутами', () => {
    for (const seed of seeds.slice(0, 20)) {
      const full = matchStory('m', play(seed));
      expect(matchStory('m', play(seed))).toEqual(full);
      expect(matchStory('m', play(seed, 40))).toEqual(full.filter((shot) => shot.minute <= 40));
    }
  });

  it('в створ летит 30–45% ударов, в штангу — единицы', () => {
    const shots = seeds.flatMap((seed) => matchStory(`m${seed}`, play(seed)));
    const share = (kinds: readonly string[]) =>
      Math.trunc((shots.filter((shot) => kinds.includes(shot.outcome)).length * 100) / shots.length);
    expect(share(['goal', 'saved'])).toBeGreaterThanOrEqual(30);
    expect(share(['goal', 'saved'])).toBeLessThanOrEqual(45);
    expect(share(['post'])).toBeGreaterThanOrEqual(1);
    expect(share(['post'])).toBeLessThanOrEqual(5);
  });

  it('владение правдоподобно с первой минуты и до свистка', () => {
    for (const seed of seeds) {
      for (const minutes of [0, 5, MINUTES_PER_MATCH]) {
        const value = matchPossession(`m${seed}`, play(seed, minutes));
        expect(value).toBeGreaterThan(20);
        expect(value).toBeLessThan(80);
      }
    }
  });

  it('давление — по числу минут, в пределах шкалы и в сторону бьющего', () => {
    for (const seed of seeds.slice(0, 40)) {
      const match = play(seed, 60);
      const pressure = matchPressure(`m${seed}`, match);
      expect(pressure).toHaveLength(60);
      expect(pressure.every((value) => Number.isInteger(value) && Math.abs(value) <= MAX_PRESSURE)).toBe(true);
      for (const shot of match.shots) {
        if (match.shots.filter((one) => one.minute === shot.minute).length === 1) {
          expect(minuteAttack(`m${seed}`, match, shot.minute)).toBe(shot.clubId === match.homeId ? 'home' : 'away');
        }
      }
    }
  });
});
