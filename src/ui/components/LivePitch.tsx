/**
 * Поле живого матча сверху: точки команд и мяч. React рисует состав и цвета, а
 * места кадр за кадром ставит `requestAnimationFrame` мимо React — иначе экран
 * перерисовывался бы целиком 60 раз в секунду. Расчёт мест — `ui/livePitch.ts`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { PitchSlot } from '@core/index';
import { inkOn } from '../crest.ts';
import { useI18n } from '../i18n/index.ts';
import type { Point, Scene } from '../livePitch.ts';
import { ballAt, basePoints, GOAL_HALF, PITCH_H, PITCH_W, teamTargets } from '../livePitch.ts';

/** Какую долю пути до цели точка и мяч проходят за кадр 60 Гц. */
const DOT_EASE = 0.075;
const BALL_EASE = 0.22;
const FRAME_MS = 1000 / 60;
/** Вкладка была в фоне — матч не перескакивает, а идёт дальше с того же места. */
const MAX_STEP_MS = 60;

export interface LivePitchProps {
  readonly home: readonly PitchSlot[];
  readonly away: readonly PitchSlot[];
  readonly kits: { readonly home: string; readonly away: string };
  readonly scene: Scene;
  /** `build` — до исхода минуты, `hold` — пауза после удара. */
  readonly phase: 'build' | 'hold';
  /** Меняется — показ минуты начинается сначала. */
  readonly sceneKey: string;
  readonly running: boolean;
  readonly speed: number;
  readonly onPhaseEnd: () => void;
  readonly children?: React.ReactNode;
}

interface Stage {
  readonly dots: { x: number; y: number }[];
  ball: Point;
  elapsed: number;
  clock: number;
}

export function LivePitch(props: LivePitchProps): React.JSX.Element {
  const { home, away, kits, scene, phase, sceneKey, running, speed, onPhaseEnd, children } = props;
  const { t } = useI18n();
  const dotNodes = useRef<(SVGGElement | null)[]>([]);
  const ballNode = useRef<SVGCircleElement>(null);
  const trailNode = useRef<SVGLineElement>(null);
  const stage = useRef<Stage>({ dots: [], ball: { x: PITCH_W / 2, y: PITCH_H / 2 }, elapsed: 0, clock: 0 });
  const shape = (slots: readonly PitchSlot[]) => slots.map((slot) => slot.position).join();
  const homeBase = useMemo(() => basePoints(home.map((slot) => slot.position)), [shape(home)]);
  const awayBase = useMemo(() => basePoints(away.map((slot) => slot.position)), [shape(away)]);
  const duration = phase === 'build' ? scene.build : scene.hold;

  /** Ставит точки и мяч на долю `u` показа; `ease` 1 — сразу на место. */
  const paint = (u: number, ease: number, frames: number) => {
    const now = stage.current;
    const share = (value: number) => (ease === 1 ? 1 : 1 - (1 - value) ** frames);
    const run = scene.shot === undefined ? 0 : Math.min(u * 1.4, 1);
    const targets = [
      ...teamTargets(homeBase, now.ball, true, scene, run),
      ...teamTargets(awayBase, now.ball, false, scene, run),
    ];
    targets.forEach((target, index) => {
      const dot = now.dots[index] ?? { ...target };
      // Точки не замирают на месте, пока мяч далеко.
      const sway = ease === 1 ? 0 : Math.sin(now.clock / 900 + index * 1.7) * 7;
      dot.x += (target.x - dot.x) * share(DOT_EASE);
      dot.y += (target.y + sway - dot.y) * share(DOT_EASE);
      now.dots[index] = dot;
      dotNodes.current[index]?.setAttribute('transform', `translate(${dot.x.toFixed(1)} ${dot.y.toFixed(1)})`);
    });
    const owners = scene.home ? now.dots.slice(0, homeBase.length) : now.dots.slice(homeBase.length);
    const ball = ballAt(scene, u, owners);
    const pull = ball.struck ? 1 : share(BALL_EASE);
    now.ball = {
      x: now.ball.x + (ball.point.x - now.ball.x) * pull,
      y: now.ball.y + (ball.point.y - now.ball.y) * pull,
    };
    ballNode.current?.setAttribute('cx', now.ball.x.toFixed(1));
    ballNode.current?.setAttribute('cy', now.ball.y.toFixed(1));
    const trail = trailNode.current;
    const from = owners[scene.path[scene.path.length - 1] ?? 0];
    trail?.setAttribute('opacity', ball.struck ? '0.6' : '0');
    if (trail !== null && ball.struck && from !== undefined) {
      trail.setAttribute('x1', from.x.toFixed(1));
      trail.setAttribute('y1', from.y.toFixed(1));
      trail.setAttribute('x2', now.ball.x.toFixed(1));
      trail.setAttribute('y2', now.ball.y.toFixed(1));
    }
  };

  // Кадры читают свежие значения через ссылку: цикл не пересоздаётся от каждой отрисовки.
  const latest = useRef({ paint, onPhaseEnd, duration, phase, speed });
  latest.current = { paint, onPhaseEnd, duration, phase, speed };

  // Новая минута — показ с начала; на паузе и при первом показе точки сразу на местах.
  useLayoutEffect(() => {
    stage.current.elapsed = 0;
    if (!running || stage.current.dots.length === 0) {
      paint(phase === 'hold' ? 1 : 0, 1, 1);
    }
  }, [sceneKey, phase]);

  useEffect(() => {
    if (!running) {
      return;
    }
    // «Анимации» выключены: время идёт, но точки переставляются раз за показ, а не плывут.
    const still = document.documentElement.dataset.motion === 'off';
    let frame = 0;
    let before: number | undefined;
    let done = false;
    if (still) {
      latest.current.paint(1, 1, 1);
    }
    const tick = (time: number) => {
      const step = Math.min(time - (before ?? time), MAX_STEP_MS);
      before = time;
      const now = stage.current;
      const { duration: total, speed: rate, phase: part } = latest.current;
      now.elapsed += step * rate;
      now.clock += step;
      const u = total <= 0 ? 1 : Math.min(now.elapsed / total, 1);
      if (!still) {
        latest.current.paint(part === 'hold' ? 1 : u, 0, (step * rate) / FRAME_MS);
      }
      if (u >= 1 && !done) {
        done = true;
        latest.current.onPhaseEnd();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, sceneKey, phase]);

  const dots = (slots: readonly PitchSlot[], color: string, offset: number) =>
    slots.map((slot, index) => (
      <g
        key={`${offset}-${slot.slot}`}
        className="live__dot"
        opacity={slot.outOfPlay ? 0.25 : 1}
        ref={(node) => {
          dotNodes.current[offset + index] = node;
        }}
      >
        <circle r={19} fill={color} stroke={inkOn(color) === '#ffffff' ? '#f3f6f7' : '#14181d'} strokeWidth={2.5} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={16} fontWeight={700} fill={inkOn(color)}>
          {slot.player.number}
        </text>
      </g>
    ));

  return (
    <section className="live__pitch">
      <svg viewBox={`0 0 ${PITCH_W} ${PITCH_H}`} role="img" aria-label={t('live.pitch')}>
        <rect width={PITCH_W} height={PITCH_H} fill="#1d5a3c" />
        {[1, 3, 5, 7, 9].map((index) => (
          <rect key={index} x={index * 100} width={100} height={PITCH_H} fill="#1f6141" />
        ))}
        <g fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth={3}>
          <rect x={10} y={10} width={PITCH_W - 20} height={PITCH_H - 20} />
          <line x1={PITCH_W / 2} y1={10} x2={PITCH_W / 2} y2={PITCH_H - 10} />
          <circle cx={PITCH_W / 2} cy={PITCH_H / 2} r={70} />
          <rect x={10} y={150} width={150} height={300} />
          <rect x={PITCH_W - 160} y={150} width={150} height={300} />
          <rect x={10} y={230} width={50} height={140} />
          <rect x={PITCH_W - 60} y={230} width={50} height={140} />
        </g>
        <g stroke="#ffffff" strokeWidth={8}>
          <line x1={6} x2={6} y1={PITCH_H / 2 - GOAL_HALF} y2={PITCH_H / 2 + GOAL_HALF} />
          <line x1={PITCH_W - 6} x2={PITCH_W - 6} y1={PITCH_H / 2 - GOAL_HALF} y2={PITCH_H / 2 + GOAL_HALF} />
        </g>
        <line ref={trailNode} stroke="#ffffff" strokeWidth={4} strokeDasharray="10 8" opacity={0} />
        <g data-testid="live-home">{dots(home, kits.home, 0)}</g>
        <g data-testid="live-away">{dots(away, kits.away, home.length)}</g>
        <circle ref={ballNode} data-testid="live-ball" className="live__ball" r={8} fill="#ffffff" stroke="#111111" strokeWidth={2.5} />
      </svg>
      {children}
    </section>
  );
}
