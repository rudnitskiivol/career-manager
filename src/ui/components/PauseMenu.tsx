/**
 * Пауза как в FC: меню слева, справа выбранный раздел — сохранения, остановки, настройки
 * или подтверждение перезапуска. В хабе остаются только кнопки, двигающие
 * время; всё остальное живёт за кнопкой Menu.
 */
import { useState } from 'react';
import type { Club } from '@core/index';
import { weekday } from '@core/index';
import { dayMonth, weekdayShort } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import type { GameApi } from '../state/game.ts';
import type { SettingsApi } from '../state/settings.ts';
import { SaveSlots } from './SaveSlots.tsx';
import { SettingsFields } from './Settings.tsx';
import { Pill } from './Shell.tsx';
import { StopSettings } from './StopSettings.tsx';

type PausePanel = 'saves' | 'stops' | 'settings' | 'restart';

export interface PauseMenuProps {
  readonly game: GameApi;
  readonly settings: SettingsApi;
  readonly onHelp: () => void;
  readonly onClose: () => void;
}

export function PauseMenu({ game, settings, onHelp, onClose }: PauseMenuProps): React.JSX.Element {
  const { t } = useI18n();
  const [panel, setPanel] = useState<PausePanel>('saves');
  const club = game.season.world.clubs.find((one) => one.id === game.clubId) as Club;
  const date = game.season.date;

  const item = (label: string, run: () => void, pressed?: boolean) => (
    <button
      type="button"
      className="pause__item"
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      onClick={run}
    >
      {label}
    </button>
  );

  return (
    <div className="overlay pause" data-testid="pause-menu">
      <div className="pause__frame" role="dialog" aria-modal="true" aria-label={t('menu.pause.title')}>
        <div className="pause__head">
          <span className="hx">{t('menu.pause.title')}</span>
          <span className="mut">
            {club.name} · {weekdayShort(weekday(date))}, {dayMonth(date)}
          </span>
        </div>
        <nav className="panel pause__menu" aria-label={t('menu.pause.menu')}>
          {item(t('menu.pause.resume'), onClose)}
          {item(t('menu.pause.saves'), () => setPanel('saves'), panel === 'saves')}
          {item(t('settings.stops.title'), () => setPanel('stops'), panel === 'stops')}
          {item(t('common.settings'), () => setPanel('settings'), panel === 'settings')}
          {item(t('common.keys'), onHelp)}
          {item(t('menu.pause.restart'), () => setPanel('restart'), panel === 'restart')}
          {item(t('menu.pause.toMenu'), () => {
            game.openMenu();
            onClose();
          })}
        </nav>
        {panel === 'saves' && (
          <div className="pause__body">
            <SaveSlots game={game} defaultNote={t('menu.pause.autosaveNote')} onLoaded={onClose} modal />
          </div>
        )}
        {panel === 'stops' && (
          <div className="pause__body pause__body--split">
            <section aria-label={t('settings.stops.title')}>
              <StopSettings settings={settings} />
            </section>
            <aside className="panel pause__help">
              <span className="h">{t('settings.stops.title')}</span>
              <p className="mut">{t('settings.stops.help')}</p>
              <p className="mut">{t('settings.stops.always')}</p>
            </aside>
          </div>
        )}
        {panel === 'settings' && (
          <div className="pause__body pause__body--split">
            <section aria-label={t('settings.title')}>
              <SettingsFields settings={settings} />
            </section>
            <aside className="panel pause__help">
              <span className="h">{t('settings.title')}</span>
              <p className="mut">{t('menu.pause.settingsHelp')}</p>
            </aside>
          </div>
        )}
        {/* Перезапуск стирает прогресс сезона: он требует отдельного подтверждения. */}
        {panel === 'restart' && (
          <section className="panel pause__body pause__confirm" aria-label={t('menu.pause.restart')}>
            <span className="h">{t('menu.pause.restart')}</span>
            <p className="mut">{t('menu.pause.restartWarning')}</p>
            <div className="pills">
              <Pill
                pad="A"
                onClick={() => {
                  game.restart();
                  onClose();
                }}
              >
                {t('menu.pause.restartConfirm')}
              </Pill>
              <Pill alt onClick={() => setPanel('saves')}>
                {t('common.cancel')}
              </Pill>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
