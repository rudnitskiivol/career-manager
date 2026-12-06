/**
 * Подсказка первого запуска: коротко о том, чем управляет тренер, как идёт
 * время и где пауза. Показывается один раз — отметка о прочтении живёт в настройках.
 */
import { Button } from './index.tsx';
import { useI18n } from '../i18n/index.ts';

export interface OnboardingProps {
  readonly clubName: string;
  readonly onDone: () => void;
}

export function Onboarding({ clubName, onDone }: OnboardingProps): React.JSX.Element {
  const { t } = useI18n();
  return (
    <div className="overlay" data-testid="onboarding">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label={t('menu.onboarding.title')}>
        <h2 className="section__title">{t('menu.onboarding.title')}</h2>
        <p className="screen-header__note">{t('menu.onboarding.intro', { club: clubName })}</p>
        <ul className="onboarding__hints">
          <li>{t('menu.onboarding.time')}</li>
          <li>{t('menu.onboarding.matchDay')}</li>
          <li>{t('menu.onboarding.mail')}</li>
          <li>{t('menu.onboarding.squad')}</li>
          <li>{t('menu.onboarding.board')}</li>
          <li>{t('menu.onboarding.pause')}</li>
        </ul>
        <div className="screen-header__actions">
          <Button variant="primary" onClick={onDone}>
            {t('menu.onboarding.start')}
          </Button>
        </div>
      </div>
    </div>
  );
}
