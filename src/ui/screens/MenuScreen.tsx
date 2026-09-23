/**
 * Главное меню: точка входа до карьеры. «Продолжить» доступно только когда
 * автосейв уже записан, слоты открываются по требованию — в меню они не нужны.
 */
import { useState } from 'react';
import { Button, ScreenHeader, Section } from '../components/index.tsx';
import { SaveSlots } from '../components/SaveSlots.tsx';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT } from '../state/game.ts';

export interface MenuScreenProps {
  readonly game: GameApi;
  readonly onSettings: () => void;
}

export function MenuScreen({ game, onSettings }: MenuScreenProps): React.JSX.Element {
  const [slotsOpen, setSlotsOpen] = useState(false);
  const hasAutosave = game.slots.some((slot) => slot.id === AUTOSAVE_SLOT);

  return (
    <>
      <ScreenHeader
        title="Карьера тренера"
        note="Клуб, состав, тактика и совет директоров. Матчи считаются симуляцией с лентой событий."
        actions={
          <>
            <Button variant="primary" onClick={game.startCreate}>
              Новая карьера
            </Button>
            <Button onClick={game.continueCareer} disabled={!hasAutosave}>
              Продолжить
            </Button>
            <Button onClick={() => setSlotsOpen((current) => !current)}>Загрузить</Button>
            <Button onClick={onSettings}>Настройки</Button>
          </>
        }
      />

      {slotsOpen && (
        <Section title="Сохранения">
          <SaveSlots
            game={game}
            canSave={false}
            defaultNote="Выберите слот: карьера откроется с записанного тура"
          />
        </Section>
      )}
    </>
  );
}
