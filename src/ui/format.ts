/** Форматирование чисел и подписей для экранов: тексты — из каталога `i18n`. */
import type {
  RenewalReason,
  RenewalReply,
  DevIntensity,
  Range,
  SquadRole,
  TalkReason,
  HaggleReply,
  TalkReply,
  AttributeKey,
  CareerEventKind,
  Club,
  DepartureReason,
  Division,
  DivisionMoveKind,
  Fixture,
  ManagerAvatar,
  ManagerNationality,
  ManagerStyle,
  MatchAhead,
  MatchEventKind,
  MatchResult,
  OfferReason,
  OfferVerdict,
  Player,
  PlayerId,
  StopReason,
  Trait,
  TrainingFocusId,
  TransferKind,
  TransferState,
  TransferWindow,
} from '@core/index';
import {
  calendarDate,
  MANAGER_AVATARS,
  MANAGER_NAME_DEFAULT,
  PLAYOFF_PLACES,
  TRUST_FIRE,
  TRUST_START,
  TRUST_WARNING,
} from '@core/index';
import type { MessageKey } from './i18n/index.ts';
import { i18n, t } from './i18n/index.ts';

const POSITIONS_KNOWN = new Set(['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST']);

/** Позиция на языке интерфейса; неизвестный код показываем как есть. */
export function positionLabel(position: string): string {
  return POSITIONS_KNOWN.has(position) ? t(`player.position.${position}` as MessageKey) : position;
}

/** Оценка скаутской сети: «72–80» или точное число, когда диапазон схлопнулся. */
export function rangeText(range: Range): string {
  return range.low === range.high ? String(range.low) : `${range.low}–${range.high}`;
}

/** Стоимость по оценке: диапазоном, пока игрок не разведан полностью. */
export function moneyRange(range: Range): string {
  return range.low === range.high
    ? money(range.low)
    : t('format.moneyRange', { low: money(range.low), high: money(range.high) });
}

/** Деньги коротко: 12,5 млн €, 850 тыс. €, 850 € — по правилам языка. */
export function money(euro: number): string {
  return i18n().money(euro);
}

/** Деньги до евро: 31 500 €. */
export function moneyExact(euro: number): string {
  return i18n().moneyExact(euro);
}

/** Счёт матча или прочерк, пока он не сыгран. */
export function score(result: MatchResult | undefined): string {
  return result === undefined ? '—' : `${result.homeGoals}:${result.awayGoals}`;
}

/** Серия пенальти хвостом к счёту: « (пен. 4:3)»; не было серии — пусто. */
export function penaltiesText(item: Pick<Fixture, 'penalties'>): string {
  return item.penalties === undefined
    ? ''
    : t('table.penalties', { home: String(item.penalties.home), away: String(item.penalties.away) });
}

/** Счёт вместе с серией пенальти: ничья в кубке сама не говорит, кто прошёл. */
export function fullScore(item: Pick<Fixture, 'result' | 'penalties'>): string {
  return `${score(item.result)}${penaltiesText(item)}`;
}

export type Outcome = 'win' | 'draw' | 'loss' | 'none';

/** Исход матча с точки зрения клуба; ничью с серией пенальти решает серия. */
export function outcomeFor(
  fixture: Pick<Fixture, 'homeId' | 'awayId' | 'result' | 'penalties'>,
  clubId: string,
): Outcome {
  const result = fixture.result;
  if (result === undefined) {
    return 'none';
  }
  const shootout = result.homeGoals === result.awayGoals ? fixture.penalties : undefined;
  const home = shootout?.home ?? result.homeGoals;
  const away = shootout?.away ?? result.awayGoals;
  if (home === away) {
    return 'draw';
  }
  return home > away === (fixture.homeId === clubId) ? 'win' : 'loss';
}

export function outcomeLabel(outcome: Outcome): string {
  return t(`format.outcome.${outcome}`);
}

/** Имена игроков всех клубов лиги по id. */
export function playerNameMap(clubs: readonly Club[]): Map<PlayerId, string> {
  return new Map(
    clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)),
  );
}

export function traitLabel(trait: Trait): string {
  return t(`player.trait.${trait}`);
}

export function traitEffect(trait: Trait): string {
  return t(`player.traitEffect.${trait}`);
}

function renewalReason(reason: RenewalReason): string {
  return t(`player.renewalReason.${reason}`);
}

/** Ответ игрока на предложение контракта одной строкой. */
export function renewalReplyText(reply: RenewalReply): string {
  switch (reply.kind) {
    case 'signed':
    case 'blocked':
    case 'refuses':
      return t(`player.renewalReply.${reply.kind}`);
    case 'walked-away':
      return t('player.renewalReply.walked-away', { reason: renewalReason(reply.reason ?? 'salary') });
    case 'rejected':
      return reply.reason === 'salary' && reply.amount !== undefined
        ? t('player.renewalReply.salary', { amount: money(reply.amount) })
        : renewalReason(reply.reason ?? 'missing');
  }
}

/** Сыгранность в процентах из промилле ядра. */
export function integrationPct(integration: number): number {
  return Math.trunc(integration / 10);
}

/** Адаптивность 1–5 звёздами. */
export function adaptStars(level: number): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

/** Связь нации игрока с клубом — подпись для переговоров. */
export function bondLabel(bond: 'nation' | 'language' | 'family' | 'foreign'): string {
  return t(`player.bond.${bond}`);
}

/** Нагрузка плана развития. */
export function intensityLabel(intensity: DevIntensity): string {
  return t(`player.intensity.${intensity}`);
}

export function attributeLabel(attribute: AttributeKey): string {
  return t(`player.attribute.${attribute}`);
}

/** Тон морали: довольный, спокойный, на грани просьбы о трансфере. */
export function moraleTone(morale: number): 'win' | 'neutral' | 'loss' {
  if (morale >= 75) {
    return 'win';
  }
  return morale < 45 ? 'loss' : 'neutral';
}

/** Название раунда кубка по числу оставшихся раундов: последний — финал. */
export function cupRoundLabel(round: number, rounds: number): string {
  const left = rounds - round;
  if (left === 0) return t('format.cupRound.final');
  if (left === 1) return t('format.cupRound.semi');
  if (left === 2) return t('format.cupRound.quarter');
  if (left === 3) return t('format.cupRound.last16');
  return round === 1 ? t('format.cupRound.preliminary') : t('format.cupRound.round', { round });
}

/** Оценка за матч из десятых: 82 → «8,2» с десятичным знаком языка. */
export function ratingText(rating: number): string {
  return i18n().decimal(rating / 10, 1);
}

/** Разница мячей со знаком. */
export function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** Время записи сохранения: дата и часы-минуты. */
export function dateTime(iso: string): string {
  return i18n().dateTime(iso);
}

/** Размер файла сохранения в килобайтах. */
export function sizeKb(bytes: number): string {
  return t('format.sizeKb', { size: Math.max(1, Math.round(bytes / 1024)) });
}

/** Заголовок месяца: «Август 2026». */
export function monthTitle(year: number, month: number): string {
  return t('format.monthYear', { month: i18n().monthName(month), year: String(year) });
}

/** Короткий день недели от понедельника, как в `weekday` ядра. */
export function weekdayShort(index: number): string {
  return i18n().weekdayShort(index);
}

/** Игровой день как «8 августа». */
export function dayMonth(day: number): string {
  return i18n().dayMonth(day);
}

/** Игровой день с годом: «8 августа 2026». */
export function fullDate(day: number): string {
  return t('format.fullDate', { date: dayMonth(day), year: String(calendarDate(day).year) });
}

/** Подробности остановки: игроки, важность матча, длина серии поражений. */
export interface StopDetails {
  readonly players?: readonly string[];
  readonly match?: MatchAhead | undefined;
  readonly losses?: number;
}

/** Почему время остановилось; с подробностями — что именно случилось. */
export function stopText(stop: StopReason, { players = [], match, losses = 0 }: StopDetails = {}): string {
  const named = { players: players.join(', '), count: players.length };
  if (stop === 'pledge' && players.length > 0) {
    return t('format.stop.pledgeNamed', named);
  }
  if (stop === 'returned' && players.length > 0) {
    return t('format.stop.returnedNamed', named);
  }
  if (stop === 'big-match' && match !== undefined) {
    return t(`format.stop.bigMatch.${match}`);
  }
  if (stop === 'slump' && losses > 0) {
    return t('format.stop.slumpCount', { count: losses });
  }
  return t(`format.stop.${stop}`);
}

export function windowLabel(window: TransferWindow): string {
  return t(`format.window.${window}`);
}

export function transferKindLabel(kind: TransferKind): string {
  return t(`format.transferKind.${kind}`);
}

function offerReason(reason: OfferReason): string {
  return t(`format.offerReason.${reason}`);
}

/** Ответ владельца одной строкой. */
export function verdictText(verdict: OfferVerdict): string {
  if (verdict.status === 'accepted') {
    return t('format.verdict.accepted');
  }
  if (verdict.status === 'countered') {
    return t('format.verdict.countered', { fee: money(verdict.counterFee ?? 0) });
  }
  return t('format.verdict.rejected', { reason: offerReason(verdict.reason) });
}

const TALK_REASONS = ['role', 'years', 'clause', 'stage'] as const;

function talkReasonText(reason: TalkReason | undefined): string {
  if (reason === undefined) {
    return t('format.refusal');
  }
  return (TALK_REASONS as readonly string[]).includes(reason)
    ? t(`format.talkReason.${reason as (typeof TALK_REASONS)[number]}`)
    : offerReason(reason as OfferReason);
}

/** Ответ на ставку в переговорах одной строкой. */
export function talkReplyText(reply: TalkReply): string {
  switch (reply.kind) {
    case 'agreed':
    case 'countered':
      return t(`format.talkReply.${reply.kind}`, { amount: money(reply.amount ?? 0) });
    case 'signed':
    case 'walked-away':
    case 'blocked':
      return t(`format.talkReply.${reply.kind}`);
    case 'rejected':
      return reply.reason === 'salary'
        ? t('format.talkReply.salary', { amount: money(reply.amount ?? 0) })
        : t('format.talkReply.rejected', { reason: talkReasonText(reply.reason) });
  }
}

/** Ответ покупателя на запрос тренера по своему игроку. */
export function haggleReplyText(reply: HaggleReply): string {
  if (reply.kind !== 'closed') {
    return t(`contract.haggle.reply.${reply.kind}`, { amount: moneyExact(reply.amount ?? 0) });
  }
  // Проверки ядра написаны глазами покупателя, а здесь продаём мы.
  switch (reply.reason) {
    case 'budget':
    case 'wage':
      return t('contract.haggle.closed.money');
    case 'squad-small':
      return t('contract.haggle.closed.small');
    case 'squad-full':
      return t('contract.haggle.closed.full');
    default:
      return t('format.talkReply.rejected', { reason: offerReason(reply.reason ?? 'missing') });
  }
}

/** Сумма предложения против стоимости игрока словами. */
export function offerVsValueText(fee: number, value: number): string {
  const pct = value === 0 ? 0 : Math.round(((fee - value) * 100) / value);
  if (pct === 0) {
    return t('contract.haggle.equal');
  }
  return pct > 0 ? t('contract.haggle.above', { pct }) : t('contract.haggle.below', { pct: -pct });
}

export function roleLabel(role: SquadRole): string {
  return t(`player.role.${role}`);
}

export function departureLabel(reason: DepartureReason): string {
  return t(`player.departure.${reason}`);
}

/** Место в таблице с указанием числа клубов. */
export function place(position: number, total: number): string {
  return t('format.place', { position, total });
}

export function careerEventLabel(kind: CareerEventKind): string {
  return t(`format.careerEvent.${kind}`);
}

/** Тон значка доверия: запас, тревога или край увольнения. */
export function trustTone(trust: number): 'win' | 'draw' | 'loss' {
  if (trust >= TRUST_START) {
    return 'win';
  }
  return trust >= TRUST_WARNING ? 'draw' : 'loss';
}

/** Настроение совета одной строкой. */
export function trustText(trust: number): string {
  if (trust >= TRUST_START) {
    return t('format.trust.happy');
  }
  if (trust >= TRUST_WARNING) {
    return t('format.trust.waiting');
  }
  return trust >= TRUST_FIRE ? t('format.trust.patient') : t('format.trust.firing');
}

/**
 * Задача совета словами дивизиона: место в зоне повышения — «повышение», в
 * зоне плей-офф — «плей-офф», над зоной вылета — «сохранить прописку». В
 * низшем дивизионе вылетать некуда, поэтому последнее место — без задачи.
 */
export function objectiveText(targetPlace: number, division: Division): string {
  const size = division.clubIds.length;
  const place = targetPlace;
  if (division.tier === 1 && targetPlace === 1) {
    return t('format.objective.title');
  }
  if (targetPlace <= division.promote) {
    return t('format.objective.promotion', { place });
  }
  if (division.playoff && targetPlace <= division.promote + PLAYOFF_PLACES) {
    return t('format.objective.playoff', { place });
  }
  if (targetPlace >= size) {
    return division.relegate > 0 ? t('format.objective.survive') : t('format.objective.none');
  }
  if (division.relegate > 0 && targetPlace >= size - division.relegate) {
    return t('format.objective.survive');
  }
  return t('format.objective.place', { place });
}

export type Difficulty = 'hard' | 'medium' | 'easy';

/**
 * Сложность задачи совета: чем выше требуемое место, тем тяжелее работа.
 * Границы считаются в целых числах — четверть и три пятых таблицы.
 */
export function objectiveDifficulty(targetPlace: number, total: number): Difficulty {
  if (targetPlace * 4 <= total) {
    return 'hard';
  }
  return targetPlace * 5 <= total * 3 ? 'medium' : 'easy';
}

export function difficultyLabel(difficulty: Difficulty): string {
  return t(`format.difficulty.${difficulty}`);
}

export function nationalityLabel(nationality: ManagerNationality): string {
  return t(`format.nationality.${nationality}`);
}

/** Имя тренера: имя по умолчанию из ядра показывается на языке интерфейса. */
export function managerName(name: string): string {
  return name === MANAGER_NAME_DEFAULT ? t('common.managerDefault') : name;
}

export function managerStyleLabel(style: ManagerStyle): string {
  return t(`format.managerStyle.${style}`);
}

const AVATAR_GLYPHS: Record<ManagerAvatar, string> = {
  a1: '🧑',
  a2: '👩',
  a3: '🧔',
  a4: '👱',
  a5: '🧓',
  a6: '👨',
  a7: '👵',
  a8: '👴',
};

export function avatarGlyph(avatar: ManagerAvatar): string {
  return AVATAR_GLYPHS[avatar];
}

/** Подпись аватара в списке выбора: знак и номер варианта. */
export function avatarLabel(avatar: ManagerAvatar): string {
  return t('format.avatar', { glyph: AVATAR_GLYPHS[avatar], number: MANAGER_AVATARS.indexOf(avatar) + 1 });
}

export function trainingFocusLabel(focus: TrainingFocusId): string {
  return t(`format.trainingFocus.${focus}`);
}

export function matchEventLabel(kind: MatchEventKind): string {
  return t(`format.matchEvent.${kind}`);
}

export function divisionMoveLabel(kind: DivisionMoveKind): string {
  return t(`format.divisionMove.${kind}`);
}

export function divisionMoveTone(kind: DivisionMoveKind): 'win' | 'loss' {
  return kind === 'relegated' ? 'loss' : 'win';
}

/** Куда выставлен свой игрок: на продажу, в аренду или в оба списка; undefined — никуда. */
export function listedText(playerId: string, transfer: TransferState): string | undefined {
  const sale = transfer.saleList.includes(playerId);
  const loan = transfer.loanList.includes(playerId);
  return sale || loan ? t(sale && loan ? 'player.offers.both' : sale ? 'player.offers.sale' : 'player.offers.loan') : undefined;
}

/** Принимает ли клуб предложения по своему игроку; отступные действуют и у закрытого. */
export function offersText(player: Player, transfer: TransferState): string {
  const listed = listedText(player.id, transfer);
  if (listed !== undefined) {
    return listed;
  }
  if (!transfer.blocked.includes(player.id)) {
    return t('player.offers.open');
  }
  return t(player.contract.releaseClause === undefined ? 'player.offers.blocked' : 'player.offers.clauseOnly');
}
