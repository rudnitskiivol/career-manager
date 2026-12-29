/**
 * Что останавливает время — выбор тренера, как «Advancement Interruption» в FC.
 * Правила не меняют ход сезона: дни и матчи те же, меняется только место, где
 * «Продолжить» и «До события» отдают управление. Предложения работы, увольнение
 * и горящее обещание останавливают всегда: пропустить их нельзя.
 */
import type { PlayerId } from '../model/types.ts';
import type { MatchAhead } from './keyMatches.ts';
import type { MailKind } from './mail.ts';

/** `all` — любое предложение, `starters` — по игроку основы или выставленному тренером, `none` — никакое. */
export const OFFER_STOPS = ['all', 'starters', 'none'] as const;

export type OfferStop = (typeof OFFER_STOPS)[number];

/**
 * `all` — всегда, `key` — «Продолжить» всегда, «До события» — после громких
 * матчей, `continue` — только у «Продолжить», `none` — никогда. Пресса приходит
 * после каждого второго тура: на каждой «До события» стало бы «следующим туром».
 */
export const PRESS_STOPS = ['all', 'key', 'continue', 'none'] as const;

export type PressStop = (typeof PRESS_STOPS)[number];

/**
 * `all` — перед каждым матчем, `key` — перед важными и на серии поражений,
 * `none` — матчи играются подряд. Тур у «Продолжить» останавливает всегда.
 */
export const MATCH_STOPS = ['all', 'key', 'none'] as const;

export type MatchStop = (typeof MATCH_STOPS)[number];

export interface StopRules {
  readonly matches: MatchStop;
  readonly offers: OfferStop;
  readonly press: PressStop;
  /** Просьбы игроков о месте в составе. */
  readonly requests: boolean;
  /** Долгая травма игрока основы и возвращение того, кто сильнее неё. */
  readonly injuries: boolean;
  /** Открытие и последний день трансферного окна. */
  readonly window: boolean;
}

export const DEFAULT_STOP_RULES: StopRules = {
  matches: 'key',
  offers: 'starters',
  press: 'key',
  requests: true,
  injuries: true,
  window: true,
};

/** Правила для «До события»: средние значения прессы зависят от того, громкий ли был матч. */
export function eventRules(rules: StopRules, loud: boolean): StopRules {
  return rules.press === 'continue' || (rules.press === 'key' && !loud) ? { ...rules, press: 'none' } : rules;
}

/** Останавливает ли матч сегодня (тур) или завтра (кубок, плей-офф). */
export function matchStops(ahead: MatchAhead | undefined, rules: StopRules): boolean {
  return ahead !== undefined && (rules.matches === 'all' || (rules.matches === 'key' && ahead !== 'next'));
}

/** Останавливает ли письмо, которое ждёт ответа. */
export function letterStops(
  letter: { readonly kind: MailKind; readonly dueDay?: number; readonly playerId?: PlayerId },
  rules: StopRules,
  watched: ReadonlySet<PlayerId>,
): boolean {
  if (letter.dueDay === undefined) {
    return false;
  }
  switch (letter.kind) {
    case 'offer-received':
      return (
        rules.offers === 'all' ||
        (rules.offers === 'starters' && letter.playerId !== undefined && watched.has(letter.playerId))
      );
    case 'press-conference':
      return rules.press !== 'none';
    case 'player-request':
      return rules.requests;
    default:
      return true;
  }
}
