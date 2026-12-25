/**
 * Поле живого матча: где стоят точки и мяч в каждый момент минуты. Только показ —
 * что случилось на минуте, уже посчитало ядро, а пасы и бег до удара выводятся из
 * ключа матча, поэтому одна и та же минута всегда выглядит одинаково.
 *
 * Координаты: 1000×600, хозяева слева и атакуют вправо весь матч, как в табло.
 */
import type { LiveRound, PitchSlot, Position, ShotOutcome } from '@core/index';
import { createRng, liveOpponentSlots, liveShots, liveSlots, minuteAttack, seedFromString } from '@core/index';
import { slotPoints } from './pitch.ts';

export const PITCH_W = 1000;
export const PITCH_H = 600;
/** Половина ворот по высоте поля. */
export const GOAL_HALF = 38;
const MID_Y = PITCH_H / 2;
const EDGE = 30;

/** Обычная минута пролетает; удар видно от паса до ворот, гол — ещё и с паузой после. */
export const QUIET_MS = 900;
export const SHOT_MS = 1950;
export const GOAL_MS = 2600;
const SHOT_HOLD_MS = 900;
const GOAL_HOLD_MS = 1800;

/** Доля показа удара, после которой мяч летит в ворота. */
const STRIKE_AT = 0.82;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Одна минута на поле: кто владеет, через кого идёт мяч и чем всё кончилось. */
export interface Scene {
  readonly minute: number;
  /** Мяч у хозяев. */
  readonly home: boolean;
  /** Слоты, через которые идёт мяч; при ударе последний — бьющий. */
  readonly path: readonly number[];
  readonly shot?: { readonly outcome: ShotOutcome; readonly playerId: string; readonly from: Point; readonly to: Point };
  /** Показ до исхода и пауза после него, мс при скорости ×1. */
  readonly build: number;
  readonly hold: number;
}

/** Точки, в которых мяч заканчивает удар; хозяева бьют вправо. */
function shotEnd(outcome: ShotOutcome, from: Point, up: boolean, spread: number): Point {
  const side = up ? -1 : 1;
  switch (outcome) {
    case 'goal':
      return { x: 994, y: MID_Y + side * spread };
    case 'saved':
      return { x: 962, y: MID_Y + side * spread };
    case 'post':
      return { x: 990, y: MID_Y + side * GOAL_HALF };
    case 'wide':
      return { x: 996, y: MID_Y + side * (GOAL_HALF + 25 + spread) };
    case 'blocked':
      return { x: from.x + 45, y: from.y + side * 12 };
  }
}

/** Слоты хозяев или гостей: ядро отдаёт их как «свои» и «соперника». */
export function sideSlots(live: LiveRound, home: boolean): PitchSlot[] {
  return home === live.managedHome ? liveSlots(live) : liveOpponentSlots(live);
}

/**
 * Сцена следующей минуты: `before` — матч сейчас, `played` — он же с этой
 * минутой. Бьющий ищется в обоих: он мог и выйти на той же минуте, и уйти.
 */
export function sceneOf(before: LiveRound, played: LiveRound): Scene {
  const minute = played.match.minute;
  const home = minuteAttack(played.fixtureId, played.match, minute) === 'home';
  const clubId = home ? played.homeId : played.awayId;
  const slots = sideSlots(before, home);
  const rng = createRng(seedFromString(`${played.fixtureId}:scene:${minute}`));
  const passer = () => rng.nextInt(1, Math.max(slots.length - 1, 1));
  const shot = liveShots(played).find((one) => one.minute === minute && one.clubId === clubId);
  if (shot === undefined) {
    return { minute, home, path: [passer(), passer()], build: QUIET_MS, hold: 0 };
  }
  const slotOf = (list: readonly PitchSlot[]) => list.findIndex((slot) => slot.player.id === shot.playerId);
  const found = Math.max(slotOf(sideSlots(played, home)), slotOf(slots));
  const shooter = found >= 0 ? found : slots.length - 1;
  const from: Point = { x: rng.nextInt(800, 890), y: MID_Y + rng.nextInt(-75, 75) };
  const to = shotEnd(shot.outcome, from, rng.nextInt(0, 1) === 0, rng.nextInt(4, 26));
  const goal = shot.outcome === 'goal';
  return {
    minute,
    home,
    path: [passer(), passer(), shooter],
    shot: { outcome: shot.outcome, playerId: shot.playerId, from, to },
    build: goal ? GOAL_MS : SHOT_MS,
    hold: goal ? GOAL_HOLD_MS : SHOT_HOLD_MS,
  };
}

/** Место слота в своей системе: x — от своих ворот, y — поперёк поля. */
export function basePoints(positions: readonly Position[]): Point[] {
  return slotPoints(positions).map((point) => ({
    x: ((100 - point.y) * PITCH_W) / 200,
    y: (point.x * PITCH_H) / 100,
  }));
}

/** Из системы команды на экран и обратно: гости повёрнуты на 180°. */
export function toScreen(point: Point, home: boolean): Point {
  return home ? point : { x: PITCH_W - point.x, y: PITCH_H - point.y };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Куда тянется команда при этом положении мяча: владеющая поднимается за ним,
 * другая сжимается к своим воротам. `run` 0..1 — рывок бьющего к точке удара.
 */
export function teamTargets(base: readonly Point[], ball: Point, home: boolean, scene: Scene, run: number): Point[] {
  const own = toScreen(ball, home);
  const attacking = scene.home === home;
  const shooter = attacking && scene.shot !== undefined ? scene.path[scene.path.length - 1] : undefined;
  return base.map((point, index) => {
    let x: number;
    let y = point.y + (own.y - MID_Y) * 0.14;
    if (index === 0) {
      x = 48 + (own.x > 600 ? 26 : 0);
      y = MID_Y + (own.y - MID_Y) * 0.12;
    } else if (attacking) {
      x = point.x * 1.05 + Math.max(-60, (own.x - 300) * 0.6 * (point.x < 200 ? 0.75 : 1));
    } else {
      x = point.x * (0.62 + own.x * 0.0009) + Math.max(0, own.x - 300) * 0.22;
      // Защитники держатся ближе к центру: иначе точки крайних закрывают друг друга.
      y = MID_Y + (y - MID_Y) * 0.8;
    }
    if (index === shooter && scene.shot !== undefined) {
      x += (scene.shot.from.x - x) * run;
      y += (scene.shot.from.y - y) * run;
    }
    return toScreen({ x: clamp(x, EDGE, PITCH_W - EDGE), y: clamp(y, EDGE, PITCH_H - EDGE) }, home);
  });
}

export interface BallState {
  readonly point: Point;
  /** Мяч летит с удара: рисуется след от бьющего. */
  readonly struck: boolean;
}

/** Мяч в доле `u` 0..1 показа минуты; `dots` — нынешние места владеющей команды на экране. */
export function ballAt(scene: Scene, u: number, dots: readonly Point[]): BallState {
  const spot = (index: number): Point => dots[scene.path[Math.max(index, 0)] ?? 0] ?? { x: PITCH_W / 2, y: MID_Y };
  const last = scene.path.length - 1;
  if (scene.shot !== undefined && u >= STRIKE_AT) {
    const from = spot(last);
    const to = toScreen(scene.shot.to, scene.home);
    const part = Math.min((u - STRIKE_AT) / (1 - STRIKE_AT), 1);
    return { point: { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, struck: true };
  }
  const reach = scene.shot === undefined ? 1 : STRIKE_AT;
  const step = Math.min(u / reach, 0.999) * scene.path.length;
  const index = Math.floor(step);
  const from = spot(index - 1);
  const to = spot(index);
  // Полшага мяч летит, полшага он у игрока.
  const part = Math.min((step - index) * 2, 1);
  const lead = scene.home ? 22 : -22;
  return { point: { x: from.x + (to.x - from.x) * part + lead, y: from.y + (to.y - from.y) * part }, struck: false };
}
