/** Панель настроек: тема, звук, анимации. Значения живут в src/ui/state/settings.ts. */
import type { SettingsApi, ThemeId } from '../state/settings.ts';
import { THEME_TITLES, THEMES } from '../state/settings.ts';
import type { TempoId } from '../state/tempo.ts';
import { TEMPO_TITLES, TEMPOS } from '../state/tempo.ts';
import { Button } from './index.tsx';

export interface SettingsProps {
  readonly settings: SettingsApi;
  readonly onClose: () => void;
}

export function Settings({ settings, onClose }: SettingsProps): React.JSX.Element {
  return (
    <div className="overlay" data-testid="settings">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label="Настройки">
        <h2 className="section__title">Настройки</h2>
        <label className="field">
          <span className="field__label">Тема</span>
          <select
            className="field__control"
            data-testid="theme-select"
            value={settings.theme}
            onChange={(event) => settings.setTheme(event.target.value as ThemeId)}
          >
            {THEMES.map((theme) => (
              <option key={theme} value={theme}>
                {THEME_TITLES[theme]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Темп симуляции</span>
          <select
            className="field__control"
            data-testid="tempo-select"
            value={settings.tempo}
            onChange={(event) => settings.setTempo(event.target.value as TempoId)}
          >
            {TEMPOS.map((tempo) => (
              <option key={tempo} value={tempo}>
                {TEMPO_TITLES[tempo]}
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
          <span>Звук</span>
        </label>
        {(['ui', 'match'] as const).map((channel) => (
          <label key={channel} className="field">
            <span className="field__label">
              {channel === 'ui' ? 'Интерфейс' : 'Матч'}:{' '}
              {channel === 'ui' ? settings.uiVolume : settings.matchVolume}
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
          <span>Анимации интерфейса</span>
        </label>
        <div className="screen-header__actions">
          <Button onClick={onClose}>Закрыть</Button>
        </div>
      </div>
    </div>
  );
}
