/**
 * Пакеты пользовательских лиг в интерфейсе: загрузка zip, список, удаление.
 * Распаковку делает платформа, правила датасета проверяет ядро — здесь только
 * склейка и тексты для игрока.
 */
import { useCallback, useEffect, useState } from 'react';
import type { LeagueDataset } from '@core/index';
import { parseLeagueDataset } from '@core/index';
import type { LeaguePackInfo, StoredLeaguePack } from '@platform/index';
import { platform, readLeaguePack } from '@platform/index';
import { RESERVED_DATASET_IDS } from './game.ts';
import { errorText, uiError } from '../i18n/errors.ts';
import { t } from '../i18n/index.ts';

/** id пакета становится именем файла хранилища: те же правила, что у слотов сейвов. */
const PACK_ID = /^[a-z0-9_-]{1,32}$/i;

export interface ImportedPack {
  readonly dataset: LeagueDataset;
  readonly stored: StoredLeaguePack;
}

/** Разбирает и проверяет zip пакета; бросает ошибку с текстом для игрока. */
export function importLeaguePack(zip: Uint8Array): ImportedPack {
  const raw = readLeaguePack(zip);
  const dataset = parseLeagueDataset(raw.league);
  if (!PACK_ID.test(dataset.id)) {
    throw uiError(
      'pack.id-format',
      { id: dataset.id },
      `Пакет лиги: id «${dataset.id}» допускает только латиницу, цифры, «-» и «_», до 32 символов`,
    );
  }
  if (RESERVED_DATASET_IDS.includes(dataset.id.toLowerCase())) {
    throw uiError('pack.id-reserved', { id: dataset.id }, `Пакет лиги: id «${dataset.id}» занят встроенной лигой`);
  }
  // Ключи эмблем — shortName в нижнем регистре, он же id клуба в лиге.
  return { dataset, stored: { id: dataset.id, league: raw.league, logos: raw.logos, photos: raw.photos } };
}


export interface LeaguesApi {
  readonly packs: readonly LeaguePackInfo[];
  /** Итог последней операции с пакетами для показа игроку. */
  readonly note: string;
  /** Загрузить пакет из файла; при успехе отдаёт его датасет. */
  readonly importFile: (file: File) => Promise<LeagueDataset | undefined>;
  readonly remove: (id: string) => void;
  /** Датасет сохранённого пакета; при ошибке — undefined и текст в note. */
  readonly open: (id: string) => Promise<LeagueDataset | undefined>;
}

/** Картинки пакета: эмблемы по id клуба и фото по id игрока. */
export interface LeagueArt {
  readonly logos: Readonly<Record<string, string>>;
  readonly photos: Readonly<Record<string, string>>;
}

const NO_ART: LeagueArt = { logos: {}, photos: {} };

/**
 * Эмблемы и фото лиги. Встроенной лиге и лиге удалённого пакета достаются
 * пустые: тогда везде рисуются процедурные эмблемы и портреты. `packs` —
 * повод перечитать после загрузки или удаления пакета.
 */
export function useLeagueArt(leagueId: string, packs: readonly LeaguePackInfo[]): LeagueArt {
  const [art, setArt] = useState<{ id: string; art: LeagueArt }>({ id: '', art: NO_ART });
  const stored = packs.some((pack) => pack.id === leagueId);

  useEffect(() => {
    if (!stored) {
      return undefined;
    }
    let alive = true;
    platform()
      .leagues.read(leagueId)
      .then((pack) => {
        if (alive) {
          setArt({ id: leagueId, art: pack === null ? NO_ART : { logos: pack.logos, photos: pack.photos } });
        }
      })
      .catch(() => {
        // Без картинок игра идёт дальше: ошибку чтения покажет список пакетов.
      });
    return () => {
      alive = false;
    };
  }, [leagueId, stored, packs]);

  // Пока новая лига читается, картинки прежней не показываются.
  return stored && art.id === leagueId ? art.art : NO_ART;
}

export function useLeagues(): LeaguesApi {
  const [packs, setPacks] = useState<readonly LeaguePackInfo[]>([]);
  const [note, setNote] = useState('');

  const refresh = useCallback(() => {
    platform()
      .leagues.list()
      .then(setPacks)
      .catch((error: unknown) => setNote(errorText(error)));
  }, []);

  useEffect(refresh, [refresh]);

  const importFile = useCallback(
    async (file: File) => {
      try {
        const { dataset, stored } = importLeaguePack(new Uint8Array(await file.arrayBuffer()));
        await platform().leagues.write(stored);
        setNote(t('leagues.loaded', { name: dataset.name }));
        refresh();
        return dataset;
      } catch (error) {
        setNote(errorText(error));
        return undefined;
      }
    },
    [refresh],
  );

  const remove = useCallback(
    (id: string) => {
      platform()
        .leagues.remove(id)
        .then(() => {
          setNote(t('leagues.removed', { id }));
          refresh();
        })
        .catch((error: unknown) => setNote(errorText(error)));
    },
    [refresh],
  );

  const open = useCallback(async (id: string) => {
    try {
      const pack = await platform().leagues.read(id);
      if (pack === null) {
        setNote(t('leagues.notFound', { id }));
        return undefined;
      }
      return parseLeagueDataset(pack.league);
    } catch (error) {
      setNote(errorText(error));
      return undefined;
    }
  }, []);

  return { packs, note, importFile, remove, open };
}
