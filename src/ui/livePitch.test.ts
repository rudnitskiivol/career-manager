import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/default.json';
import type { LiveRound } from '@core/index';
import {
  advanceLive,
  createSeason,
  FORMATION_IDS,
  formationById,
  generateLeague,
  liveShots,
  parseLeagueDataset,
  playRound,
  startLiveRound,
} from '@core/index';
import type { Point, Scene } from './livePitch.ts';
import { ballAt, basePoints, GOAL_HALF, PITCH_H, PITCH_W, sceneOf, sideSlots, teamTargets } from './livePitch.ts';

const first = createSeason(generateLeague(parseLeagueDataset(datasetJson), 2026), 2026);
const starts = [first, playRound(first)].map((season) => startLiveRound(season) as LiveRound);

/** Все сцены матча вместе с состоянием до минуты. */
function scenes(start: LiveRound): { live: LiveRound; scene: Scene }[] {
  const list: { live: LiveRound; scene: Scene }[] = [];
  let live = start;
  while (live.match.minute < 90) {
    const played = advanceLive(live);
    list.push({ live, scene: sceneOf(live, played) });
    live = played;
  }
  return list;
}

const inside = (point: Point) => point.x >= 0 && point.x <= PITCH_W && point.y >= 0 && point.y <= PITCH_H;

describe('сцены живого матча', () => {
  it('минута с одним ударом показывает этот удар и того, кто бил', () => {
    for (const start of starts) {
      const all = scenes(start);
      const last = advanceLive(start, 90);
      for (const { live, scene } of all) {
        const shots = liveShots(last).filter((shot) => shot.minute === scene.minute);
        if (shots.length === 0) {
          expect(scene.shot).toBeUndefined();
        } else if (shots.length === 1) {
          expect(scene.shot).toMatchObject({ outcome: shots[0]?.outcome, playerId: shots[0]?.playerId });
          expect(scene.home).toBe(shots[0]?.clubId === start.homeId);
          const slot = sideSlots(live, scene.home)[scene.path[scene.path.length - 1] ?? -1];
          const after = sideSlots(advanceLive(live), scene.home)[scene.path[scene.path.length - 1] ?? -1];
          expect([slot?.player.id, after?.player.id]).toContain(shots[0]?.playerId);
        }
      }
    }
  });

  it('одна и та же минута выглядит одинаково', () => {
    const [start] = starts as [LiveRound];
    expect(scenes(start).map((one) => one.scene)).toEqual(scenes(start).map((one) => one.scene));
  });

  it('гол — в створ, мимо — рядом с воротами, а матч при ×1 длится 1,5–3 минуты', () => {
    for (const start of starts) {
      const all = scenes(start).map((one) => one.scene);
      for (const { shot } of all) {
        if (shot?.outcome === 'goal') {
          expect(Math.abs(shot.to.y - PITCH_H / 2)).toBeLessThan(GOAL_HALF);
        } else if (shot?.outcome === 'wide') {
          expect(Math.abs(shot.to.y - PITCH_H / 2)).toBeGreaterThan(GOAL_HALF);
        }
      }
      const total = all.reduce((sum, scene) => sum + scene.build + scene.hold, 0);
      expect(total).toBeGreaterThan(90_000);
      expect(total).toBeLessThan(180_000);
    }
  });
});

describe('движение на поле', () => {
  const quiet: Scene = { minute: 1, home: true, path: [6, 9], build: 900, hold: 0 };

  it('точки всех формаций остаются на поле при любом мяче', () => {
    for (const id of FORMATION_IDS) {
      const base = basePoints(formationById(id).slots);
      for (const x of [0, 250, 500, 750, PITCH_W]) {
        for (const y of [0, 300, PITCH_H]) {
          for (const home of [true, false]) {
            const targets = teamTargets(base, { x, y }, home, quiet, 0);
            expect(targets).toHaveLength(11);
            expect(targets.every(inside)).toBe(true);
          }
        }
      }
    }
  });

  it('хозяева слева, гости справа, вратари у своих ворот', () => {
    const base = basePoints(formationById('4-3-3').slots);
    const middle = { x: PITCH_W / 2, y: PITCH_H / 2 };
    expect(teamTargets(base, middle, true, quiet, 0)[0]?.x).toBeLessThan(100);
    expect(teamTargets(base, middle, false, quiet, 0)[0]?.x).toBeGreaterThan(PITCH_W - 100);
  });

  it('команда с мячом поднимается за ним', () => {
    const base = basePoints(formationById('4-4-2').slots);
    const mean = (x: number) => {
      const targets = teamTargets(base, { x, y: 300 }, true, quiet, 0);
      return targets.reduce((sum, point) => sum + point.x, 0) / targets.length;
    };
    expect(mean(800)).toBeGreaterThan(mean(300) + 100);
  });

  it('мяч заканчивает удар в точке исхода у ворот соперника', () => {
    const shot = { outcome: 'goal', playerId: 'p', from: { x: 850, y: 300 }, to: { x: 994, y: 310 } } as const;
    const dots = Array.from({ length: 11 }, () => ({ x: 500, y: 300 }));
    const scene: Scene = { ...quiet, path: [3, 6, 10], shot };
    expect(ballAt(scene, 1, dots)).toEqual({ point: { x: 994, y: 310 }, struck: true });
    expect(ballAt({ ...scene, home: false }, 1, dots).point.x).toBe(PITCH_W - 994);
    expect(ballAt(scene, 0.3, dots).struck).toBe(false);
  });
});
