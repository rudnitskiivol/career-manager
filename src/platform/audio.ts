/**
 * Звук без файлов: короткие тоны считаются на месте через WebAudio, поэтому
 * в сборке нет бинарных ассетов. Контекст создаётся лениво — браузер не даёт
 * запустить звук до первого действия пользователя.
 */
import type { AudioHost, ISounds, SoundId } from './types.ts';

interface Tone {
  /** Частота в герцах и длительность в миллисекундах. */
  readonly hz: number;
  readonly ms: number;
  readonly wave: OscillatorType;
}

const TONES: Readonly<Record<SoundId, readonly Tone[]>> = {
  goal: [
    { hz: 660, ms: 90, wave: 'triangle' },
    { hz: 880, ms: 160, wave: 'triangle' },
  ],
  whistle: [{ hz: 1200, ms: 140, wave: 'sine' }],
  card: [{ hz: 320, ms: 120, wave: 'square' }],
  click: [{ hz: 520, ms: 40, wave: 'sine' }],
};

const PEAK_GAIN = 0.08;

/** Заглушка: платформа без WebAudio просто молчит. */
export function noSounds(): ISounds {
  return { available: false, play: () => undefined };
}

export function webAudioSounds(create: () => AudioHost): ISounds {
  let host: AudioHost | undefined;
  return {
    available: true,
    play: (id) => {
      host ??= create();
      const context = host;
      void context.resume?.();
      let at = context.currentTime;
      for (const tone of TONES[id]) {
        const seconds = tone.ms / 1000;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = tone.wave;
        oscillator.frequency.value = tone.hz;
        // Спад громкости к нулю: иначе на конце тона слышен щелчок.
        gain.gain.setValueAtTime(PEAK_GAIN, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + seconds);
        at += seconds;
      }
    },
  };
}
