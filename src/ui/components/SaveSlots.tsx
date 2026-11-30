/**
 * Слоты сохранений: один список для паузы и для главного меню. В меню карьеры
 * ещё нет, поэтому запись недоступна — остаются загрузка и удаление.
 */
import { dateTime, sizeKb } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT, MANUAL_SLOTS } from '../state/game.ts';
import type { Column } from './index.tsx';
import { Button, DataTable } from './index.tsx';
import { t, useI18n } from '../i18n/index.ts';

interface SlotRow {
  readonly id: string;
  readonly title: string;
  readonly updatedAtIso?: string;
  readonly sizeBytes?: number;
  readonly manual: boolean;
}

function slotRows(game: GameApi): readonly SlotRow[] {
  const known = new Map(game.slots.map((slot) => [slot.id, slot]));
  const rows: SlotRow[] = [
    { id: AUTOSAVE_SLOT, title: t('menu.slots.autosave'), manual: false },
    ...MANUAL_SLOTS.map((id, index) => ({ id, title: t('menu.slots.manual', { number: index + 1 }), manual: true })),
  ];
  return rows.map((row) => {
    const found = known.get(row.id);
    return found === undefined
      ? row
      : { ...row, updatedAtIso: found.updatedAtIso, sizeBytes: found.sizeBytes };
  });
}

function slotColumns(game: GameApi, canSave: boolean, onLoaded?: () => void): readonly Column<SlotRow>[] {
  return [
    { key: 'title', title: t('menu.slots.slot'), text: true, render: (row) => row.title },
    {
      key: 'updated',
      title: t('menu.slots.written'),
      text: true,
      render: (row) => (row.updatedAtIso === undefined ? t('menu.slots.empty') : dateTime(row.updatedAtIso)),
    },
    {
      key: 'size',
      title: t('menu.slots.size'),
      render: (row) => (row.sizeBytes === undefined ? '—' : sizeKb(row.sizeBytes)),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (row) => (
        <span className="screen-header__actions">
          <Button onClick={() => game.saveTo(row.id)} disabled={!row.manual || !canSave}>
            {t('common.save')}
          </Button>
          <Button
            onClick={() => {
              game.loadFrom(row.id);
              onLoaded?.();
            }}
            disabled={row.updatedAtIso === undefined}
          >
            {t('common.load')}
          </Button>
          <Button onClick={() => game.removeSlot(row.id)} disabled={row.updatedAtIso === undefined}>
            {t('common.delete')}
          </Button>
        </span>
      ),
    },
  ];
}

export interface SaveSlotsProps {
  readonly game: GameApi;
  /** Запись доступна только из карьеры: в меню сохранять нечего. */
  readonly canSave?: boolean;
  readonly defaultNote: string;
  /** Загрузка начата: пауза закрывается, чтобы был виден загруженный сезон. */
  readonly onLoaded?: () => void;
}

export function SaveSlots({
  game,
  canSave = true,
  defaultNote,
  onLoaded,
}: SaveSlotsProps): React.JSX.Element {
  useI18n();
  return (
    <>
      <p className="screen-header__note" data-testid="save-note">
        {game.saveNote === '' ? defaultNote : game.saveNote}
      </p>
      <DataTable
        caption={t('menu.slots.caption')}
        columns={slotColumns(game, canSave, onLoaded)}
        items={slotRows(game)}
        rowKey={(row) => row.id}
      />
    </>
  );
}
