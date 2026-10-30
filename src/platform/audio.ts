/**
 * Звук без файлов: каждый звук — рецепт из тонов и шумовых всплесков, движок
 * исполняет его через WebAudio. В сборке нет бинарных ассетов, а рецепты и
 * маршрутизация проверяются тестом на подставном хосте. Контекст создаётся
 * лениво — браузер не даёт запустить звук до первого действия пользователя.
 */
import type { AudioHost, ISounds, SoundChannel, SoundId, SoundVolumes } from './types.ts';

export interface ToneStep {
  readonly kind: 'tone';
  /** Начало от старта звука и длительность, мс. */
  readonly at: number;
  readonly ms: number;
  readonly hz: number;
  /** Конечная частота: тон скользит к ней — так звучит свисток. */
  readonly toHz?: number;
  readonly wave: OscillatorType;
  /** Пиковая громкость 0..1 до громкости канала. */
  readonly gain: number;
}

export interface NoiseStep {
  readonly kind: 'noise';
  readonly at: number;
  readonly ms: number;
  /** Центр полосового фильтра: низкий — гул, средний — голоса трибун. */
  readonly hz: number;
  readonly q: number;
  readonly gain: number;
  /** Нарастание, мс: рёв трибун набирает силу, а не включается щелчком. */
  readonly attack: number;
}

export type SoundStep = ToneStep | NoiseStep;

export interface SoundRecipe {
  readonly channel: SoundChannel;
  readonly steps: readonly SoundStep[];
}

const tone = (at: number, ms: number, hz: number, wave: OscillatorType, gain: number, toHz?: number): ToneStep =>
  toHz === undefined
    ? { kind: 'tone', at, ms, hz, wave, gain }
    : { kind: 'tone', at, ms, hz, wave, gain, toHz };

const noise = (at: number, ms: number, hz: number, q: number, gain: number, attack: number): NoiseStep => ({
  kind: 'noise',
  at,
  ms,
  hz,
  q,
  gain,
  attack,
});

/** Свисток судьи: высокий тон с лёгким скольжением вниз, повторённый `times` раз. */
function whistle(times: number, ms: number): ToneStep[] {
  return Array.from({ length: times }, (_, index) =>
    tone(index * (ms + 90), ms, 2900, 'sine', 0.35, 2650),
  );
}

export const RECIPES: Readonly<Record<SoundId, SoundRecipe>> = {
  click: { channel: 'ui', steps: [tone(0, 40, 520, 'sine', 0.5)] },
  notify: {
    channel: 'ui',
    steps: [tone(0, 80, 740, 'triangle', 0.45), tone(90, 140, 988, 'triangle', 0.45)],
  },
  whistle: { channel: 'match', steps: whistle(1, 220) },
  kickoff: { channel: 'match', steps: whistle(1, 380) },
  'half-time': { channel: 'match', steps: whistle(2, 260) },
  'full-time': { channel: 'match', steps: [...whistle(2, 240), tone(700, 700, 2900, 'sine', 0.35, 2600)] },
  goal: {
    channel: 'match',
    steps: [
      noise(0, 2200, 900, 0.7, 0.9, 250),
      noise(150, 1800, 2200, 1.2, 0.35, 300),
      tone(0, 120, 660, 'triangle', 0.25),
      tone(130, 220, 880, 'triangle', 0.25),
    ],
  },
  'goal-against': {
    channel: 'match',
    steps: [noise(0, 1400, 380, 0.9, 0.55, 120), tone(0, 500, 300, 'sine', 0.12, 180)],
  },
  card: {
    channel: 'match',
    steps: [...whistle(1, 160), noise(180, 900, 520, 1, 0.35, 150)],
  },
  injury: { channel: 'match', steps: [...whistle(2, 140), noise(320, 700, 450, 1, 0.2, 200)] },
};

/** Длина петли шума, с: короче — слышен повтор, длиннее — дольше считается буфер. */
const NOISE_SECONDS = 2;
const MAX_GAIN = 0.25;

/**
 * Белый шум из линейного конгруэнтного генератора: одинаковый от запуска к
 * запуску, без Math.random — звук и тест воспроизводимы.
 */
export function noiseSamples(length: number, seed = 0x2f6b1d): Float32Array {
  const samples = new Float32Array(length);
  let state = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    samples[i] = state / 0x80000000 - 1;
  }
  return samples;
}

/** Заглушка: платформа без WebAudio просто молчит. */
export function noSounds(): ISounds {
  return {
    available: false,
    play: () => undefined,
    setVolumes: () => undefined,
    ambience: () => undefined,
  };
}

interface Engine {
  readonly host: AudioHost;
  readonly channels: Record<SoundChannel, GainNode>;
  readonly noise: AudioBuffer;
  ambience: { readonly source: AudioBufferSourceNode; readonly gain: GainNode } | undefined;
}

const volumeGain = (volume: number) => (Math.min(Math.max(volume, 0), 100) / 100) * MAX_GAIN;

export function webAudioSounds(create: () => AudioHost): ISounds {
  let engine: Engine | undefined;
  let volumes: SoundVolumes = { ui: 80, match: 80 };

  function start(): Engine {
    if (engine !== undefined) {
      return engine;
    }
    const host = create();
    const channel = (volume: number) => {
      const gain = host.createGain();
      gain.gain.value = volumeGain(volume);
      gain.connect(host.destination);
      return gain;
    };
    const length = Math.round(host.sampleRate * NOISE_SECONDS);
    const buffer = host.createBuffer(1, length, host.sampleRate);
    buffer.getChannelData(0).set(noiseSamples(length));
    engine = {
      host,
      channels: { ui: channel(volumes.ui), match: channel(volumes.match) },
      noise: buffer,
      ambience: undefined,
    };
    return engine;
  }

  function playStep(current: Engine, step: SoundStep, base: number, out: AudioNode): void {
    const { host } = current;
    const at = base + step.at / 1000;
    const end = at + step.ms / 1000;
    const gain = host.createGain();
    gain.connect(out);
    if (step.kind === 'tone') {
      const oscillator = host.createOscillator();
      oscillator.type = step.wave;
      oscillator.frequency.setValueAtTime(step.hz, at);
      if (step.toHz !== undefined) {
        oscillator.frequency.linearRampToValueAtTime(step.toHz, end);
      }
      // Спад громкости к нулю: иначе на конце тона слышен щелчок.
      gain.gain.setValueAtTime(step.gain, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain);
      oscillator.start(at);
      oscillator.stop(end);
      return;
    }
    const source = host.createBufferSource();
    source.buffer = current.noise;
    source.loop = true;
    const filter = host.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = step.hz;
    filter.Q.value = step.q;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(step.gain, at + step.attack / 1000);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    source.connect(filter);
    filter.connect(gain);
    source.start(at);
    source.stop(end);
  }

  return {
    available: true,
    play: (id) => {
      const current = start();
      void current.host.resume?.();
      const recipe = RECIPES[id];
      const base = current.host.currentTime;
      for (const step of recipe.steps) {
        playStep(current, step, base, current.channels[recipe.channel]);
      }
    },
    setVolumes: (next) => {
      volumes = next;
      if (engine !== undefined) {
        engine.channels.ui.gain.value = volumeGain(next.ui);
        engine.channels.match.gain.value = volumeGain(next.match);
      }
    },
    ambience: (level) => {
      // Без звука фон не будит контекст: тишина не создаёт ни одного узла.
      if (level <= 0 && engine?.ambience === undefined) {
        return;
      }
      const current = start();
      const { host } = current;
      const now = host.currentTime;
      if (current.ambience === undefined) {
        const source = host.createBufferSource();
        source.buffer = current.noise;
        source.loop = true;
        const filter = host.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 450;
        filter.Q.value = 0.6;
        const gain = host.createGain();
        gain.gain.value = 0.0001;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(current.channels.match);
        source.start(now);
        current.ambience = { source, gain };
      }
      const ambience = current.ambience;
      // Плавный переход к новому уровню: фон дышит, а не прыгает.
      ambience.gain.gain.setTargetAtTime(Math.max((level / 100) * 0.35, 0.0001), now, 0.4);
      if (level <= 0) {
        ambience.source.stop(now + 2);
        current.ambience = undefined;
      }
    },
  };
}
