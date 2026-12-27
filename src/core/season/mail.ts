/**
 * Почта — накопительная лента событий сезона вместо исчезающих уведомлений.
 * Правило: ничего не исчезает молча. Письмо со сроком ответа по его истечении
 * не удаляется, а помечается просроченным, и связанное предложение снимается.
 * Как и в career/types.ts, в ядре только коды — текст письма собирает интерфейс.
 *
 * Письма выводятся сравнением состояния до и после шага: подсистемам не нужно
 * знать о почте, а событие не теряется, даже если его породил новый код.
 */
import { TRANSFER_REQUEST_MORALE } from './morale.ts';
import type { ClubId, FixtureId, MatchResult, PenaltyScore, PlayerId, Position } from '../model/types.ts';
import type { CareerEventKind, JobOffer } from '../career/types.ts';
import type { DepartureReason } from '../offseason/summary.ts';
import type { TransferDeal, TransferOffer } from '../transfer/types.ts';
import { OFFER_LIFETIME_DAYS } from '../transfer/ai.ts';
import type { TransferWindow } from '../transfer/window.ts';
import { daysLeftInWindow, windowAt } from '../transfer/window.ts';
import { weekday } from '../time/date.ts';
import type { SeasonState } from './season.ts';

export const MAIL_CATEGORIES = ['board', 'transfers', 'squad', 'league'] as const;

export type MailCategory = (typeof MAIL_CATEGORIES)[number];

/**
 * Коды писем. Трансферы: `offer-received` — предложение по игроку клуба,
 * `window-opened`, `window-deadline` (последний день), `window-closed`.
 * Состав: `player-injured`, `player-recovered`, `player-suspended`,
 * `player-departed` (ушёл в межсезонье), `player-request` — просьба о месте в
 * составе, `pledge-kept` и `pledge-broken` — обещание выполнено или нарушено. Лига: `match-result` — матч клуба,
 * `season-summary` — итоги сезона, `cup-result` и `cup-draw` — матч кубка и
 * жребий следующего раунда, `euro-result` и `euro-draw` — матч еврокубка и
 * пара новой стадии. Совет: `objective-set` — задача на сезон,
 * `career-event` — назначение, предупреждение, увольнение, итог задачи,
 * `job-offer` — предложение работы, `press-conference` — пресса ждёт ответа
 * после матча. Академия: `scout-report` — пришёл отчёт скаута (value — сколько
 * найдено), `academy-left` — игрок академии ушёл по возрасту. Трансферы:
 * `release-clause` — ИИ-клуб заплатил отступные и забрал игрока (value — сумма),
 * `scout-player` — скаут рынка закончил отчёт по игроку. Развитие:
 * `dev-position` — игрок освоил позицию по плану (position — какую),
 * `player-retiring` — игрок объявил, что летом завершит карьеру,
 * `development-summary` — итоги развития состава за межсезонье. Контракты:
 * `contracts-expiring` — 1 января, сколько контрактов истекает (value),
 * `pre-contract` — ИИ-клуб (clubId) договорился с игроком о бесплатном переходе.
 * `transfer-request` — игрок недоволен и просит трансфер (value — мораль).
 * `transfer-news` — по понедельникам сделки ИИ-клубов за прошедшую неделю
 * (value — сколько); сами сделки интерфейс берёт из ленты переходов.
 */
export const MAIL_KINDS = [
  'offer-received',
  'window-opened',
  'window-deadline',
  'window-closed',
  'player-injured',
  'player-recovered',
  'player-suspended',
  'player-departed',
  'player-request',
  'pledge-kept',
  'pledge-broken',
  'match-result',
  'cup-result',
  'cup-draw',
  'euro-result',
  'euro-draw',
  'season-summary',
  'division-move',
  'playoff-draw',
  'playoff-result',
  'objective-set',
  'career-event',
  'job-offer',
  'press-conference',
  'scout-report',
  'academy-left',
  'release-clause',
  'scout-player',
  'dev-position',
  'player-retiring',
  'development-summary',
  'contracts-expiring',
  'pre-contract',
  'transfer-request',
  'transfer-news',
] as const;

export type MailKind = (typeof MAIL_KINDS)[number];

const CATEGORY_OF: Record<MailKind, MailCategory> = {
  'offer-received': 'transfers',
  'window-opened': 'transfers',
  'window-deadline': 'transfers',
  'window-closed': 'transfers',
  'player-injured': 'squad',
  'player-recovered': 'squad',
  'player-suspended': 'squad',
  'player-departed': 'squad',
  'player-request': 'squad',
  'pledge-kept': 'squad',
  'pledge-broken': 'squad',
  'match-result': 'league',
  'cup-result': 'league',
  'cup-draw': 'league',
  'euro-result': 'league',
  'euro-draw': 'league',
  'season-summary': 'league',
  'division-move': 'league',
  'playoff-draw': 'league',
  'playoff-result': 'league',
  'objective-set': 'board',
  'career-event': 'board',
  'job-offer': 'board',
  // Пресса — о матче, а не о совете: письмо лежит рядом с итогом тура.
  'press-conference': 'league',
  'scout-report': 'squad',
  'academy-left': 'squad',
  'release-clause': 'transfers',
  'scout-player': 'transfers',
  'dev-position': 'squad',
  'player-retiring': 'squad',
  'development-summary': 'squad',
  'contracts-expiring': 'squad',
  'pre-contract': 'transfers',
  'transfer-request': 'squad',
  'transfer-news': 'transfers',
};

/** Письма, в которых нет ничего, кроме счёта сыгранного матча. */
const RESULT_KINDS: ReadonlySet<MailKind> = new Set(['match-result', 'cup-result', 'euro-result', 'playoff-result']);

export function mailCategory(kind: MailKind): MailCategory {
  return CATEGORY_OF[kind];
}

/** `withdrawn` — покупатель сам вышел из торга. */
export const MAIL_RESOLUTIONS = ['accepted', 'rejected', 'expired', 'withdrawn'] as const;

export type MailResolution = (typeof MAIL_RESOLUTIONS)[number];

export interface Letter {
  readonly id: string;
  readonly day: number;
  readonly kind: MailKind;
  readonly read: boolean;
  readonly clubId?: ClubId;
  readonly playerId?: PlayerId;
  /** Имя на момент письма: игрок мог уже уйти из лиги. */
  readonly playerName?: string;
  /** Трансферное предложение или предложение работы, на которое письмо ждёт ответа. */
  readonly offerId?: string;
  /** Предложение — аренда, а не покупка: сумма в письме тогда плата за аренду. */
  readonly loan?: true;
  readonly fixtureId?: FixtureId;
  /** Число по смыслу письма: дни травмы, матчи дисквалификации, место, дни окна. */
  readonly value?: number;
  readonly careerEvent?: CareerEventKind;
  readonly departure?: DepartureReason;
  readonly window?: TransferWindow;
  /** Позиция, о которой письмо: освоенная по плану развития. */
  readonly position?: Position;
  /** Последний день, когда можно ответить; есть только у писем, ждущих решения. */
  readonly dueDay?: number;
  /** Чем закончилось письмо со сроком; отсутствует, пока ответа нет. */
  readonly resolution?: MailResolution;
  /** Матч письма, сохранённый в конце сезона: в новом сезоне календарь и кубки другие. */
  readonly match?: LetterMatch;
}

export interface LetterMatch {
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly round: number;
  readonly result?: MatchResult;
  readonly penalties?: PenaltyScore;
  /** Финал кубка: по нему письмо о победе остаётся письмом о трофее. */
  readonly final?: boolean;
}

/** Матч, на который может ссылаться письмо: тур лиги, кубковая пара, матч еврокубка. */
export interface LetterMatchSource extends LetterMatch {
  readonly id: string;
}

/**
 * Письма уходящего сезона запоминают свои матчи: после межсезонья их id в
 * календаре уже нет, и тема письма иначе сводилась бы к названию клуба.
 */
export function archiveLetterMatches(mail: MailState, sources: readonly LetterMatchSource[]): MailState {
  const byId = new Map(sources.map((source) => [source.id, source]));
  return {
    ...mail,
    letters: mail.letters.map((letter) => {
      const source = letter.fixtureId === undefined || letter.match !== undefined ? undefined : byId.get(letter.fixtureId);
      if (source === undefined) return letter;
      const { homeId, awayId, round, result, penalties, final } = source;
      const match: LetterMatch = {
        homeId,
        awayId,
        round,
        ...(result === undefined ? {} : { result }),
        ...(penalties === undefined ? {} : { penalties }),
        ...(final === true ? { final } : {}),
      };
      return { ...letter, match };
    }),
  };
}

export type LetterDraft = Omit<Letter, 'id' | 'read'>;

export interface MailState {
  /** Письма в порядке прихода. */
  readonly letters: readonly Letter[];
  /** Номер следующего письма: идентификаторы обязаны быть воспроизводимы. */
  readonly nextNo: number;
}

export const EMPTY_MAIL: MailState = { letters: [], nextNo: 1 };

export function letterId(no: number): string {
  return `mail-${String(no).padStart(5, '0')}`;
}

export function sendMail(mail: MailState, drafts: readonly LetterDraft[]): MailState {
  if (drafts.length === 0) {
    return mail;
  }
  const letters = drafts.map((draft, index) => ({
    ...draft,
    id: letterId(mail.nextNo + index),
    read: false,
  }));
  return { letters: [...mail.letters, ...letters], nextNo: mail.nextNo + drafts.length };
}

/** Письмо ждёт ответа: срок есть, решения нет. */
export function isAwaitingReply(letter: Letter): boolean {
  return letter.dueDay !== undefined && letter.resolution === undefined;
}

export function unreadCount(mail: MailState): number {
  return mail.letters.filter((letter) => !letter.read).length;
}

function mapLetters(mail: MailState, update: (letter: Letter) => Letter): MailState {
  let changed = false;
  const letters = mail.letters.map((letter) => {
    const next = update(letter);
    changed ||= next !== letter;
    return next;
  });
  return changed ? { ...mail, letters } : mail;
}

export function markRead(mail: MailState, id: string): MailState {
  return mapLetters(mail, (letter) =>
    letter.id === id && !letter.read ? { ...letter, read: true } : letter,
  );
}

/** Итог матча показан на экране — письмо о нём уже не новость. */
export function markMatchesRead(mail: MailState, matchIds: readonly string[]): MailState {
  const shown = new Set(matchIds);
  return mapLetters(mail, (letter) =>
    !letter.read && RESULT_KINDS.has(letter.kind) && letter.fixtureId !== undefined && shown.has(letter.fixtureId)
      ? { ...letter, read: true }
      : letter,
  );
}

export function markAllRead(mail: MailState): MailState {
  return mapLetters(mail, (letter) => (letter.read ? letter : { ...letter, read: true }));
}

/** Ответ на письмо о предложении: принято или отклонено игроком. */
export function resolveOffer(
  mail: MailState,
  offerId: string,
  resolution: MailResolution,
): MailState {
  return mapLetters(mail, (letter) =>
    letter.offerId === offerId && isAwaitingReply(letter)
      ? { ...letter, resolution, read: true }
      : letter,
  );
}

/** Торг сменил сумму предложения: письмо называет ту, что в силе. */
export function repriceOffer(mail: MailState, offerId: string, fee: number): MailState {
  return mapLetters(mail, (letter) =>
    letter.offerId === offerId && isAwaitingReply(letter) && letter.value !== fee ? { ...letter, value: fee } : letter,
  );
}

/**
 * Письма, чьё предложение исчезло без ответа, или со сроком раньше `day`,
 * помечаются просроченными. Просрочка снова делает письмо непрочитанным, кроме
 * прессы: ответить уже нельзя, и пропущенная конференция — не новость.
 */
export function expireMail(
  mail: MailState,
  day: number,
  liveOfferIds: ReadonlySet<string>,
): MailState {
  return mapLetters(mail, (letter) => {
    if (!isAwaitingReply(letter)) {
      return letter;
    }
    const gone = letter.offerId !== undefined && !liveOfferIds.has(letter.offerId);
    const late = (letter.dueDay as number) < day;
    return gone || late ? { ...letter, resolution: 'expired', read: letter.kind === 'press-conference' } : letter;
  });
}

/** Идентификаторы предложений, на которые ещё можно ответить. */
export function liveOfferIds(state: SeasonState): Set<string> {
  return new Set([
    ...state.transfer.incoming.map((offer) => offer.id),
    ...state.career.offers.map((offer) => offer.id),
    ...state.requests.map((request) => request.id),
    ...state.conferences.map((conference) => conference.id),
  ]);
}

/** Последний день, когда входящее предложение ещё можно принять. */
export function offerDueDay(offer: TransferOffer, day: number): number {
  const windowEnd = day + daysLeftInWindow(day) - 1;
  return Math.min(offer.day + OFFER_LIFETIME_DAYS - 1, windowEnd);
}

function playersOf(state: SeasonState): Map<PlayerId, { name: string; injury: number; ban: number; morale: number }> {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  return new Map(
    (club?.squad ?? []).map((player) => [
      player.id,
      { name: player.name, injury: player.injuryDaysLeft, ban: player.suspendedMatches, morale: player.morale },
    ]),
  );
}

/** Письма о составе клуба игрока: новые травмы и дисквалификации, выздоровления. */
function squadLetters(before: SeasonState, after: SeasonState, day: number): LetterDraft[] {
  if (before.managedClubId !== after.managedClubId) {
    return [];
  }
  const previous = playersOf(before);
  const drafts: LetterDraft[] = [];
  for (const [playerId, now] of playersOf(after)) {
    const was = previous.get(playerId);
    if (was === undefined) {
      continue;
    }
    const base = { day, playerId, playerName: now.name, clubId: after.managedClubId };
    if (now.injury > was.injury) {
      drafts.push({ ...base, kind: 'player-injured', value: now.injury });
    } else if (was.injury > 0 && now.injury === 0) {
      drafts.push({ ...base, kind: 'player-recovered' });
    }
    if (now.ban > was.ban) {
      drafts.push({ ...base, kind: 'player-suspended', value: now.ban });
    }
    if (was.morale >= TRANSFER_REQUEST_MORALE && now.morale < TRANSFER_REQUEST_MORALE) {
      drafts.push({ ...base, kind: 'transfer-request', value: now.morale });
    }
  }
  return drafts;
}

/** Письма дня: окна, входящие предложения, выздоровления. */
export function dayLetters(before: SeasonState, after: SeasonState): LetterDraft[] {
  const day = after.date;
  const drafts: LetterDraft[] = [];
  const window = windowAt(day);
  const previous = windowAt(day - 1);
  if (window !== 'closed' && previous === 'closed') {
    drafts.push({ day, kind: 'window-opened', window, value: daysLeftInWindow(day) });
  }
  if (window !== 'closed' && daysLeftInWindow(day) === 1) {
    drafts.push({ day, kind: 'window-deadline', window });
  }
  if (window === 'closed' && previous !== 'closed') {
    drafts.push({ day, kind: 'window-closed', window: previous });
  }
  // Сделки с участием клуба тренера в шаге дня бывают только по отступным.
  for (const deal of after.transfer.deals.slice(before.transfer.deals.length)) {
    if (deal.fromClubId === after.managedClubId) {
      drafts.push({
        day,
        kind: 'release-clause',
        clubId: deal.toClubId,
        playerId: deal.playerId,
        playerName: deal.playerName,
        value: deal.fee,
      });
    }
  }
  const known = new Set(before.transfer.incoming.map((offer) => offer.id));
  const names = playersOf(after);
  for (const offer of after.transfer.incoming) {
    if (known.has(offer.id)) {
      continue;
    }
    drafts.push({
      day,
      kind: 'offer-received',
      clubId: offer.toClubId,
      playerId: offer.playerId,
      playerName: names.get(offer.playerId)?.name ?? offer.playerId,
      offerId: offer.id,
      ...(offer.kind === 'loan' ? { loan: true as const } : {}),
      value: offer.fee,
      dueDay: offerDueDay(offer, day),
    });
  }
  const news = weekday(day) === 0 ? newsDeals(after, day).length : 0;
  if (news > 0) {
    drafts.push({ day, kind: 'transfer-news', value: news });
  }
  return [...drafts, ...squadLetters(before, after, day)];
}

/** Неделя, которую охватывают трансферные новости понедельника. */
export const NEWS_DAYS = 7;

/**
 * Сделки ИИ-клубов для новостей дня `day`: за NEWS_DAYS дней до него. Сделки
 * клуба тренера сюда не входят — о них свои письма.
 */
export function newsDeals(state: SeasonState, day: number): TransferDeal[] {
  return state.transfer.deals.filter(
    (deal) =>
      deal.day >= day - NEWS_DAYS &&
      deal.day < day &&
      deal.fromClubId !== state.managedClubId &&
      deal.toClubId !== state.managedClubId,
  );
}

/** Письма дня тура: матч клуба игрока, травмы и дисквалификации в нём. */
export function matchDayLetters(before: SeasonState, after: SeasonState): LetterDraft[] {
  const day = after.date;
  const own = after.fixtures.find(
    (fixture) =>
      fixture.round === before.nextRound &&
      (fixture.homeId === after.managedClubId || fixture.awayId === after.managedClubId),
  );
  const drafts: LetterDraft[] =
    own === undefined
      ? []
      : [
          {
            day,
            kind: 'match-result',
            fixtureId: own.id,
            clubId: own.homeId === after.managedClubId ? own.awayId : own.homeId,
          },
        ];
  return [...drafts, ...squadLetters(before, after, day)];
}

/**
 * Письма о новых событиях карьеры: всё, что появилось после `knownEvents` первых.
 * Решение совета по сезону — одно письмо: «задача провалена» вместе с
 * предупреждением или увольнением сказано в письме о решении, а не отдельно.
 */
export function careerLetters(state: SeasonState, knownEvents: number, day: number): LetterDraft[] {
  const fresh = state.career.events.slice(knownEvents);
  const decided = fresh.some((event) => event.kind === 'warned' || event.kind === 'fired');
  return fresh.filter((event) => !(decided && event.kind === 'objective-failed')).map((event) => ({
    day,
    kind: 'career-event',
    careerEvent: event.kind,
    clubId: event.clubId,
    value: event.trust,
  }));
}

/** Письмо о предложении работы; ответить можно до `dueDay` включительно. */
export function jobOfferLetter(offer: JobOffer, day: number, dueDay: number): LetterDraft {
  return {
    day,
    kind: 'job-offer',
    clubId: offer.clubId,
    offerId: offer.id,
    value: offer.targetPlace,
    dueDay,
  };
}

export function objectiveLetter(state: SeasonState): LetterDraft {
  return {
    day: state.date,
    kind: 'objective-set',
    clubId: state.career.objective.clubId,
    value: state.career.objective.targetPlace,
  };
}

/**
 * Просрочка писем на день `day` и снятие предложений, чьё письмо просрочено:
 * ответить на них уже нельзя, и в состоянии они не остаются.
 */
export function expireOffers(state: SeasonState, day: number): SeasonState {
  const mail = expireMail(state.mail, day, liveOfferIds(state));
  if (mail === state.mail) {
    return state;
  }
  const expired = new Set(
    mail.letters
      .filter((letter) => letter.resolution === 'expired' && letter.offerId !== undefined)
      .map((letter) => letter.offerId as string),
  );
  const incoming = state.transfer.incoming.filter((offer) => !expired.has(offer.id));
  const offers = state.career.offers.filter((offer) => !expired.has(offer.id));
  const requests = state.requests.filter((request) => !expired.has(request.id));
  const conferences = state.conferences.filter((conference) => !expired.has(conference.id));
  return {
    ...state,
    mail,
    requests: requests.length === state.requests.length ? state.requests : requests,
    conferences:
      conferences.length === state.conferences.length ? state.conferences : conferences,
    transfer:
      incoming.length === state.transfer.incoming.length
        ? state.transfer
        : { ...state.transfer, incoming },
    career: offers.length === state.career.offers.length ? state.career : { ...state.career, offers },
  };
}
