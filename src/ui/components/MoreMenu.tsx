/**
 * Пункт «Ещё» узкой раскладки: разделы, не попавшие в нижние табы, плюс справка
 * и настройки. В широкой раскладке эти пункты видны в рельсе, и панель не нужна.
 */
import { SCREEN_TITLES } from '../state/actions.ts';
import type { ScreenId } from '../state/game.ts';
import { Button } from './index.tsx';
import { Icon } from './Icon.tsx';
import { NAV_ICONS, NAV_SECONDARY } from './Nav.tsx';

export interface MoreMenuProps {
  readonly current: ScreenId;
  readonly onOpen: (screen: ScreenId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
  readonly onPause: () => void;
  readonly onClose: () => void;
}

export function MoreMenu({
  current,
  onOpen,
  onHelp,
  onSettings,
  onPause,
  onClose,
}: MoreMenuProps): React.JSX.Element {
  return (
    <div className="overlay" data-testid="more-menu">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label="Ещё">
        <h2 className="section__title">Ещё</h2>
        <ul className="nav__items nav__items--sheet">
          {NAV_SECONDARY.map((screen) => (
            <li key={screen}>
              <button
                type="button"
                className="nav__button"
                aria-current={current === screen ? 'page' : undefined}
                onClick={() => onOpen(screen)}
              >
                <span className="nav__icon" aria-hidden="true">
                  <Icon name={NAV_ICONS[screen]} />
                </span>
                {SCREEN_TITLES[screen]}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="nav__button" onClick={onPause}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="pause" />
              </span>
              Пауза и сохранения
            </button>
          </li>
          <li>
            <button type="button" className="nav__button" onClick={onHelp}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="help" />
              </span>
              Клавиши
            </button>
          </li>
          <li>
            <button type="button" className="nav__button" onClick={onSettings}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="settings" />
              </span>
              Настройки
            </button>
          </li>
        </ul>
        <div className="screen-header__actions">
          <Button onClick={onClose}>Закрыть</Button>
        </div>
      </div>
    </div>
  );
}
