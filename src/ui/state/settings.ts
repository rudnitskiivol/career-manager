/**
 * Настройки интерфейса: тема, звук, анимации. Хранятся в платформенном слое,
 * тема применяется атрибутом data-theme на корне документа — цвета живут в токенах.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { platform } from '@platform/index';

export const THEMES = ['dark', 'light', 'contrast'] as const;

export type ThemeId = (typeof THEMES)[number];

export const THEME_TITLES: Record<ThemeId, string> = {
  dark: 'Тёмная',
  light: 'Светлая',
  contrast: 'Контрастная',
};

export interface Settings {
  readonly theme: ThemeId;
  readonly sound: boolean;
  readonly motion: boolean;
  /** Подсказка первого запуска уже прочитана. */
  readonly onboarded: boolean;
}

export interface SettingsApi extends Settings {
  readonly setTheme: (theme: ThemeId) => void;
  readonly setSound: (sound: boolean) => void;
  readonly setMotion: (motion: boolean) => void;
  readonly finishOnboarding: () => void;
}

const KEY_THEME = 'theme';
const KEY_SOUND = 'sound';
const KEY_MOTION = 'motion';
const KEY_ONBOARDED = 'onboarded';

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
    motion: motion === null ? prefersMotion() : motion === 'on',
    onboarded: prefs.get(KEY_ONBOARDED) === 'on',
  };
}

export function useSettings(): SettingsApi {
  const [settings, setSettings] = useState<Settings>(stored);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.motion = settings.motion ? 'on' : 'off';
  }, [settings.theme, settings.motion]);

  const setTheme = useCallback((theme: ThemeId) => {
    platform().preferences.set(KEY_THEME, theme);
    setSettings((current) => ({ ...current, theme }));
  }, []);

  const setSound = useCallback((sound: boolean) => {
    platform().preferences.set(KEY_SOUND, sound ? 'on' : 'off');
    setSettings((current) => ({ ...current, sound }));
  }, []);

  const setMotion = useCallback((motion: boolean) => {
    platform().preferences.set(KEY_MOTION, motion ? 'on' : 'off');
    setSettings((current) => ({ ...current, motion }));
  }, []);

  const finishOnboarding = useCallback(() => {
    platform().preferences.set(KEY_ONBOARDED, 'on');
    setSettings((current) => ({ ...current, onboarded: true }));
  }, []);

  return useMemo(
    () => ({ ...settings, setTheme, setSound, setMotion, finishOnboarding }),
    [settings, setTheme, setSound, setMotion, finishOnboarding],
  );
}
