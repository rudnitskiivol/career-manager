/**
 * Главное меню как стартовый экран карьеры FC: три крупные карточки,
 * «Продолжить» первой и со сводкой автосейва (клуб, место, дата, тренер).
 * «Загрузить» раскрывает слоты под карточками, настройки — на ≡.
 */
import { useState } from 'react';
import { Crest } from '../components/Crest.tsx';
import { Pill } from '../components/Shell.tsx';
import { previewDate, previewLine, previewNext, SaveSlots } from '../components/SaveSlots.tsx';
import { dateTime, dayMonth, managerName } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT, MANUAL_SLOTS } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { useSlotPreviews } from '../state/slotPreview.ts';

export interface MenuScreenProps {
  readonly game: GameApi;
  readonly onSettings: () => void;
}

export function MenuScreen({ game, onSettings }: MenuScreenProps): React.JSX.Element {
  const { t } = useI18n();
  const [slotsOpen, setSlotsOpen] = useState(false);
  const autosave = game.slots.find((slot) => slot.id === AUTOSAVE_SLOT);
  const previews = useSlotPreviews(game.slots);
  const preview = previews.get(AUTOSAVE_SLOT);
  const manual = game.slots.filter((slot) => (MANUAL_SLOTS as readonly string[]).includes(slot.id));
  const latest = manual.reduce<string | undefined>(
    (best, slot) => (best === undefined || slot.updatedAtIso > best ? slot.updatedAtIso : best),
    undefined,
  );
  const latestPreview = manual
    .map((slot) => previews.get(slot.id))
    .find((one, index) => one !== undefined && manual[index]?.updatedAtIso === latest);

  useScreenActions([padAction('MENU', 'menu:settings', t('menu.settings'), onSettings)]);

  return (
    <div className="start">
      <header className="start__head">
        <span className="start__kicker">{t('menu.kicker')}</span>
        <h1 className="start__title">{t('menu.title')}</h1>
        <p className="mut">{t('menu.intro')}</p>
        <span className="start__settings">
          <Pill pad="MENU" alt onClick={onSettings} testId="menu-settings">
            {t('menu.settings')}
          </Pill>
        </span>
      </header>
      <section className="start__cards" aria-label={t('menu.cards')}>
        {/* С автосейвом главный пункт — вернуться в карьеру, без него — начать новую. */}
        <button
          type="button"
          className="panel start__card start__card--wide"
          aria-label={t('menu.continue')}
          onClick={game.continueCareer}
          disabled={autosave === undefined}
          data-primary={autosave !== undefined ? '' : undefined}
        >
          <span className="start__label">{t('menu.continue')}</span>
          {autosave === undefined ? (
            <span className="mut start__empty">{t('menu.noCareer')}</span>
          ) : preview === undefined ? (
            <span className="mut start__empty">{t('menu.autosaveFrom', { date: dateTime(autosave.updatedAtIso) })}</span>
          ) : (
            <>
              <span className="start__club">
                <Crest club={preview.club} size={64} />
                <span className="start__clubText">
                  <span className="hx">{preview.club.name}</span>
                  <span className="mut">{previewLine(preview)}</span>
                </span>
              </span>
              <span className="start__facts">
                <span className="prow">
                  <span className="mut">{t('menu.date')}</span>
                  <span>{previewDate(preview)}</span>
                </span>
                {previewNext(preview) !== undefined && (
                  <span className="prow">
                    <span className="mut">{t('menu.nextMatch')}</span>
                    <span>{previewNext(preview)}</span>
                  </span>
                )}
                <span className="prow">
                  <span className="mut">{t('menu.manager')}</span>
                  <span>{managerName(preview.manager)}</span>
                </span>
                <span className="prow">
                  <span className="mut">{t('menu.slots.autosave')}</span>
                  <span>
                    {preview.round > 1 ? t('menu.afterRound', { round: preview.round - 1 }) : t('menu.beforeSeason')}
                  </span>
                </span>
              </span>
            </>
          )}
        </button>
        <button
          type="button"
          className="panel start__card"
          aria-label={t('menu.newCareer')}
          onClick={game.startCreate}
          data-primary={autosave === undefined ? '' : undefined}
        >
          <span className="start__label">{t('menu.newCareer')}</span>
          <span className="hx start__plus" aria-hidden="true">
            +
          </span>
          <span className="mut">{t('menu.newCareerNote')}</span>
        </button>
        <button
          type="button"
          className="panel start__card"
          aria-label={t('menu.load')}
          aria-expanded={slotsOpen}
          onClick={() => setSlotsOpen((current) => !current)}
        >
          <span className="start__label">{t('menu.load')}</span>
          <span className="start__stack" aria-hidden="true">
            {MANUAL_SLOTS.map((id) => (
              <i key={id} data-full={manual.some((slot) => slot.id === id) ? '' : undefined} />
            ))}
          </span>
          <span className="mut">
            {latest === undefined
              ? t('menu.loadNote')
              : t('menu.loadSummary', {
                  count: manual.length,
                  date: latestPreview === undefined ? dateTime(latest) : dayMonth(latestPreview.date),
                })}
          </span>
        </button>
      </section>

      {slotsOpen && (
        <section className="panel start__slots" aria-label={t('menu.saves')}>
          <SaveSlots game={game} canSave={false} defaultNote={t('menu.slotsNote')} />
        </section>
      )}
    </div>
  );
}
