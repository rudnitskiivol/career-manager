/**
 * Трансферные действия игрока над сезоном. Ответ на входящее предложение и
 * собственное предложение другому клубу — обе операции детерминированы: PRNG
 * не трогается, поэтому календарь и матчи не сдвигаются от похода на рынок.
 */
import type { ClubId, PlayerId } from '../model/types.ts';
import { applyDeal } from '../transfer/apply.ts';
import { dealOfOffer, respondToOffer } from '../transfer/offer.ts';
import type {
  OfferVerdict,
  TransferKind,
  TransferOffer,
  TransferState,
} from '../transfer/types.ts';
import { offerId } from '../transfer/types.ts';
import { isWindowOpen } from '../transfer/window.ts';
import { priceOf, wageDemand } from '../transfer/value.ts';
import type { SeasonState } from './season.ts';
import { resolveOffer } from './mail.ts';

export interface OfferOutcome {
  readonly season: SeasonState;
  readonly verdict: OfferVerdict;
}

function withoutOffer(transfer: TransferState, id: string): TransferState {
  return { ...transfer, incoming: transfer.incoming.filter((offer) => offer.id !== id) };
}

/** Входящее предложение по номеру; undefined — предложение уже снято. */
export function incomingOffer(state: SeasonState, id: string): TransferOffer | undefined {
  return state.transfer.incoming.find((offer) => offer.id === id);
}

/** Игрок отклоняет входящее предложение: оно снимается, письмо закрывается отказом. */
export function rejectIncoming(state: SeasonState, id: string): SeasonState {
  return {
    ...state,
    transfer: withoutOffer(state.transfer, id),
    mail: resolveOffer(state.mail, id, 'rejected'),
  };
}

/**
 * Игрок принимает входящее предложение: сделка исполняется сразу. После
 * дедлайна окна принять уже нельзя — предложение снимается.
 */
export function acceptIncoming(state: SeasonState, id: string): SeasonState {
  const offer = incomingOffer(state, id);
  if (offer === undefined) {
    return state;
  }
  const deal = isWindowOpen(state.date) ? dealOfOffer(state.league, offer) : undefined;
  if (deal === undefined) {
    return {
      ...state,
      transfer: withoutOffer(state.transfer, id),
      mail: resolveOffer(state.mail, id, 'expired'),
    };
  }
  const transfer = withoutOffer(state.transfer, id);
  return {
    ...state,
    league: applyDeal(state.league, deal),
    transfer: { ...transfer, deals: [...transfer.deals, deal] },
    mail: resolveOffer(state.mail, id, 'accepted'),
  };
}

/** Клуб-владелец игрока; undefined — игрока нет ни в одном составе. */
export function ownerOf(state: SeasonState, playerId: PlayerId): ClubId | undefined {
  return state.league.clubs.find((club) => club.squad.some((one) => one.id === playerId))?.id;
}

/**
 * Предложение от клуба игрока. Сумма и зарплата не задаются вручную: берутся
 * запрос владельца и запрос игрока, поэтому ответ зависит только от бюджета
 * и лимитов составов.
 */
export function makeOffer(
  state: SeasonState,
  playerId: PlayerId,
  kind: TransferKind,
): OfferOutcome {
  const sellerId = ownerOf(state, playerId);
  const seller = state.league.clubs.find((club) => club.id === sellerId);
  const player = seller?.squad.find((one) => one.id === playerId);
  if (seller === undefined || player === undefined) {
    return { season: state, verdict: { status: 'rejected', reason: 'missing' } };
  }
  const offer: TransferOffer = {
    id: offerId(state.transfer.nextOfferNo),
    kind,
    playerId,
    fromClubId: seller.id,
    toClubId: state.managedClubId,
    fee: priceOf(kind, player, seller),
    wage: wageDemand(player),
    day: state.date,
  };
  const verdict = respondToOffer(state.league, offer);
  const nextOfferNo = state.transfer.nextOfferNo + 1;
  if (verdict.status !== 'accepted') {
    return { season: { ...state, transfer: { ...state.transfer, nextOfferNo } }, verdict };
  }
  const deal = dealOfOffer(state.league, offer);
  if (deal === undefined) {
    return {
      season: { ...state, transfer: { ...state.transfer, nextOfferNo } },
      verdict: { status: 'rejected', reason: 'missing' },
    };
  }
  return {
    season: {
      ...state,
      league: applyDeal(state.league, deal),
      transfer: { ...state.transfer, deals: [...state.transfer.deals, deal], nextOfferNo },
    },
    verdict,
  };
}
