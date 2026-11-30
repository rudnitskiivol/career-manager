/**
 * Пункт «Ещё» узкой раскладки: разделы, не попавшие в нижние табы, плюс справка
 * и настройки. В широкой раскладке эти пункты видны в рельсе, и панель не нужна.
 */
import { screenTitle } from '../state/actions.ts';
import type { ScreenId } from '../state/game.ts';
import { Button } from './index.tsx';
import { Icon } from './Icon.tsx';
import { NAV_ICONS, NAV_SECONDARY } from './Nav.tsx';
import { useI18n } from '../i18n/index.ts';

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
  const { t } = useI18n();
  return (
    <div className="overlay" data-testid="more-menu">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label={t('nav.more')}>
        <h2 className="section__title">{t('nav.more')}</h2>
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
                {screenTitle(screen)}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="nav__button" onClick={onPause}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="pause" />
              </span>
              {t('nav.moreTools')}
            </button>
          </li>
          <li>
            <button type="button" className="nav__button" onClick={onHelp}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="help" />
              </span>
              {t('nav.action.keys')}
            </button>
          </li>
          <li>
            <button type="button" className="nav__button" onClick={onSettings}>
              <span className="nav__icon" aria-hidden="true">
                <Icon name="settings" />
              </span>
              {t('nav.action.settings')}
            </button>
          </li>
        </ul>
        <div className="screen-header__actions">
          <Button onClick={onClose}>{t('nav.close')}</Button>
        </div>
      </div>
    </div>
  );
}
