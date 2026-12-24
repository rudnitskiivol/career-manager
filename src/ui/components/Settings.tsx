/** Панель настроек: язык, тема, фон, акцент, звук, анимации. Значения живут в src/ui/state/settings.ts и src/ui/i18n. */
import type { SettingsApi } from '../state/settings.ts';
import {
  ACCENTS,
  accentTitle,
  BACKGROUNDS,
  backgroundTitle,
  themeTitle,
  THEMES,
} from '../state/settings.ts';
import { tempoTitle, TEMPOS } from '../state/tempo.ts';
import { Button } from './index.tsx';
import { ValueRow } from './Shell.tsx';
import { LOCALES, localeInfo, setLocale, useI18n } from '../i18n/index.ts';

export interface SettingsProps {
  readonly settings: SettingsApi;
  readonly onClose: () => void;
}

/** Следующее значение по кругу: ◄ ► листают список, как строки настроек FC. */
export function cycle<T>(list: readonly T[], current: T, step: number): T {
  const index = list.indexOf(current);
  return list[(index + step + list.length) % list.length] ?? current;
}

const VOLUME_STEP = 10;

/** Поля настроек строками «◄ значение ►», как в FC; их же показывает пауза. */
export function SettingsFields({ settings }: { readonly settings: SettingsApi }): React.JSX.Element {
  const { t, locale } = useI18n();
  // Значение строки помечено для тестов: подпись зависит от языка, код — нет.
  const shown = (code: string, label: string) => <span data-value={code}>{label}</span>;
  const choice = <T extends string>(
    testId: string,
    label: string,
    list: readonly T[],
    current: T,
    title: (value: T) => string,
    pick: (value: T) => void,
    disabled = false,
  ) => (
    <ValueRow
      testId={testId}
      label={label}
      value={shown(current, title(current))}
      onPrev={() => pick(cycle(list, current, -1))}
      onNext={() => pick(cycle(list, current, 1))}
      disabled={disabled}
    />
  );
  const volume = (channel: 'ui' | 'match') => {
    const value = channel === 'ui' ? settings.uiVolume : settings.matchVolume;
    return (
      <ValueRow
        key={channel}
        testId={`volume-${channel}`}
        label={t(`settings.volumeOf.${channel}`)}
        value={shown(String(value), t('squad.percent', { value }))}
        disabled={!settings.sound}
        onPrev={() => settings.setVolume(channel, value - VOLUME_STEP)}
        onNext={() => settings.setVolume(channel, value + VOLUME_STEP)}
      />
    );
  };
  const toggle = (testId: string, label: string, on: boolean, set: (on: boolean) => void) => (
    <ValueRow
      testId={testId}
      label={label}
      value={shown(on ? 'on' : 'off', t(on ? 'settings.on' : 'settings.off'))}
      onPrev={() => set(!on)}
      onNext={() => set(!on)}
    />
  );
  return (
    <div className="vrows setrows">
      {/* Языки подписаны самоназваниями: свой язык узнаётся при любом языке интерфейса. */}
      <ValueRow
        testId="locale-select"
        label={t('settings.language')}
        value={
          <span data-value={locale} lang={locale} dir={localeInfo(locale).dir}>
            {localeInfo(locale).endonym}
          </span>
        }
        onPrev={() => void setLocale(cycle(LOCALES, locale, -1))}
        onNext={() => void setLocale(cycle(LOCALES, locale, 1))}
      />
      {choice('theme-select', t('settings.theme'), THEMES, settings.theme, themeTitle, settings.setTheme)}
      {choice(
        'background-select',
        t('settings.background'),
        BACKGROUNDS,
        settings.background,
        backgroundTitle,
        settings.setBackground,
      )}
      {/* В контрастной теме акцент закреплён: жёлтый на чёрном читается лучше любого другого. */}
      {choice(
        'accent-select',
        t('settings.accent'),
        ACCENTS,
        settings.accent,
        accentTitle,
        settings.setAccent,
        settings.theme === 'contrast',
      )}
      {choice('tempo-select', t('settings.tempo'), TEMPOS, settings.tempo, tempoTitle, settings.setTempo)}
      {toggle('sound-toggle', t('settings.sound'), settings.sound, settings.setSound)}
      {volume('ui')}
      {volume('match')}
      {toggle('motion-toggle', t('settings.motion'), settings.motion, settings.setMotion)}
    </div>
  );
}

export function Settings({ settings, onClose }: SettingsProps): React.JSX.Element {
  const { t } = useI18n();
  return (
    <div className="overlay" data-testid="settings">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label={t('settings.title')}>
        <h2 className="section__title">{t('settings.title')}</h2>
        <SettingsFields settings={settings} />
        <div className="screen-header__actions">
          <Button onClick={onClose}>{t('common.close')}</Button>
        </div>
      </div>
    </div>
  );
}
