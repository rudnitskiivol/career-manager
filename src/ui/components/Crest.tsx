/**
 * Эмблема клуба: SVG по процедурному стилю из ui/crest.ts, вставленный как
 * картинка. Инициалы внутри SVG-разметки попали бы в текст ячеек и строк
 * таблиц — и в то, что читает экранная читалка рядом с именем клуба.
 */
import { createContext, useContext } from 'react';
import type { CrestPattern, CrestShape, CrestStyle } from '../crest.ts';
import { crestStyle } from '../crest.ts';
import { t } from '../i18n/index.ts';

export interface ClubLike {
  readonly id: string;
  readonly shortName: string;
  readonly name: string;
}

export interface CrestProps {
  readonly club: ClubLike;
  /** Высота в пикселях; ширина пропорциональна. */
  readonly size?: number;
  /** Эмблема рядом с именем клуба — украшение, отдельная — картинка с подписью. */
  readonly decorative?: boolean;
}

const OUTLINE: Record<CrestShape, string> = {
  shield: 'M3 3 H37 V24 C37 36 28 42 20 46 C12 42 3 36 3 24 Z',
  round: 'M20 3 A21 21 0 1 1 19.99 3 Z',
  diamond: 'M20 2 L38 24 L20 46 L2 24 Z',
  square: 'M8 4 H32 Q37 4 37 9 V39 Q37 44 32 44 H8 Q3 44 3 39 V9 Q3 4 8 4 Z',
};

function patternSvg(pattern: CrestPattern, color: string): string {
  switch (pattern) {
    case 'plain':
      return '';
    case 'stripes':
      return [8, 18, 28].map((x) => `<rect x="${x}" y="0" width="5" height="48" fill="${color}"/>`).join('');
    case 'hoops':
      return [6, 18, 30, 42].map((y) => `<rect x="0" y="${y}" width="40" height="5" fill="${color}"/>`).join('');
    case 'sash':
      return `<path d="M-4 10 L10 -4 L44 34 L30 48 Z" fill="${color}"/>`;
    case 'halves':
      return `<rect x="20" y="0" width="20" height="48" fill="${color}"/>`;
  }
}

/** Меньше этой высоты инициалы не читаются и закрывают узор: рисуется только знак. */
const INITIALS_MIN_SIZE = 32;

function crestSvg(style: CrestStyle, initials: boolean): string {
  const outline = OUTLINE[style.shape];
  if (!initials) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48">',
      `<defs><clipPath id="c"><path d="${outline}"/></clipPath></defs>`,
      `<g clip-path="url(#c)"><rect width="40" height="48" fill="${style.primary}"/>`,
      patternSvg(style.pattern, style.secondary),
      '</g>',
      `<path d="${outline}" fill="none" stroke="rgba(127,127,127,0.6)" stroke-width="2"/>`,
      '</svg>',
    ].join('');
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48">',
    `<defs><clipPath id="c"><path d="${outline}"/></clipPath></defs>`,
    `<g clip-path="url(#c)"><rect width="40" height="48" fill="${style.primary}"/>`,
    patternSvg(style.pattern, style.secondary),
    // Подложка под инициалы: узор не мешает читать их на любом размере.
    `<rect x="4" y="17" width="32" height="14" rx="3" fill="${style.primary}" opacity="0.92"/></g>`,
    `<path d="${outline}" fill="none" stroke="rgba(127,127,127,0.6)" stroke-width="1.5"/>`,
    `<text x="20" y="27.5" text-anchor="middle" font-size="11" font-weight="800" `,
    `font-family="system-ui, Segoe UI, sans-serif" fill="${style.ink}">${style.initials}</text>`,
    '</svg>',
  ].join('');
}

const cache = new Map<string, string>();

/** data:-адрес эмблемы; строится один раз на клуб и вариант. */
export function crestUrl(club: ClubLike, size: number): string {
  const initials = size >= INITIALS_MIN_SIZE;
  const key = `${club.id}/${club.shortName}/${initials}`;
  let url = cache.get(key);
  if (url === undefined) {
    const svg = crestSvg(crestStyle(club.id, club.shortName), initials);
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    cache.set(key, url);
  }
  return url;
}

/** Загруженные эмблемы лиги карьеры по id клуба; у клуба без своей — процедурная. */
export const LogosContext = createContext<Readonly<Record<string, string>>>({});

export function Crest({ club, size = 24, decorative = true }: CrestProps): React.JSX.Element {
  const logo = useContext(LogosContext)[club.id];
  return (
    <img
      className={logo === undefined ? 'crest' : 'crest crest--logo'}
      src={logo ?? crestUrl(club, size)}
      width={Math.round((size * 40) / 48)}
      height={size}
      alt={decorative ? '' : t('common.crest', { name: club.name })}
    />
  );
}

/** Имя клуба с эмблемой: для таблиц, плиток и заголовков. */
export function ClubName({
  club,
  short = false,
  size = 20,
}: {
  readonly club: ClubLike | undefined;
  readonly short?: boolean;
  readonly size?: number;
}): React.JSX.Element {
  if (club === undefined) {
    return <></>;
  }
  return (
    <span className="club-name">
      <Crest club={club} size={size} />
      <span>{short ? club.shortName : club.name}</span>
    </span>
  );
}
