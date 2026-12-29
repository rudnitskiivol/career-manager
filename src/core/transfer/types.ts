/**
 * Модели трансферного рынка. Предложение — намерение, сделка — уже состоявшийся
 * переход. Причина ответа передаётся кодом: текст для игрока собирает интерфейс.
 */
import type { ClubId, PlayerId, SquadRole } from '../model/types.ts';
import type { Talk } from './talks.ts';

export const TRANSFER_KINDS = ['buy', 'loan'] as const;

export type TransferKind = (typeof TRANSFER_KINDS)[number];

export const OFFER_STATUSES = ['accepted', 'countered', 'rejected'] as const;

export type OfferStatus = (typeof OFFER_STATUSES)[number];

/**
 * Код ответа клуба-владельца. `ok` — препятствий нет;
 * `price` — мало денег, `salary` — мало игроку, `budget` и `wage` — у покупателя,
 * `squad-small` и `squad-full` — лимиты состава, `window` — окно закрыто,
 * `missing` — игрока или клуба нет в лиге, `loan-*` — владелец не отдаёт в
 * аренду: нужен самому, соперник по дивизиону, у арендатора не тот уровень.
 */
export const OFFER_REASONS = [
  'ok',
  'price',
  'salary',
  'budget',
  'wage',
  'squad-small',
  'squad-full',
  'step-down',
  'window',
  'missing',
  'retiring',
  'loan-key',
  'loan-rival',
  'loan-level',
] as const;

export type OfferReason = (typeof OFFER_REASONS)[number];

export interface TransferOffer {
  readonly id: string;
  readonly kind: TransferKind;
  readonly playerId: PlayerId;
  /** Клуб-владелец. */
  readonly fromClubId: ClubId;
  /** Клуб-покупатель. */
  readonly toClubId: ClubId;
  /** Сумма отступных в евро; у аренды — плата за аренду. */
  readonly fee: number;
  /** Предлагаемая игроку зарплата в евро в неделю. */
  readonly wage: number;
  /** Игровой день, в который предложение сделано. */
  readonly day: number;
  /** Торг тренера с покупателем: первая сумма и выслушанные запросы; нет, пока не торговались. */
  readonly haggle?: OfferHaggle;
}

export interface OfferHaggle {
  readonly opening: number;
  readonly rounds: number;
}

export interface OfferVerdict {
  readonly status: OfferStatus;
  readonly reason: OfferReason;
  /** Сумма, на которую владелец согласится; только при торге. */
  readonly counterFee?: number;
}

export interface TransferDeal {
  /** Игровой день сделки. */
  readonly day: number;
  readonly kind: TransferKind;
  readonly playerId: PlayerId;
  /** Имя на момент сделки: лента переходов читается без обхода составов. */
  readonly playerName: string;
  readonly fromClubId: ClubId;
  readonly toClubId: ClubId;
  readonly fee: number;
  readonly wage: number;
  /** Условия контракта по переговорам тренера; у сделок ИИ отсутствуют. */
  readonly terms?: DealTerms;
}

export interface DealTerms {
  readonly untilSeason: number;
  readonly role: SquadRole;
  readonly releaseClause?: number;
  /** Процент от перепродажи в пользу продавца, 0 — без него. */
  readonly sellOnPct: number;
  /** Подъёмные игроку: уходят из трансферного бюджета покупателя. */
  readonly bonus: number;
}

export interface TransferState {
  /** Предложения по игрокам клуба игрока, ждут ответа. */
  readonly incoming: readonly TransferOffer[];
  /** Состоявшиеся переходы в порядке дат. */
  readonly deals: readonly TransferDeal[];
  /** Номер следующего предложения: идентификаторы обязаны быть воспроизводимы. */
  readonly nextOfferNo: number;
  /** Переговоры тренера; закрытие окна их обрывает. */
  readonly talks: readonly Talk[];
  /** Игроки клуба тренера, по которым предложения не принимаются («Block Offers» в FC). */
  readonly blocked: readonly PlayerId[];
  /** Игроки клуба тренера, выставленные на продажу («Transfer List» в FC). */
  readonly saleList: readonly PlayerId[];
  /** Игроки клуба тренера, которых он готов отдать в аренду («Loan List»); можно быть в обоих списках. */
  readonly loanList: readonly PlayerId[];
}

export const EMPTY_TRANSFER_STATE: TransferState = {
  incoming: [],
  deals: [],
  nextOfferNo: 1,
  talks: [],
  blocked: [],
  saleList: [],
  loanList: [],
};

export const PLAYER_LISTS = ['sale', 'loan'] as const;

export type PlayerList = (typeof PLAYER_LISTS)[number];

/** Рынок без игрока, который ушёл из клуба тренера: ни в списках, ни в предложениях его больше нет. */
export function withoutPlayer(transfer: TransferState, playerId: PlayerId): TransferState {
  const others = (ids: readonly PlayerId[]) => ids.filter((id) => id !== playerId);
  return {
    ...transfer,
    incoming: transfer.incoming.filter((offer) => offer.playerId !== playerId),
    blocked: others(transfer.blocked),
    saleList: others(transfer.saleList),
    loanList: others(transfer.loanList),
  };
}

/** Идентификатор предложения по его номеру. */
export function offerId(no: number): string {
  return `offer-${String(no).padStart(4, '0')}`;
}
