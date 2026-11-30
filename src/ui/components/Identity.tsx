/**
 * Лицо игрока в интерфейсе: флаг нации, портрет (фото из пакета или
 * процедурный) и имя с флагом. Флаг рядом с именем — украшение с подсказкой:
 * текст ячеек и имена кнопок остаются именем игрока.
 */
import { createContext, useContext } from 'react';
import type { Player } from '@core/index';
import { crestStyle } from '../crest.ts';
import type { FlagStyle } from '../flag.ts';
import { fallbackFlag, flagSvg } from '../flag.ts';
import { portraitStyle, portraitSvg } from '../portrait.ts';
import type { ClubLike } from './Crest.tsx';
import { t } from '../i18n/index.ts';

export interface PlayerArt {
  /** Флаги наций мира карьеры по id нации. */
  readonly flags: ReadonlyMap<string, FlagStyle>;
  /** Фото из пакета по id игрока. */
  readonly photos: Readonly<Record<string, string>>;
}

export const PlayerArtContext = createContext<PlayerArt>({ flags: new Map(), photos: {} });

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const flagCache = new Map<string, string>();

/** Флаг нации: его название — для подписи и подсказки. */
export function useFlag(nationality: string): { readonly name: string; readonly url: string } {
  const style = useContext(PlayerArtContext).flags.get(nationality) ?? fallbackFlag(nationality);
  const key = `${nationality}/${style.pattern}/${style.colors.join()}`;
  let url = flagCache.get(key);
  if (url === undefined) {
    url = svgUrl(flagSvg(style));
    flagCache.set(key, url);
  }
  return { name: style.name, url };
}

export function Flag({
  nationality,
  size = 12,
  decorative = true,
}: {
  readonly nationality: string;
  readonly size?: number;
  readonly decorative?: boolean;
}): React.JSX.Element {
  const flag = useFlag(nationality);
  return (
    <img
      className="flag"
      src={flag.url}
      width={Math.round((size * 3) / 2)}
      height={size}
      alt={decorative ? '' : t('common.flag', { name: flag.name })}
      title={flag.name}
      data-nation={nationality}
    />
  );
}

/** Номер на футболке рядом с именем: в составе, на поле и в ленте. */
export function ShirtNumber({ number }: { readonly number: number | undefined }): React.JSX.Element | null {
  if (number === undefined || number === 0) {
    return null;
  }
  return (
    <span className="shirt-number" title={t('common.shirtNumber', { number })} data-number={number}>
      {number}
    </span>
  );
}

const portraitCache = new Map<string, string>();

export function Portrait({
  player,
  club,
  size = 64,
}: {
  readonly player: Pick<Player, 'id' | 'name'>;
  readonly club: ClubLike | undefined;
  readonly size?: number;
}): React.JSX.Element {
  const photo = useContext(PlayerArtContext).photos[player.id];
  const shirt = club === undefined ? '#8a8d91' : crestStyle(club.id, club.shortName).primary;
  const key = `${player.id}/${shirt}`;
  let url = photo ?? portraitCache.get(key);
  if (url === undefined) {
    url = svgUrl(portraitSvg(portraitStyle(player.id, shirt)));
    portraitCache.set(key, url);
  }
  return (
    <img
      className={photo === undefined ? 'portrait' : 'portrait portrait--photo'}
      src={url}
      width={size}
      height={size}
      alt={size >= 48 ? t('common.portrait', { name: player.name }) : ''}
      data-photo={photo === undefined ? undefined : 'pack'}
    />
  );
}
