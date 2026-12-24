/**
 * Что останавливает время — выбор тренера, как «Advancement Interruption» в FC.
 * Правила не меняют ход сезона: дни и матчи те же, меняется только место, где
 * «Продолжить» и «До события» отдают управление. Предложения работы, увольнение
 * и горящее обещание останавливают всегда: пропустить их нельзя.
 */
import type { PlayerId } from '../model/types.ts';
import type { MailKind } from './mail.ts';

/** `all` — любое предложение, `starters` — только по игроку основы, `none` — никакое. */
export const OFFER_STOPS = ['all', 'starters', 'none'] as const;

export type OfferStop = (typeof OFFER_STOPS)[number];

/**
 * `all` — всегда, `continue` — только у «Продолжить», `none` — никогда.
 * Пресса приходит после каждого второго тура: на ней «До события» стало бы
 * «следующим туром», поэтому у неё отдельное среднее значение.
 */
export const PRESS_STOPS = ['all', 'continue', 'none'] as const;

export type PressStop = (typeof PRESS_STOPS)[number];

export interface StopRules {
  readonly offers: OfferStop;
  readonly press: PressStop;
  /** Просьбы игроков о месте в составе. */
  readonly requests: boolean;
  /** Долгая травма игрока основы. */
  readonly injuries: boolean;
  /** Открытие и последний день трансферного окна. */
  readonly window: boolean;
}

export const DEFAULT_STOP_RULES: StopRules = {
  offers: 'starters',
  press: 'continue',
  requests: true,
  injuries: true,
  window: true,
};

/** Правила для «До события»: пресса «только у «Продолжить»» здесь молчит. */
export function eventRules(rules: StopRules): StopRules {
  return rules.press === 'continue' ? { ...rules, press: 'none' } : rules;
}

/** Останавливает ли письмо, которое ждёт ответа. */
export function letterStops(
  letter: { readonly kind: MailKind; readonly dueDay?: number; readonly playerId?: PlayerId },
  rules: StopRules,
  starters: ReadonlySet<PlayerId>,
): boolean {
  if (letter.dueDay === undefined) {
    return false;
  }
  switch (letter.kind) {
    case 'offer-received':
      return (
        rules.offers === 'all' ||
        (rules.offers === 'starters' && letter.playerId !== undefined && starters.has(letter.playerId))
      );
    case 'press-conference':
      return rules.press !== 'none';
    case 'player-request':
      return rules.requests;
    default:
      return true;
  }
}
