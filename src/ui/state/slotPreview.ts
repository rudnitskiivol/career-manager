/**
 * Сводка слота сохранения для карточек меню и паузы: клуб, место, дата и тренер,
 * как на карточке «Продолжить» в FC. Платформа хранит только время и размер
 * файла, поэтому сводка читается из самого сейва — один раз на версию файла.
 */
import { useEffect, useState } from 'react';
import type { Club } from '@core/index';
import { managedDivision, parseSave, seasonTable, tablePosition } from '@core/index';
import type { SaveSlotInfo } from '@platform/index';
import { platform } from '@platform/index';
import { clubMatches } from '../competitions.ts';

export interface SlotPreview {
  readonly club: Club;
  readonly divisionId: string;
  readonly divisionName: string;
  readonly position: number | undefined;
  readonly date: number;
  readonly seasonNo: number;
  readonly round: number;
  readonly manager: string;
  /** Ближайший матч клуба: соперник и поле, как на плитке сохранения в FC. */
  readonly next?: { readonly opponent: Club; readonly home: boolean };
}

// Кэш по слоту и времени записи: перезапись слота меняет ключ.
const cache = new Map<string, SlotPreview | null>();

function keyOf(slot: SaveSlotInfo): string {
  return `${slot.id}@${slot.updatedAtIso}`;
}

function previewOf(text: string): SlotPreview | null {
  const save = parseSave(text);
  const season = save.season;
  const club = season.world.clubs.find((one) => one.id === save.clubId);
  if (club === undefined) {
    return null;
  }
  const division = managedDivision(season);
  const table = seasonTable(season);
  const own = table.find((row) => row.clubId === save.clubId);
  const match = clubMatches(season, save.clubId).find((one) => one.result === undefined && one.date >= season.date);
  const home = match?.homeId === save.clubId;
  const opponent =
    match === undefined
      ? undefined
      : season.world.clubs.find((one) => one.id === (home ? match.awayId : match.homeId));
  return {
    club,
    divisionId: division.id,
    divisionName: division.name,
    // До первого тура места в таблице нет: все по нулям.
    position: (own?.played ?? 0) > 0 ? tablePosition(table, save.clubId) : undefined,
    date: season.date,
    seasonNo: season.seasonNo,
    round: season.nextRound,
    manager: season.career.manager.name,
    ...(opponent === undefined ? {} : { next: { opponent, home } }),
  };
}

export function useSlotPreviews(slots: readonly SaveSlotInfo[]): ReadonlyMap<string, SlotPreview> {
  const [, setVersion] = useState(0);
  const wanted = slots.map(keyOf).join('|');
  useEffect(() => {
    let alive = true;
    for (const slot of slots) {
      const key = keyOf(slot);
      if (cache.has(key)) {
        continue;
      }
      platform()
        .storage.read(slot.id)
        .then((text) => {
          // Битый или чужой сейв — карточка остаётся без сводки, а ошибку покажет загрузка.
          let preview: SlotPreview | null;
          try {
            preview = text === null ? null : previewOf(text);
          } catch {
            preview = null;
          }
          cache.set(key, preview);
          if (alive) {
            setVersion((value) => value + 1);
          }
        })
        .catch(() => cache.set(key, null));
    }
    return () => {
      alive = false;
    };
    // Список слотов сравнивается по ключам: новый массив с теми же файлами не перечитывает их.
  }, [wanted]);
  const result = new Map<string, SlotPreview>();
  for (const slot of slots) {
    const found = cache.get(keyOf(slot));
    if (found !== undefined && found !== null) {
      result.set(slot.id, found);
    }
  }
  return result;
}
