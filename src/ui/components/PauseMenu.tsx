/**
 * Пауза: всё, что не относится к ходу сезона, — сохранения, настройки, справка,
 * перезапуск и выход в меню. В хабе остаются только кнопки, двигающие время,
 * как в консольном карьерном режиме, где это живёт за кнопкой Menu.
 */
import { useState } from 'react';
import type { GameApi } from '../state/game.ts';
import { Button } from './index.tsx';
import { SaveSlots } from './SaveSlots.tsx';
import { useI18n } from '../i18n/index.ts';

export interface PauseMenuProps {
  readonly game: GameApi;
  readonly onSettings: () => void;
  readonly onHelp: () => void;
  readonly onClose: () => void;
}

export function PauseMenu({ game, onSettings, onHelp, onClose }: PauseMenuProps): React.JSX.Element {
  // Перезапуск стирает прогресс сезона: он требует второго нажатия.
  const [confirmRestart, setConfirmRestart] = useState(false);
  const { t } = useI18n();

  return (
    <div className="overlay" data-testid="pause-menu">
      <div className="overlay__panel overlay__panel--wide" role="dialog" aria-modal="true" aria-label={t('menu.pause.title')}>
        <h2 className="section__title">{t('menu.pause.title')}</h2>
        <div className="pause__actions">
          <Button variant="primary" onClick={onClose}>
            {t('menu.pause.resume')}
          </Button>
          <Button onClick={onSettings}>{t('common.settings')}</Button>
          <Button onClick={onHelp}>{t('common.keys')}</Button>
          <Button
            onClick={() => {
              game.openMenu();
              onClose();
            }}
          >
            {t('menu.pause.toMenu')}
          </Button>
        </div>

        <h3 className="tile__title">{t('menu.pause.saves')}</h3>
        <SaveSlots
          game={game}
          defaultNote={t('menu.pause.autosaveNote')}
          onLoaded={onClose}
        />

        <div className="pause__danger">
          {confirmRestart ? (
            <>
              <span className="screen-header__note">{t('menu.pause.restartWarning')}</span>
              <Button
                onClick={() => {
                  game.restart();
                  onClose();
                }}
              >
                {t('menu.pause.restartConfirm')}
              </Button>
              <Button onClick={() => setConfirmRestart(false)}>{t('common.cancel')}</Button>
            </>
          ) : (
            <Button onClick={() => setConfirmRestart(true)}>{t('menu.pause.restart')}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
