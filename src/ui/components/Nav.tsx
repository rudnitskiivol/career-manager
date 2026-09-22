/** Навигация: рельса слева в широкой раскладке, табы снизу в узкой. */
import { SCREEN_TITLES } from '../state/actions.ts';
import type { ScreenId } from '../state/game.ts';
import { SCREENS } from '../state/game.ts';

export const NAV_ICONS: Record<ScreenId, string> = {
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

/**
 * Разделы нижних табов узкой раскладки: четыре плитки по 44pt плюс «Ещё»
 * помещаются в 390px без прокрутки. Остальные разделы открываются из «Ещё»,
 * в широкой раскладке рельса показывает все.
 */
export const NAV_PRIMARY: readonly ScreenId[] = ['hub', 'match', 'table', 'squad'];

export const NAV_SECONDARY: readonly ScreenId[] = SCREENS.filter(
  (screen) => !NAV_PRIMARY.includes(screen),
);

export interface NavProps {
  readonly current: ScreenId;
  readonly clubName: string;
  readonly onOpen: (screen: ScreenId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
  readonly onMore: () => void;
}

export function Nav({
  current,
  clubName,
  onOpen,
  onHelp,
  onSettings,
  onMore,
}: NavProps): React.JSX.Element {
  return (
    <nav className="nav" aria-label="Разделы">
      <p className="nav__brand">Career Manager</p>
      <p className="nav__club">{clubName}</p>
      <ul className="nav__items">
        {SCREENS.map((screen) => (
          <li key={screen} className={NAV_PRIMARY.includes(screen) ? '' : 'nav__item--wide'}>
            <button
              type="button"
              className="nav__button"
              aria-current={current === screen ? 'page' : undefined}
              onClick={() => onOpen(screen)}
            >
              <span className="nav__icon" aria-hidden="true">
                {NAV_ICONS[screen]}
              </span>
              {SCREEN_TITLES[screen]}
            </button>
          </li>
        ))}
        <li className="nav__item--wide">
          <button type="button" className="nav__button" onClick={onHelp} data-testid="help-button">
            <span className="nav__icon" aria-hidden="true">
              ?
            </span>
            Клавиши
          </button>
        </li>
        <li className="nav__item--wide">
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
        <li className="nav__item--narrow">
          <button type="button" className="nav__button" onClick={onMore} data-testid="more-button">
            <span className="nav__icon" aria-hidden="true">
              ⋯
            </span>
            Ещё
          </button>
        </li>
      </ul>
    </nav>
  );
}
