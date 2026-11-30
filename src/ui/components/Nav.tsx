/** Навигация: рельса слева в широкой раскладке, табы снизу в узкой. */
import { screenTitle } from '../state/actions.ts';
import type { ScreenId } from '../state/game.ts';
import { SCREENS } from '../state/game.ts';
import type { ClubLike } from './Crest.tsx';
import type { IconName } from './Icon.tsx';
import { Icon } from './Icon.tsx';
import { ClubName } from './Crest.tsx';
import { useI18n } from '../i18n/index.ts';

/** Иконка раздела: у разделов те же имена, что и в наборе иконок. */
export const NAV_ICONS: Record<ScreenId, IconName> = {
  hub: 'hub',
  mail: 'mail',
  match: 'match',
  table: 'table',
  calendar: 'calendar',
  squad: 'squad',
  training: 'training',
  transfers: 'transfers',
  season: 'season',
  career: 'career',
  academy: 'academy',
};

/**
 * Разделы нижних табов узкой раскладки: четыре плитки по 44pt плюс «Ещё»
 * помещаются в 390px без прокрутки. Остальные разделы открываются из «Ещё»,
 * в широкой раскладке рельса показывает все.
 */
export const NAV_PRIMARY: readonly ScreenId[] = ['hub', 'mail', 'match', 'squad'];

export const NAV_SECONDARY: readonly ScreenId[] = SCREENS.filter(
  (screen) => !NAV_PRIMARY.includes(screen),
);

export interface NavProps {
  readonly current: ScreenId;
  readonly club: ClubLike | undefined;
  /** Непрочитанные письма: счётчик виден из любого раздела. */
  readonly unread: number;
  readonly onOpen: (screen: ScreenId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
  readonly onMore: () => void;
  readonly onPause: () => void;
}

export function Nav({
  current,
  club,
  unread,
  onOpen,
  onHelp,
  onSettings,
  onMore,
  onPause,
}: NavProps): React.JSX.Element {
  const { t } = useI18n();
  return (
    <nav className="nav" aria-label={t('nav.sections')}>
      <p className="nav__brand">Career Manager</p>
      <p className="nav__club">
        <ClubName club={club} />
      </p>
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
                <Icon name={NAV_ICONS[screen]} />
              </span>
              <span className="nav__label">{screenTitle(screen)}</span>
              {screen === 'mail' && unread > 0 && (
                <span className="nav__count" data-testid="unread-count" aria-label={t('nav.unread', { count: unread })}>
                  {unread}
                </span>
              )}
            </button>
          </li>
        ))}
        <li className="nav__item--wide nav__item--tool">
          <button type="button" className="nav__button" onClick={onPause} data-testid="pause-button">
            <span className="nav__icon" aria-hidden="true">
              <Icon name="pause" />
            </span>
            <span className="nav__label">{t('nav.action.pause')}</span>
          </button>
        </li>
        <li className="nav__item--wide nav__item--tool">
          <button type="button" className="nav__button" onClick={onHelp} data-testid="help-button">
            <span className="nav__icon" aria-hidden="true">
              <Icon name="help" />
            </span>
            <span className="nav__label">{t('nav.action.keys')}</span>
          </button>
        </li>
        <li className="nav__item--wide nav__item--tool">
          <button
            type="button"
            className="nav__button"
            onClick={onSettings}
            data-testid="settings-button"
          >
            <span className="nav__icon" aria-hidden="true">
              <Icon name="settings" />
            </span>
            <span className="nav__label">{t('nav.action.settings')}</span>
          </button>
        </li>
        <li className="nav__item--narrow">
          <button type="button" className="nav__button" onClick={onMore} data-testid="more-button">
            <span className="nav__icon" aria-hidden="true">
              <Icon name="more" />
            </span>
            {t('nav.more')}
          </button>
        </li>
      </ul>
    </nav>
  );
}
