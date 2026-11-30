/**
 * Настройки интерфейса: тема, звук, анимации. Хранятся в платформенном слое,
 * тема применяется атрибутом data-theme на корне документа — цвета живут в токенах.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { platform } from '@platform/index';
import type { TempoId } from './tempo.ts';
import { TEMPOS } from './tempo.ts';
import { t } from '../i18n/index.ts';

export const THEMES = ['dark', 'light', 'contrast'] as const;

export type ThemeId = (typeof THEMES)[number];

export function themeTitle(theme: ThemeId): string {
  return t(`settings.theme.${theme}`);
}

export interface Settings {
  readonly theme: ThemeId;
  readonly sound: boolean;
  /** Громкость каналов микшера 0..100: щелчки интерфейса и звуки матча. */
  readonly uiVolume: number;
  readonly matchVolume: number;
  readonly motion: boolean;
  /** Темп симуляции: как быстро идут дни, матч и сезон. */
  readonly tempo: TempoId;
  /** Подсказка первого запуска уже прочитана. */
  readonly onboarded: boolean;
}

export interface SettingsApi extends Settings {
  readonly setTheme: (theme: ThemeId) => void;
  readonly setSound: (sound: boolean) => void;
  readonly setVolume: (channel: 'ui' | 'match', volume: number) => void;
  readonly setMotion: (motion: boolean) => void;
  readonly setTempo: (tempo: TempoId) => void;
  readonly finishOnboarding: () => void;
}

const KEY_THEME = 'theme';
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

function isTempo(value: string | null): value is TempoId {
  return value !== null && (TEMPOS as readonly string[]).includes(value);
}

function isTheme(value: string | null): value is ThemeId {
  return value !== null && (THEMES as readonly string[]).includes(value);
}

/** Система может просить меньше движения: это значение по умолчанию для анимаций. */
function prefersMotion(): boolean {
  return !(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

function stored(): Settings {
  const prefs = platform().preferences;
  const theme = prefs.get(KEY_THEME);
  const motion = prefs.get(KEY_MOTION);
  return {
    theme: isTheme(theme) ? theme : 'dark',
    sound: prefs.get(KEY_SOUND) === 'on',
    uiVolume: volumeOf(prefs.get(KEY_UI_VOLUME)),
    matchVolume: volumeOf(prefs.get(KEY_MATCH_VOLUME)),
    motion: motion === null ? prefersMotion() : motion === 'on',
    tempo: isTempo(prefs.get(KEY_TEMPO)) ? (prefs.get(KEY_TEMPO) as TempoId) : 'normal',
    onboarded: prefs.get(KEY_ONBOARDED) === 'on',
  };
}

export function useSettings(): SettingsApi {
  const [settings, setSettings] = useState<Settings>(stored);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.motion = settings.motion ? 'on' : 'off';
  }, [settings.theme, settings.motion]);

  useEffect(() => {
    platform().sounds.setVolumes({ ui: settings.uiVolume, match: settings.matchVolume });
  }, [settings.uiVolume, settings.matchVolume]);

  const setTheme = useCallback((theme: ThemeId) => {
    platform().preferences.set(KEY_THEME, theme);
    setSettings((current) => ({ ...current, theme }));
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

  const finishOnboarding = useCallback(() => {
    platform().preferences.set(KEY_ONBOARDED, 'on');
    setSettings((current) => ({ ...current, onboarded: true }));
  }, []);

  return useMemo(
    () => ({ ...settings, setTheme, setSound, setVolume, setMotion, setTempo, finishOnboarding }),
    [settings, setTheme, setSound, setVolume, setMotion, setTempo, finishOnboarding],
  );
}
