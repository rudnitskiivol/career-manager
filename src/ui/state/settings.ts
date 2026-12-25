/**
 * Настройки интерфейса: тема, фон, акцент, звук, анимации. Хранятся в платформенном
 * слое; тема, фон и акцент применяются атрибутами data-theme, data-bg и data-accent
 * на корне документа — цвета живут в токенах. Акцент «цвета клуба» считается в
 * ui/accent.ts и ставится переменными из App: он зависит от клуба карьеры.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { StopRules } from '@core/index';
import { DEFAULT_STOP_RULES, MATCH_STOPS, OFFER_STOPS, PRESS_STOPS } from '@core/index';
import { platform } from '@platform/index';
import type { TempoId } from './tempo.ts';
import { TEMPOS } from './tempo.ts';
import { t } from '../i18n/index.ts';

export const THEMES = ['dark', 'light', 'contrast'] as const;

export type ThemeId = (typeof THEMES)[number];

export function themeTitle(theme: ThemeId): string {
  return t(`settings.theme.${theme}`);
}

/** Фон под панелями: ровный по умолчанию, полосы газона и мягкая подсветка акцентом — по желанию. */
export const BACKGROUNDS = ['flat', 'stripes', 'glow'] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number];

export function backgroundTitle(background: BackgroundId): string {
  return t(`settings.background.${background}`);
}

/**
 * Цвет акцента: кнопки, выбор, активная вкладка. Оттенки подобраны вне жёлтого,
 * оранжевого и красного — те заняты рейтингами, сроками и поражениями.
 */
export const ACCENTS = ['mint', 'sky', 'lilac', 'rose', 'club'] as const;

export type AccentId = (typeof ACCENTS)[number];

export function accentTitle(accent: AccentId): string {
  return t(`settings.accent.${accent}`);
}

export interface Settings {
  readonly theme: ThemeId;
  readonly background: BackgroundId;
  readonly accent: AccentId;
  readonly sound: boolean;
  /** Громкость каналов микшера 0..100: щелчки интерфейса и звуки матча. */
  readonly uiVolume: number;
  readonly matchVolume: number;
  readonly motion: boolean;
  /** Темп симуляции: как быстро идут дни, матч и сезон. */
  readonly tempo: TempoId;
  /** На чём встают «Продолжить» и «До события». */
  readonly stops: StopRules;
  /** Подсказка первого запуска уже прочитана. */
  readonly onboarded: boolean;
}

export interface SettingsApi extends Settings {
  readonly setTheme: (theme: ThemeId) => void;
  readonly setBackground: (background: BackgroundId) => void;
  readonly setAccent: (accent: AccentId) => void;
  readonly setSound: (sound: boolean) => void;
  readonly setVolume: (channel: 'ui' | 'match', volume: number) => void;
  readonly setMotion: (motion: boolean) => void;
  readonly setTempo: (tempo: TempoId) => void;
  readonly setStops: (change: Partial<StopRules>) => void;
  readonly finishOnboarding: () => void;
}

const KEY_THEME = 'theme';
const KEY_BACKGROUND = 'background';
const KEY_ACCENT = 'accent';
const KEY_SOUND = 'sound';
const KEY_MOTION = 'motion';
const KEY_TEMPO = 'tempo';
const KEY_UI_VOLUME = 'volume-ui';
const KEY_MATCH_VOLUME = 'volume-match';
const DEFAULT_VOLUME = 80;

/** Громкость из настроек; битое или пустое значение — громкость по умолчанию. */
function volumeOf(value: string | null): number {
  const parsed = value === null ? Number.NaN : Number.parseInt(value, 10);
  return Number.isInteger(parsed) ? Math.min(Math.max(parsed, 0), 100) : DEFAULT_VOLUME;
}
const KEY_ONBOARDED = 'onboarded';
const KEY_STOP = (rule: keyof StopRules) => `stop-${rule}`;

/** Правила остановок из настроек; пустое или битое значение — правило по умолчанию. */
function storedStops(): StopRules {
  const prefs = platform().preferences;
  const pick = <T extends string>(rule: keyof StopRules, list: readonly T[], fallback: T): T => {
    const value = prefs.get(KEY_STOP(rule));
    return list.find((one) => one === value) ?? fallback;
  };
  const on = (rule: 'requests' | 'injuries' | 'window') =>
    pick(rule, ['on', 'off'], DEFAULT_STOP_RULES[rule] ? 'on' : 'off') === 'on';
  return {
    matches: pick('matches', MATCH_STOPS, DEFAULT_STOP_RULES.matches),
    offers: pick('offers', OFFER_STOPS, DEFAULT_STOP_RULES.offers),
    press: pick('press', PRESS_STOPS, DEFAULT_STOP_RULES.press),
    requests: on('requests'),
    injuries: on('injuries'),
    window: on('window'),
  };
}

function isTempo(value: string | null): value is TempoId {
  return value !== null && (TEMPOS as readonly string[]).includes(value);
}

function isTheme(value: string | null): value is ThemeId {
  return value !== null && (THEMES as readonly string[]).includes(value);
}

function isBackground(value: string | null): value is BackgroundId {
  return value !== null && (BACKGROUNDS as readonly string[]).includes(value);
}

function isAccent(value: string | null): value is AccentId {
  return value !== null && (ACCENTS as readonly string[]).includes(value);
}

/** Система может просить меньше движения: это значение по умолчанию для анимаций. */
function prefersMotion(): boolean {
  return !(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

function stored(): Settings {
  const prefs = platform().preferences;
  const theme = prefs.get(KEY_THEME);
  const background = prefs.get(KEY_BACKGROUND);
  const accent = prefs.get(KEY_ACCENT);
  const motion = prefs.get(KEY_MOTION);
  return {
    theme: isTheme(theme) ? theme : 'dark',
    background: isBackground(background) ? background : 'flat',
    accent: isAccent(accent) ? accent : 'mint',
    sound: prefs.get(KEY_SOUND) === 'on',
    uiVolume: volumeOf(prefs.get(KEY_UI_VOLUME)),
    matchVolume: volumeOf(prefs.get(KEY_MATCH_VOLUME)),
    motion: motion === null ? prefersMotion() : motion === 'on',
    tempo: isTempo(prefs.get(KEY_TEMPO)) ? (prefs.get(KEY_TEMPO) as TempoId) : 'normal',
    stops: storedStops(),
    onboarded: prefs.get(KEY_ONBOARDED) === 'on',
  };
}

export function useSettings(): SettingsApi {
  const [settings, setSettings] = useState<Settings>(stored);

  useEffect(() => {
    const root = document.documentElement.dataset;
    root.theme = settings.theme;
    root.bg = settings.background;
    root.accent = settings.accent;
    root.motion = settings.motion ? 'on' : 'off';
  }, [settings.theme, settings.background, settings.accent, settings.motion]);

  useEffect(() => {
    platform().sounds.setVolumes({ ui: settings.uiVolume, match: settings.matchVolume });
  }, [settings.uiVolume, settings.matchVolume]);

  const setTheme = useCallback((theme: ThemeId) => {
    platform().preferences.set(KEY_THEME, theme);
    setSettings((current) => ({ ...current, theme }));
  }, []);

  const setBackground = useCallback((background: BackgroundId) => {
    platform().preferences.set(KEY_BACKGROUND, background);
    setSettings((current) => ({ ...current, background }));
  }, []);

  const setAccent = useCallback((accent: AccentId) => {
    platform().preferences.set(KEY_ACCENT, accent);
    setSettings((current) => ({ ...current, accent }));
  }, []);

  const setSound = useCallback((sound: boolean) => {
    platform().preferences.set(KEY_SOUND, sound ? 'on' : 'off');
    setSettings((current) => ({ ...current, sound }));
  }, []);

  const setVolume = useCallback((channel: 'ui' | 'match', volume: number) => {
    const value = Math.min(Math.max(Math.round(volume), 0), 100);
    platform().preferences.set(channel === 'ui' ? KEY_UI_VOLUME : KEY_MATCH_VOLUME, String(value));
    setSettings((current) =>
      channel === 'ui' ? { ...current, uiVolume: value } : { ...current, matchVolume: value },
    );
  }, []);

  const setMotion = useCallback((motion: boolean) => {
    platform().preferences.set(KEY_MOTION, motion ? 'on' : 'off');
    setSettings((current) => ({ ...current, motion }));
  }, []);

  const setTempo = useCallback((tempo: TempoId) => {
    platform().preferences.set(KEY_TEMPO, tempo);
    setSettings((current) => ({ ...current, tempo }));
  }, []);

  const setStops = useCallback((change: Partial<StopRules>) => {
    for (const [rule, value] of Object.entries(change)) {
      platform().preferences.set(
        KEY_STOP(rule as keyof StopRules),
        typeof value === 'boolean' ? (value ? 'on' : 'off') : value,
      );
    }
    setSettings((current) => ({ ...current, stops: { ...current.stops, ...change } }));
  }, []);

  const finishOnboarding = useCallback(() => {
    platform().preferences.set(KEY_ONBOARDED, 'on');
    setSettings((current) => ({ ...current, onboarded: true }));
  }, []);

  return useMemo(
    () => ({
      ...settings,
      setTheme,
      setBackground,
      setAccent,
      setSound,
      setVolume,
      setMotion,
      setTempo,
      setStops,
      finishOnboarding,
    }),
    [settings, setTheme, setBackground, setAccent, setSound, setVolume, setMotion, setTempo, setStops, finishOnboarding],
  );
}
