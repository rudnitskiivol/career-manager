/**
 * Трансферные действия игрока над сезоном. Ответ на входящее предложение и
 * собственное предложение другому клубу — обе операции детерминированы: PRNG
 * не трогается, поэтому календарь и матчи не сдвигаются от похода на рынок.
 */
import type { ClubId, Player, PlayerId } from '../model/types.ts';
import { applyDeal } from '../transfer/apply.ts';
import { dealOfOffer, respondToOffer } from '../transfer/offer.ts';
import type {
  OfferVerdict,
  PlayerList,
  TransferKind,
  TransferOffer,
  TransferState,
} from '../transfer/types.ts';
import { offerId, withoutPlayer } from '../transfer/types.ts';
import { isWindowOpen } from '../transfer/window.ts';
import { priceOf, wageDemand } from '../transfer/value.ts';
import type { ContractOffer, Talk, TalkReply } from '../transfer/talks.ts';
import { bidToClub, isBlocked, newTalk, offerContract, TALK_BLOCK_DAYS } from '../transfer/talks.ts';
import type { SeasonState } from './season.ts';
import { repriceOffer, resolveOffer } from './mail.ts';
import type { HaggleReply } from '../transfer/haggle.ts';
import { askBuyer } from '../transfer/haggle.ts';

export interface OfferOutcome {
  readonly season: SeasonState;
  readonly verdict: OfferVerdict;
}

function withoutOffer(transfer: TransferState, id: string): TransferState {
  return { ...transfer, incoming: transfer.incoming.filter((offer) => offer.id !== id) };
}

/**
 * Игрок ушёл из клуба тренера: остальные предложения по нему снимаются, их
 * письма просрочены, из списков он пропадает.
 */
export function forgetPlayer(state: SeasonState, playerId: PlayerId): SeasonState {
  return {
    ...state,
    transfer: withoutPlayer(state.transfer, playerId),
    mail: state.transfer.incoming
      .filter((offer) => offer.playerId === playerId)
      .reduce((mail, offer) => resolveOffer(mail, offer.id, 'expired'), state.mail),
  };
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
 * дедлайна окна принять уже нельзя — предложение снимается. Так же, если
 * покупатель успел потратить деньги на других: в долг клубы не покупают.
 */
export function acceptIncoming(state: SeasonState, id: string): SeasonState {
  const offer = incomingOffer(state, id);
  if (offer === undefined) {
    return state;
  }
  const buyer = state.world.clubs.find((club) => club.id === offer.toClubId);
  const payable = buyer !== undefined && offer.fee <= buyer.budget.transfer;
  const deal = isWindowOpen(state.date) && payable ? dealOfOffer(state.world, offer) : undefined;
  if (deal === undefined) {
    return {
      ...state,
      transfer: withoutOffer(state.transfer, id),
      mail: resolveOffer(state.mail, id, 'expired'),
    };
  }
  const left = forgetPlayer(
    { ...state, transfer: withoutOffer(state.transfer, id), mail: resolveOffer(state.mail, id, 'accepted') },
    offer.playerId,
  );
  return {
    ...left,
    world: applyDeal(state.world, deal),
    transfer: { ...left.transfer, deals: [...left.transfer.deals, deal] },
  };
}

export interface HaggleOutcome {
  readonly season: SeasonState;
  readonly reply: HaggleReply;
}

/**
 * Запросить за игрока больше, чем предлагает покупатель. Согласие исполняет
 * сделку сразу: запрос — слово клуба. Поднятая сумма ждёт ответа как прежде.
 */
export function haggleIncoming(state: SeasonState, id: string, ask: number): HaggleOutcome {
  const offer = incomingOffer(state, id);
  if (offer === undefined) {
    return { season: state, reply: { kind: 'closed', reason: 'missing' } };
  }
  const step = askBuyer(state.world, offer, ask, state.date);
  if (step.reply.kind === 'closed') {
    return { season: state, reply: step.reply };
  }
  if (step.reply.kind === 'walked-away') {
    return {
      season: {
        ...state,
        transfer: withoutOffer(state.transfer, id),
        mail: resolveOffer(state.mail, id, 'withdrawn'),
      },
      reply: step.reply,
    };
  }
  const priced: SeasonState = {
    ...state,
    transfer: {
      ...state.transfer,
      incoming: state.transfer.incoming.map((one) => (one.id === id ? step.offer : one)),
    },
    mail: repriceOffer(state.mail, id, step.offer.fee),
  };
  return { season: step.reply.kind === 'agreed' ? acceptIncoming(priced, id) : priced, reply: step.reply };
}

/** Свой игрок, которым клуб тренера распоряжается: арендованный принадлежит другому клубу. */
function ownPlayer(state: SeasonState, playerId: PlayerId): Player | undefined {
  return state.world.clubs
    .find((club) => club.id === state.managedClubId)
    ?.squad.find((one) => one.id === playerId && one.loan === undefined);
}

const LIST_KEY = { sale: 'saleList', loan: 'loanList' } as const;

/**
 * Выставить своего игрока на продажу или в аренду либо снять. Выставленный
 * открыт для предложений: запрет снимается сам. Пришедшие предложения при
 * снятии остаются — на них ещё можно ответить.
 */
export function setListed(state: SeasonState, playerId: PlayerId, list: PlayerList, listed: boolean): SeasonState {
  const key = LIST_KEY[list];
  const current = state.transfer[key];
  if (ownPlayer(state, playerId) === undefined || current.includes(playerId) === listed) {
    return state;
  }
  const others = current.filter((id) => id !== playerId);
  return {
    ...state,
    transfer: {
      ...state.transfer,
      blocked: listed ? state.transfer.blocked.filter((id) => id !== playerId) : state.transfer.blocked,
      [key]: listed ? [...others, playerId] : others,
    },
  };
}

/**
 * Закрыть или открыть игрока своего клуба для предложений. Закрытый снимается
 * со списков на продажу и в аренду. Уже пришедшие по
 * нему снимаются отказом: иначе «закрыт» спорило бы с письмом, ждущим ответа.
 * Арендованного закрыть нельзя — он принадлежит другому клубу.
 */
export function setOffersBlocked(state: SeasonState, playerId: PlayerId, blocked: boolean): SeasonState {
  if (ownPlayer(state, playerId) === undefined || state.transfer.blocked.includes(playerId) === blocked) {
    return state;
  }
  const without = (ids: readonly PlayerId[]) => ids.filter((id) => id !== playerId);
  const others = without(state.transfer.blocked);
  const next: SeasonState = {
    ...state,
    transfer: blocked
      ? {
          ...state.transfer,
          blocked: [...others, playerId],
          saleList: without(state.transfer.saleList),
          loanList: without(state.transfer.loanList),
        }
      : { ...state.transfer, blocked: others },
  };
  return blocked
    ? state.transfer.incoming
        .filter((offer) => offer.playerId === playerId)
        .reduce((current, offer) => rejectIncoming(current, offer.id), next)
    : next;
}

/** Клуб-владелец игрока; undefined — игрока нет ни в одном составе. */
export function ownerOf(state: SeasonState, playerId: PlayerId): ClubId | undefined {
  return state.world.clubs.find((club) => club.squad.some((one) => one.id === playerId))?.id;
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
  const seller = state.world.clubs.find((club) => club.id === sellerId);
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
  const verdict = respondToOffer(state.world, offer);
  const nextOfferNo = state.transfer.nextOfferNo + 1;
  if (verdict.status !== 'accepted') {
    return { season: { ...state, transfer: { ...state.transfer, nextOfferNo } }, verdict };
  }
  const deal = dealOfOffer(state.world, offer);
  if (deal === undefined) {
    return {
      season: { ...state, transfer: { ...state.transfer, nextOfferNo } },
      verdict: { status: 'rejected', reason: 'missing' },
    };
  }
  return {
    season: {
      ...state,
      world: applyDeal(state.world, deal),
      transfer: { ...state.transfer, deals: [...state.transfer.deals, deal], nextOfferNo },
    },
    verdict,
  };
}

/** Добавить игрока в шортлист или убрать из него. */
export function toggleShortlist(state: SeasonState, playerId: PlayerId): SeasonState {
  const listed = state.shortlist.includes(playerId);
  if (!listed && ownerOf(state, playerId) === undefined) {
    return state;
  }
  return {
    ...state,
    shortlist: listed ? state.shortlist.filter((id) => id !== playerId) : [...state.shortlist, playerId],
  };
}

export interface TalkOutcome {
  readonly season: SeasonState;
  readonly reply: TalkReply;
  readonly talk?: Talk;
}

function withTalk(state: SeasonState, talk: Talk): SeasonState {
  const known = state.transfer.talks.some((one) => one.id === talk.id);
  const talks = known
    ? state.transfer.talks.map((one) => (one.id === talk.id ? talk : one))
    : [...state.transfer.talks, talk];
  return { ...state, transfer: { ...state.transfer, talks } };
}

/** Переговоры тренера по игроку; undefined — их не было. */
export function talkFor(state: SeasonState, playerId: PlayerId): Talk | undefined {
  return state.transfer.talks.find((talk) => talk.playerId === playerId);
}

/**
 * Ставка клубу-владельцу. Первая ставка открывает переговоры; ставка другого
 * вида (аренда вместо покупки) начинает их заново, если они не сорваны.
 */
export function bidToOwner(
  state: SeasonState,
  playerId: PlayerId,
  kind: TransferKind,
  fee: number,
  sellOnPct: number,
): TalkOutcome {
  const sellerId = ownerOf(state, playerId);
  const seller = state.world.clubs.find((club) => club.id === sellerId);
  const player = seller?.squad.find((one) => one.id === playerId);
  if (seller === undefined || player === undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'missing' } };
  }
  const existing = talkFor(state, playerId);
  const reuse =
    existing !== undefined &&
    existing.fromClubId === seller.id &&
    (existing.kind === kind || isBlocked(existing, state.date));
  let current = state;
  let talk: Talk;
  if (reuse) {
    talk = existing;
  } else {
    const fresh = newTalk(`talk-${String(state.transfer.nextOfferNo).padStart(4, '0')}`, kind, player, seller);
    // Смена вида сделки у того же клуба не возвращает ему терпение.
    const heard = existing !== undefined && existing.fromClubId === seller.id && existing.stage === 'club' ? existing.rounds : 0;
    talk = { ...fresh, rounds: heard };
    const talks = state.transfer.talks.filter((one) => one.playerId !== playerId);
    current = { ...state, transfer: { ...state.transfer, talks, nextOfferNo: state.transfer.nextOfferNo + 1 } };
  }
  const step = bidToClub(current.world, talk, current.managedClubId, fee, sellOnPct, current.date);
  // Формальный отказ на первой же ставке — переговоры не начались и в центре не висят.
  if (!reuse && step.reply.kind === 'rejected' && step.reply.reason !== 'price') {
    return { season: state, reply: step.reply };
  }
  return { season: withTalk(current, step.talk), reply: step.reply, talk: step.talk };
}

/** Контракт игроку после согласия клуба; согласие игрока исполняет сделку. */
export function offerTerms(state: SeasonState, talkId: string, terms: ContractOffer): TalkOutcome {
  const talk = state.transfer.talks.find((one) => one.id === talkId);
  if (talk === undefined) {
    return { season: state, reply: { kind: 'rejected', reason: 'missing' } };
  }
  const step = offerContract(state.world, talk, state.managedClubId, terms, state.date, state.seasonNo);
  if (step.deal === undefined) {
    return { season: withTalk(state, step.talk), reply: step.reply, talk: step.talk };
  }
  const talks = state.transfer.talks.filter((one) => one.id !== talkId);
  return {
    season: {
      ...state,
      world: applyDeal(state.world, step.deal),
      transfer: { ...state.transfer, talks, deals: [...state.transfer.deals, step.deal] },
    },
    reply: step.reply,
  };
}

/**
 * Прекратить переговоры: они срываются, как при кончившемся терпении, и
 * закрывают дорогу к игроку на ту же неделю. Иначе «прервать и начать
 * заново» возвращало клубу полное терпение.
 */
export function cancelTalk(state: SeasonState, talkId: string): SeasonState {
  const talk = state.transfer.talks.find((one) => one.id === talkId);
  if (talk === undefined || isBlocked(talk, state.date)) {
    return state;
  }
  const failed: Talk = { ...talk, stage: 'failed', blockedUntil: state.date + TALK_BLOCK_DAYS };
  return withTalk(state, failed);
}
