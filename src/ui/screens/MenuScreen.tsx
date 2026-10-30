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
}

/** Пункт меню — крупная плитка, как в главном меню консольной игры. */
function MenuCard({ title, note, onClick, primary = false, disabled = false }: MenuCardProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={primary ? 'menu-card menu-card--primary' : 'menu-card'}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="menu-card__title">{title}</span>
      <span className="menu-card__note">{note}</span>
    </button>
  );
}

export function MenuScreen({ game, onSettings }: MenuScreenProps): React.JSX.Element {
  const [slotsOpen, setSlotsOpen] = useState(false);
  const autosave = game.slots.find((slot) => slot.id === AUTOSAVE_SLOT);

  return (
    <div className="menu">
      <header className="menu__head">
        <p className="hero__kicker">Симулятор тренера</p>
        <h1 className="menu__title">Карьера тренера</h1>
        <p className="screen-header__note">
          Клуб, состав, тактика и совет директоров. Матчи считаются симуляцией с лентой событий.
        </p>
      </header>
      <div className="menu__cards">
        {/* С автосейвом главный пункт — вернуться в карьеру, без него — начать новую. */}
        <MenuCard
          title="Продолжить"
          note={autosave === undefined ? 'Сохранённой карьеры пока нет' : `Автосейв от ${dateTime(autosave.updatedAtIso)}`}
          onClick={game.continueCareer}
          primary={autosave !== undefined}
          disabled={autosave === undefined}
        />
        <MenuCard
          title="Новая карьера"
          note="Тренер, клуб и задача совета"
          onClick={game.startCreate}
          primary={autosave === undefined}
        />
        <MenuCard
          title="Загрузить"
          note="Ручные слоты сохранений"
          onClick={() => setSlotsOpen((current) => !current)}
        />
        <MenuCard title="Настройки" note="Тема, звук, темп симуляции" onClick={onSettings} />
      </div>

      {slotsOpen && (
        <Section title="Сохранения">
          <SaveSlots
            game={game}
            canSave={false}
            defaultNote="Выберите слот: карьера откроется с записанного тура"
          />
        </Section>
      )}
    </div>
  );
}
