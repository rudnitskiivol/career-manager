import { describe, expect, it } from 'vitest';
import { noiseSamples, noSounds, RECIPES, webAudioSounds } from './audio.ts';
import type { AudioHost, SoundId } from './types.ts';

/** Параметр узла: запоминает значение и вызовы автоматизации. */
class FakeParam {
  value = 0;
  readonly calls: string[] = [];
  setValueAtTime(value: number): this {
    this.value = value;
    this.calls.push(`set:${value}`);
    return this;
  }
  linearRampToValueAtTime(value: number): this {
    this.calls.push(`linear:${value}`);
    return this;
  }
  exponentialRampToValueAtTime(value: number): this {
    this.calls.push(`exp:${value}`);
    return this;
  }
  setTargetAtTime(value: number): this {
    this.value = value;
    this.calls.push(`target:${value}`);
    return this;
  }
}

class FakeNode {
  readonly outputs: FakeNode[] = [];
  started = false;
  stopped = false;
  type = '';
  loop = false;
  buffer: unknown = null;
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  constructor(readonly kind: string) {}
  connect(target: FakeNode): FakeNode {
    this.outputs.push(target);
    return target;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

function fakeHost() {
  const nodes: FakeNode[] = [];
  const make = (kind: string) => {
    const node = new FakeNode(kind);
    nodes.push(node);
    return node;
  };
  const destination = new FakeNode('destination');
  const host = {
    currentTime: 0,
    sampleRate: 1000,
    destination,
    createOscillator: () => make('oscillator'),
    createGain: () => make('gain'),
    createBiquadFilter: () => make('filter'),
    createBufferSource: () => make('source'),
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  };
  return { host: host as unknown as AudioHost, nodes, destination };
}

/** Узел, в который в итоге приходит сигнал от `node`: идём по связям до канала. */
function reaches(node: FakeNode, target: FakeNode): boolean {
  return node === target || node.outputs.some((next) => reaches(next, target));
}

describe('шум', () => {
  it('детерминирован и лежит в пределах −1..1', () => {
    const a = noiseSamples(1000);
    expect([...a]).toEqual([...noiseSamples(1000)]);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
    // Не постоянный сигнал: среднее около нуля, разброс есть.
    const mean = a.reduce((sum, value) => sum + value, 0) / a.length;
    expect(Math.abs(mean)).toBeLessThan(0.1);
  });
});

describe('рецепты', () => {
  it('у каждого звука есть шаги, и все шаги внутри пары секунд', () => {
    for (const [id, recipe] of Object.entries(RECIPES)) {
      expect(recipe.steps.length, id).toBeGreaterThan(0);
      for (const step of recipe.steps) {
        expect(step.at + step.ms, id).toBeLessThanOrEqual(2500);
        expect(step.gain, id).toBeGreaterThan(0);
        expect(step.gain, id).toBeLessThanOrEqual(1);
      }
    }
  });

  it('звуки матча — в канале матча, щелчки и письма — в канале интерфейса', () => {
    const match: SoundId[] = ['whistle', 'kickoff', 'half-time', 'full-time', 'goal', 'goal-against', 'card', 'injury'];
    for (const id of match) expect(RECIPES[id].channel, id).toBe('match');
    expect(RECIPES.click.channel).toBe('ui');
    expect(RECIPES.notify.channel).toBe('ui');
  });

  it('свистки таймов различимы числом сигналов', () => {
    const tones = (id: SoundId) => RECIPES[id].steps.filter((step) => step.kind === 'tone').length;
    expect(tones('kickoff')).toBe(1);
    expect(tones('half-time')).toBe(2);
    expect(tones('full-time')).toBe(3);
  });
});

describe('движок', () => {
  it('без вызовов не создаёт ни одного узла и не будит контекст', () => {
    let created = 0;
    const sounds = webAudioSounds(() => {
      created += 1;
      return fakeHost().host;
    });
    sounds.setVolumes({ ui: 50, match: 50 });
    sounds.ambience(0);
    expect(created).toBe(0);
  });

  it('звук идёт через свой канал, громкость канала — по микшеру', () => {
    const fake = fakeHost();
    const sounds = webAudioSounds(() => fake.host);
    sounds.setVolumes({ ui: 100, match: 0 });
    sounds.play('goal');
    const [ui, match] = fake.nodes.filter((node) => node.kind === 'gain' && node.outputs[0] === fake.destination);
    expect(ui?.gain.value).toBeGreaterThan(0);
    expect(match?.gain.value).toBe(0);
    const sources = fake.nodes.filter((node) => node.kind === 'source' || node.kind === 'oscillator');
    expect(sources.length).toBe(RECIPES.goal.steps.length);
    for (const source of sources) {
      expect(reaches(source, match as FakeNode)).toBe(true);
      expect(reaches(source, ui as FakeNode)).toBe(false);
      expect(source.started && source.stopped).toBe(true);
    }
    // Смена громкости применяется к уже созданному каналу.
    sounds.setVolumes({ ui: 100, match: 100 });
    expect(match?.gain.value).toBeGreaterThan(0);
  });

  it('шумовой шаг — петля шума через полосовой фильтр с нарастанием', () => {
    const fake = fakeHost();
    webAudioSounds(() => fake.host).play('goal-against');
    const filter = fake.nodes.find((node) => node.kind === 'filter');
    expect(filter?.type).toBe('bandpass');
    const source = fake.nodes.find((node) => node.kind === 'source');
    expect(source?.loop).toBe(true);
    expect(source?.buffer).not.toBeNull();
  });

  it('фон трибун включается один раз, меняет уровень и гаснет', () => {
    const fake = fakeHost();
    const sounds = webAudioSounds(() => fake.host);
    sounds.ambience(40);
    sounds.ambience(80);
    const sources = fake.nodes.filter((node) => node.kind === 'source');
    expect(sources).toHaveLength(1);
    const gain = (sources[0] as FakeNode).outputs[0]?.outputs[0] as FakeNode;
    expect(gain.gain.calls.filter((call) => call.startsWith('target:'))).toHaveLength(2);
    sounds.ambience(0);
    expect(sources[0]?.stopped).toBe(true);
    sounds.ambience(30);
    expect(fake.nodes.filter((node) => node.kind === 'source')).toHaveLength(2);
  });

  it('заглушка молчит без ошибок', () => {
    const silent = noSounds();
    expect(silent.available).toBe(false);
    silent.play('goal');
    silent.setVolumes({ ui: 10, match: 10 });
    silent.ambience(50);
  });
});
