/**
 * Слоты сохранений как в FC: карточка слота со сводкой карьеры (клуб, место,
 * дата), под списком — действия выбранного слота. Один список для паузы и для
 * главного меню; в меню карьеры ещё нет, поэтому запись недоступна.
 */
import { useState } from 'react';
import { dateTime, dayMonth, sizeKb, weekdayShort } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { AUTOSAVE_SLOT, MANUAL_SLOTS } from '../state/game.ts';
import { padAction } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import type { SlotPreview } from '../state/slotPreview.ts';
import { useSlotPreviews } from '../state/slotPreview.ts';
import { weekday } from '@core/index';
import { Crest } from './Crest.tsx';
import { Pill } from './Shell.tsx';
import { dataName, t, useI18n } from '../i18n/index.ts';

interface SlotRow {
  readonly id: string;
  readonly title: string;
  readonly updatedAtIso?: string;
  readonly sizeBytes?: number;
  readonly manual: boolean;
}

export function slotRows(game: GameApi): readonly SlotRow[] {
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

/** «Ashford United · 3-е место · сезон 1» — строка сводки под именем клуба. */
export function previewLine(preview: SlotPreview): string {
  return [
    dataName('division', preview.divisionId, preview.divisionName),
    preview.position === undefined ? undefined : t('menu.slots.place', { value: preview.position }),
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

/** «след.: Nordvik FK (д)» — ближайший матч на плитке слота. */
export function previewNext(preview: SlotPreview): string | undefined {
  return preview.next === undefined
    ? undefined
    : t(preview.next.home ? 'menu.slots.nextHome' : 'menu.slots.nextAway', { club: preview.next.opponent.name });
}

export function previewDate(preview: SlotPreview): string {
  return t('menu.slots.date', {
    weekday: weekdayShort(weekday(preview.date)),
    date: dayMonth(preview.date),
    season: preview.seasonNo,
  });
}

export interface SaveSlotsProps {
  readonly game: GameApi;
  /** Запись доступна только из карьеры: в меню сохранять нечего. */
  readonly canSave?: boolean;
  readonly defaultNote: string;
  /** Загрузка начата: пауза закрывается, чтобы был виден загруженный сезон. */
  readonly onLoaded?: () => void;
  /** Список внутри паузы: кнопки слотов перекрывают кнопки экрана под ней. */
  readonly modal?: boolean;
}

export function SaveSlots({
  game,
  canSave = true,
  defaultNote,
  onLoaded,
  modal = false,
}: SaveSlotsProps): React.JSX.Element {
  useI18n();
  const rows = slotRows(game);
  const previews = useSlotPreviews(game.slots);
  const [selected, setSelected] = useState(canSave ? 1 : 0);
  const current = rows[selected] ?? rows[0];
  const written = current?.updatedAtIso !== undefined;
  const writable = canSave && current?.manual === true;
  const load = () => {
    if (current !== undefined && written) {
      game.loadFrom(current.id);
      onLoaded?.();
    }
  };
  const save = () => current !== undefined && writable && game.saveTo(current.id);
  const remove = () => current !== undefined && written && game.removeSlot(current.id);

  useScreenActions(
    [
      padAction('X', 'slots:save', t('menu.slots.saveHere'), save, writable, canSave),
      padAction('Y', 'slots:remove', t('common.delete'), remove, written),
    ],
    modal,
  );

  return (
    <section className="slots" aria-label={t('menu.slots.caption')}>
      <p className="mut slots__note" data-testid="save-note" role="status">
        {game.saveNote === '' ? defaultNote : game.saveNote}
      </p>
      <div className="slots__list">
        {rows.map((row, index) => {
          const preview = previews.get(row.id);
          return (
            <button
              key={row.id}
              type="button"
              className="slot"
              aria-pressed={index === selected}
              data-testid={`slot-${row.id}`}
              onClick={() => setSelected(index)}
            >
              <span className="slot__head">
                <b>{row.title}</b>
                <span className="dim">{row.sizeBytes === undefined ? '' : sizeKb(row.sizeBytes)}</span>
              </span>
              {preview === undefined ? (
                <span className="slot__club">
                  <span className="mut">{row.updatedAtIso === undefined ? '' : '—'}</span>
                </span>
              ) : (
                <span className="slot__club">
                  <Crest club={preview.club} size={30} />
                  <span className="slot__meta">
                    <span>{preview.club.name}</span>
                    <span className="mut">
                      {[previewDate(preview), previewNext(preview)].filter((part) => part !== undefined).join(' · ')}
                    </span>
                  </span>
                </span>
              )}
              <span className="dim slot__written" data-testid="slot-written">
                {row.updatedAtIso === undefined ? t('menu.slots.empty') : dateTime(row.updatedAtIso)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="pills">
        <Pill pad="A" onClick={load} disabled={!written}>
          {t('common.load')}
        </Pill>
        {canSave && (
          <Pill pad="X" alt onClick={save} disabled={!writable}>
            {t('menu.slots.saveHere')}
          </Pill>
        )}
        <Pill pad="Y" alt onClick={remove} disabled={!written}>
          {t('common.delete')}
        </Pill>
      </div>
    </section>
  );
}
