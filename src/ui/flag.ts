/**
 * Процедурный флаг нации: цвета и узор из данных (`nations` датасета). Нации
 * без записи — страны старых пакетов и сейвов — получают цвета от id, как
 * эмблемы клубов. Эмодзи-флаги не годятся: Windows их не рисует.
 */
import type { FlagPattern, LeagueDataset, World } from '@core/index';
import { createRng, FLAG_PATTERNS, seedFromString } from '@core/index';
import { contrast, CREST_COLORS, MIN_PAIR_CONTRAST } from './crest.ts';
import { dataName } from './i18n/index.ts';

export interface FlagStyle {
  readonly name: string;
  readonly colors: readonly string[];
  readonly pattern: FlagPattern;
}

/** Флаг нации без записи в данных: детерминирован по id. */
export function fallbackFlag(id: string, name = id): FlagStyle {
  const rng = createRng(seedFromString(`flag:${id}`));
  const first = CREST_COLORS[rng.nextInt(0, CREST_COLORS.length - 1)] as string;
  const pairs = CREST_COLORS.filter((color) => contrast(color, first) >= MIN_PAIR_CONTRAST);
  const second = pairs[rng.nextInt(0, pairs.length - 1)] as string;
  const pattern = FLAG_PATTERNS[rng.nextInt(0, FLAG_PATTERNS.length - 1)] as FlagPattern;
  return { name, colors: [first, second], pattern };
}

/** Флаги всех наций мира по id: из данных, иначе — по стране с тем же id. */
export function nationFlags(dataset: LeagueDataset, world: Pick<World, 'countries'>): Map<string, FlagStyle> {
  const flags = new Map<string, FlagStyle>();
  for (const country of world.countries) {
    flags.set(country.id, fallbackFlag(country.id, dataName('country', country.id, country.name)));
  }
  for (const nation of dataset.nations ?? []) {
    flags.set(nation.id, { name: dataName('nation', nation.id, nation.name), colors: nation.colors, pattern: nation.pattern });
  }
  return flags;
}

/** SVG флага 3:2. Узор раскладывает цвета по порядку. */
export function flagSvg(style: FlagStyle): string {
  const [a, b, c = style.colors[0]] = style.colors as [string, string, string?];
  let body: string;
  switch (style.pattern) {
    case 'horizontal':
      body =
        style.colors.length === 3
          ? `<rect width="30" height="7" fill="${a}"/><rect y="7" width="30" height="6" fill="${b}"/><rect y="13" width="30" height="7" fill="${c}"/>`
          : `<rect width="30" height="10" fill="${a}"/><rect y="10" width="30" height="10" fill="${b}"/>`;
      break;
    case 'vertical':
      body =
        style.colors.length === 3
          ? `<rect width="10" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/><rect x="20" width="10" height="20" fill="${c}"/>`
          : `<rect width="15" height="20" fill="${a}"/><rect x="15" width="15" height="20" fill="${b}"/>`;
      break;
    case 'nordic':
      body =
        `<rect width="30" height="20" fill="${a}"/><rect x="8" width="5" height="20" fill="${b}"/><rect y="7.5" width="30" height="5" fill="${b}"/>` +
        (style.colors.length === 3
          ? `<rect x="9.5" width="2" height="20" fill="${c}"/><rect y="9" width="30" height="2" fill="${c}"/>`
          : '');
      break;
    case 'cross':
      // Прямой крест по центру; третий цвет — узкая кайма креста.
      body =
        `<rect width="30" height="20" fill="${a}"/>` +
        (style.colors.length === 3
          ? `<rect x="12" width="6" height="20" fill="${c}"/><rect y="7" width="30" height="6" fill="${c}"/>`
          : '') +
        `<rect x="13" width="4" height="20" fill="${b}"/><rect y="8" width="30" height="4" fill="${b}"/>`;
      break;
    case 'disc':
      // Круг по центру; третий цвет — кольцо вокруг круга.
      body =
        `<rect width="30" height="20" fill="${a}"/>` +
        (style.colors.length === 3 ? `<circle cx="15" cy="10" r="7" fill="${c}"/>` : '') +
        `<circle cx="15" cy="10" r="5.5" fill="${b}"/>`;
      break;
    case 'diagonal':
      body =
        `<rect width="30" height="20" fill="${a}"/><path d="M0 20 L30 0 L30 20 Z" fill="${b}"/>` +
        (style.colors.length === 3 ? `<path d="M0 17 L25.5 0 L30 0 L30 3 L4.5 20 L0 20 Z" fill="${c}"/>` : '');
      break;
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20">',
    body,
    '<rect x="0.5" y="0.5" width="29" height="19" fill="none" stroke="rgba(127,127,127,0.55)"/>',
    '</svg>',
  ].join('');
}
