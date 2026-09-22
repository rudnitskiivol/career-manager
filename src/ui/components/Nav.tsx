/** Навигация: рельса слева в широкой раскладке, табы снизу в узкой. */
import { SCREEN_TITLES } from '../state/actions.ts';
import type { ScreenId } from '../state/game.ts';
import { SCREENS } from '../state/game.ts';

const ICONS: Record<ScreenId, string> = {
  hub: '⌂',
  match: '◉',
  table: '≡',
  calendar: '▦',
  squad: '⚑',
  training: '✚',
  transfers: '⇄',
  season: '★',
  career: '⚖',
};

export interface NavProps {
  readonly current: ScreenId;
  readonly clubName: string;
  readonly onOpen: (screen: ScreenId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
}

export function Nav({
  current,
  clubName,
  onOpen,
  onHelp,
  onSettings,
}: NavProps): React.JSX.Element {
  return (
    <nav className="nav" aria-label="Разделы">
      <p className="nav__brand">Career Manager</p>
      <p className="nav__club">{clubName}</p>
      <ul className="nav__items">
        {SCREENS.map((screen) => (
          <li key={screen}>
            <button
              type="button"
              className="nav__button"
              aria-current={current === screen ? 'page' : undefined}
              onClick={() => onOpen(screen)}
            >
              <span className="nav__icon" aria-hidden="true">
                {ICONS[screen]}
              </span>
              {SCREEN_TITLES[screen]}
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="nav__button" onClick={onHelp} data-testid="help-button">
            <span className="nav__icon" aria-hidden="true">
              ?
            </span>
            Клавиши
          </button>
        </li>
        <li>
          <button
            type="button"
            className="nav__button"
            onClick={onSettings}
            data-testid="settings-button"
          >
            <span className="nav__icon" aria-hidden="true">
              ⚙
            </span>
            Настройки
          </button>
        </li>
      </ul>
    </nav>
  );
}
