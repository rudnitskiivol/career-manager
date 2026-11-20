/**
 * Процедурный портрет игрока: тон кожи, причёска, цвет волос и борода от id
 * игрока, футболка — в цвет клуба. Лицо у игрока на всю карьеру, меняется
 * только форма при переходе. Портрет — только интерфейс, ядро о нём не знает.
 */
import { createRng, seedFromString } from '@core/index';

export const SKIN_TONES = ['#f3d2b8', '#e8b796', '#d39a72', '#b07650', '#8a5634', '#5e3a22'] as const;
export const HAIR_COLORS = ['#1c1410', '#3b2617', '#6b4425', '#a8763d', '#d8b56a', '#8f8f8f'] as const;
export const HAIR_STYLES = ['short', 'crop', 'long', 'curly', 'bald', 'mohawk'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export interface PortraitStyle {
  readonly skin: string;
  readonly hair: string;
  readonly hairStyle: HairStyle;
  readonly beard: boolean;
  readonly shirt: string;
}

export function portraitStyle(playerId: string, shirt: string): PortraitStyle {
  const rng = createRng(seedFromString(`face:${playerId}`));
  const skin = SKIN_TONES[rng.nextInt(0, SKIN_TONES.length - 1)] as string;
  const hairStyle = HAIR_STYLES[rng.nextInt(0, HAIR_STYLES.length - 1)] as HairStyle;
  const hair = HAIR_COLORS[rng.nextInt(0, HAIR_COLORS.length - 1)] as string;
  const beard = rng.nextInt(1, 100) <= 25;
  return { skin, hair, hairStyle, beard, shirt };
}

function hairSvg(style: HairStyle, color: string): string {
  switch (style) {
    case 'short':
      return `<path d="M19 27 C19 14 45 14 45 27 C42 21 22 21 19 27 Z" fill="${color}"/>`;
    case 'crop':
      return `<path d="M20 25 C21 16 43 16 44 25 C40 22 24 22 20 25 Z" fill="${color}" opacity="0.85"/>`;
    case 'long':
      return `<path d="M17 40 C14 14 50 14 47 40 L44 40 C44 25 40 22 32 22 C24 22 20 25 20 40 Z" fill="${color}"/>`;
    case 'curly':
      return [20, 26, 32, 38, 44]
        .map((x, index) => `<circle cx="${x}" cy="${index % 2 === 0 ? 21 : 18}" r="5" fill="${color}"/>`)
        .join('');
    case 'bald':
      return '';
    case 'mohawk':
      return `<path d="M29 25 L30 11 L34 11 L35 25 Z" fill="${color}"/>`;
  }
}

/** SVG портрета 64×64. */
export function portraitSvg(style: PortraitStyle): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    '<rect width="64" height="64" fill="#2a3340"/>',
    `<path d="M6 64 C8 50 20 46 32 46 C44 46 56 50 58 64 Z" fill="${style.shirt}"/>`,
    `<rect x="27" y="38" width="10" height="10" fill="${style.skin}"/>`,
    `<ellipse cx="32" cy="30" rx="13" ry="15" fill="${style.skin}"/>`,
    style.beard
      ? `<path d="M20 32 C21 46 43 46 44 32 C42 40 22 40 20 32 Z" fill="${style.hair}" opacity="0.9"/>`
      : '',
    hairSvg(style.hairStyle, style.hair),
    '<circle cx="27" cy="30" r="1.4" fill="#1a1a1a"/><circle cx="37" cy="30" r="1.4" fill="#1a1a1a"/>',
    '<path d="M28 37 Q32 39 36 37" stroke="#5a3020" stroke-width="1.2" fill="none"/>',
    '</svg>',
  ].join('');
}
