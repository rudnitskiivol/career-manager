/** Панель настроек: язык, тема, звук, анимации. Значения живут в src/ui/state/settings.ts и src/ui/i18n. */
import type { SettingsApi, ThemeId } from '../state/settings.ts';
import { themeTitle, THEMES } from '../state/settings.ts';
import type { TempoId } from '../state/tempo.ts';
import { tempoTitle, TEMPOS } from '../state/tempo.ts';
import { Button } from './index.tsx';
import type { Locale } from '../i18n/index.ts';
import { LOCALES, localeInfo, setLocale, useI18n } from '../i18n/index.ts';

export interface SettingsProps {
  readonly settings: SettingsApi;
  readonly onClose: () => void;
}

/** Поля настроек строками «название — значение», как в FC; их же показывает пауза. */
export function SettingsFields({ settings }: { readonly settings: SettingsApi }): React.JSX.Element {
  const { t, locale } = useI18n();
  return (
    <div className="setrows">
      {/* Языки подписаны самоназваниями: свой язык узнаётся при любом языке интерфейса. */}
      <label className="field">
        <span className="field__label">{t('settings.language')}</span>
        <select
          className="field__control"
          data-testid="locale-select"
          value={locale}
          onChange={(event) => void setLocale(event.target.value as Locale)}
        >
          {LOCALES.map((code) => (
            <option key={code} value={code} lang={code} dir={localeInfo(code).dir}>
              {localeInfo(code).endonym}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t('settings.theme')}</span>
        <select
          className="field__control"
          data-testid="theme-select"
          value={settings.theme}
          onChange={(event) => settings.setTheme(event.target.value as ThemeId)}
        >
          {THEMES.map((theme) => (
            <option key={theme} value={theme}>
              {themeTitle(theme)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t('settings.tempo')}</span>
        <select
          className="field__control"
          data-testid="tempo-select"
          value={settings.tempo}
          onChange={(event) => settings.setTempo(event.target.value as TempoId)}
        >
          {TEMPOS.map((tempo) => (
            <option key={tempo} value={tempo}>
              {tempoTitle(tempo)}
            </option>
          ))}
        </select>
      </label>
      <label className="switch">
        <input
          type="checkbox"
          className="switch__input"
          data-testid="sound-toggle"
          checked={settings.sound}
          onChange={(event) => settings.setSound(event.target.checked)}
        />
        <span>{t('settings.sound')}</span>
      </label>
      {(['ui', 'match'] as const).map((channel) => (
        <label key={channel} className="field">
          <span className="field__label">
            {t(`settings.volume.${channel}`, { volume: channel === 'ui' ? settings.uiVolume : settings.matchVolume })}
          </span>
          <input
            type="range"
            className="field__range"
            min={0}
            max={100}
            step={5}
            data-testid={`volume-${channel}`}
            disabled={!settings.sound}
            value={channel === 'ui' ? settings.uiVolume : settings.matchVolume}
            onChange={(event) => settings.setVolume(channel, Number(event.target.value))}
          />
        </label>
      ))}
      <label className="switch">
        <input
          type="checkbox"
          className="switch__input"
          data-testid="motion-toggle"
          checked={settings.motion}
          onChange={(event) => settings.setMotion(event.target.checked)}
        />
        <span>{t('settings.motion')}</span>
      </label>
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
