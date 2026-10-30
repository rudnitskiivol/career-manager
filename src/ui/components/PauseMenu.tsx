/**
 * Пауза: всё, что не относится к ходу сезона, — сохранения, настройки, справка,
 * перезапуск и выход в меню. В хабе остаются только кнопки, двигающие время,
 * как в консольном карьерном режиме, где это живёт за кнопкой Menu.
 */
import { useState } from 'react';
import type { GameApi } from '../state/game.ts';
import { Button } from './index.tsx';
import { SaveSlots } from './SaveSlots.tsx';

export interface PauseMenuProps {
  readonly game: GameApi;
  readonly onSettings: () => void;
  readonly onHelp: () => void;
  readonly onClose: () => void;
}

export function PauseMenu({ game, onSettings, onHelp, onClose }: PauseMenuProps): React.JSX.Element {
  // Перезапуск стирает прогресс сезона: он требует второго нажатия.
  const [confirmRestart, setConfirmRestart] = useState(false);

  return (
    <div className="overlay" data-testid="pause-menu">
      <div className="overlay__panel overlay__panel--wide" role="dialog" aria-modal="true" aria-label="Пауза">
        <h2 className="section__title">Пауза</h2>
        <div className="pause__actions">
          <Button variant="primary" onClick={onClose}>
            Вернуться в игру
          </Button>
          <Button onClick={onSettings}>Настройки</Button>
          <Button onClick={onHelp}>Клавиши</Button>
          <Button
            onClick={() => {
              game.openMenu();
              onClose();
            }}
          >
            Выйти в главное меню
          </Button>
        </div>

        <h3 className="tile__title">Сохранения</h3>
        <SaveSlots
          game={game}
          defaultNote="Автосейв пишется после каждого тура"
          onLoaded={onClose}
        />

        <div className="pause__danger">
          {confirmRestart ? (
            <>
              <span className="screen-header__note">Сезон начнётся с первого тура, прогресс не сохранится.</span>
              <Button
                onClick={() => {
                  game.restart();
                  onClose();
                }}
              >
                Да, начать заново
              </Button>
              <Button onClick={() => setConfirmRestart(false)}>Отмена</Button>
            </>
          ) : (
            <Button onClick={() => setConfirmRestart(true)}>Начать сезон заново</Button>
          )}
        </div>
      </div>
    </div>
  );
}
