/**
 * Главное меню: точка входа до карьеры. «Продолжить» доступно только когда
 * автосейв уже записан, слоты открываются по требованию — в меню они не нужны.
 */
import { useState } from 'react';
import { Section } from '../components/index.tsx';
import { SaveSlots } from '../components/SaveSlots.tsx';
import { dateTime } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT } from '../state/game.ts';
import { useI18n } from '../i18n/index.ts';

export interface MenuScreenProps {
  readonly game: GameApi;
  readonly onSettings: () => void;
}

interface MenuCardProps {
  readonly title: string;
  readonly note: string;
  readonly onClick: () => void;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string;
}

/** Пункт меню — крупная плитка, как в главном меню консольной игры. */
function MenuCard({ title, note, onClick, primary = false, disabled = false, testId }: MenuCardProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={primary ? 'menu-card menu-card--primary' : 'menu-card'}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
    >
      <span className="menu-card__title">{title}</span>
      <span className="menu-card__note">{note}</span>
    </button>
  );
}

export function MenuScreen({ game, onSettings }: MenuScreenProps): React.JSX.Element {
  const [slotsOpen, setSlotsOpen] = useState(false);
  const autosave = game.slots.find((slot) => slot.id === AUTOSAVE_SLOT);
  const { t } = useI18n();

  return (
    <div className="menu">
      <header className="menu__head">
        <p className="hero__kicker">{t('menu.kicker')}</p>
        <h1 className="menu__title">{t('menu.title')}</h1>
        <p className="screen-header__note">{t('menu.intro')}</p>
      </header>
      <div className="menu__cards">
        {/* С автосейвом главный пункт — вернуться в карьеру, без него — начать новую. */}
        <MenuCard
          title={t('menu.continue')}
          note={autosave === undefined ? t('menu.noCareer') : t('menu.autosaveFrom', { date: dateTime(autosave.updatedAtIso) })}
          onClick={game.continueCareer}
          primary={autosave !== undefined}
          disabled={autosave === undefined}
        />
        <MenuCard
          title={t('menu.newCareer')}
          note={t('menu.newCareerNote')}
          onClick={game.startCreate}
          primary={autosave === undefined}
        />
        <MenuCard
          title={t('menu.load')}
          note={t('menu.loadNote')}
          onClick={() => setSlotsOpen((current) => !current)}
        />
        <MenuCard
          title={t('menu.settings')}
          note={t('menu.settingsNote')}
          onClick={onSettings}
          testId="menu-settings"
        />
      </div>

      {slotsOpen && (
        <Section title={t('menu.saves')}>
          <SaveSlots
            game={game}
            canSave={false}
            defaultNote={t('menu.slotsNote')}
          />
        </Section>
      )}
    </div>
  );
}
