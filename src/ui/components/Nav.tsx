/** Навигация: рельса слева в широкой раскладке, табы снизу в узкой. */
import type { ScreenId } from '../state/game.ts';
import { SCREENS } from '../state/game.ts';

const TITLES: Record<ScreenId, string> = {
  hub: 'Хаб',
  match: 'Матч',
  table: 'Таблица',
  calendar: 'Календарь',
  squad: 'Состав',
  training: 'Тренировки',
  transfers: 'Трансферы',
  season: 'Сезон',
  career: 'Совет',
};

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
}

export function Nav({ current, clubName, onOpen }: NavProps): React.JSX.Element {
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
              {TITLES[screen]}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
