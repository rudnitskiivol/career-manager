/** Форматирование чисел и подписей для экранов. */
import type {
  RenewalReason,
  RenewalReply,
  DevIntensity,
  Range,
  SquadRole,
  TalkReason,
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
  MatchEventKind,
  MatchResult,
  OfferReason,
  OfferVerdict,
  PlayerId,
  StopReason,
  Trait,
  TrainingFocusId,
  TransferKind,
  TransferWindow,
} from '@core/index';
import {
  calendarDate,
  MANAGER_AVATARS,
  PLAYOFF_PLACES,
  TRUST_FIRE,
  TRUST_START,
  TRUST_WARNING,
} from '@core/index';

const POSITION_LABELS: Record<string, string> = {
  GK: 'ВРТ',
  CB: 'ЦЗ',
  LB: 'ЛЗ',
  RB: 'ПЗ',
  DM: 'ОПЗ',
  CM: 'ЦПЗ',
  AM: 'АПЗ',
  LW: 'ЛФА',
  RW: 'ПФА',
  ST: 'ФРВ',
};

/** Позиция по-русски; неизвестный код показываем как есть. */
export function positionLabel(position: string): string {
  return POSITION_LABELS[position] ?? position;
}

/** Деньги коротко: 12,5 млн €, 850 тыс. €, 4200 €. */
/** Оценка скаутской сети: «72–80» или точное число, когда диапазон схлопнулся. */
export function rangeText(range: Range): string {
  return range.low === range.high ? String(range.low) : `${range.low}–${range.high}`;
}

/** Стоимость по оценке: диапазоном, пока игрок не разведан полностью. */
export function moneyRange(range: Range): string {
  return range.low === range.high ? money(range.low) : `${money(range.low)} – ${money(range.high)}`;
}

export function money(euro: number): string {
  if (euro >= 1_000_000) {
    const millions = Math.round(euro / 100_000) / 10;
    return `${millions.toLocaleString('ru-RU')} млн €`;
  }
  if (euro >= 1000) {
    return `${Math.round(euro / 1000).toLocaleString('ru-RU')} тыс. €`;
  }
  return `${euro.toLocaleString('ru-RU')} €`;
}

/** Счёт матча или прочерк, пока он не сыгран. */
export function score(result: MatchResult | undefined): string {
  return result === undefined ? '—' : `${result.homeGoals}:${result.awayGoals}`;
}

export type Outcome = 'win' | 'draw' | 'loss' | 'none';

/** Исход матча с точки зрения клуба. */
export function outcomeFor(
  fixture: Pick<Fixture, 'homeId' | 'awayId' | 'result'>,
  clubId: string,
): Outcome {
  const result = fixture.result;
  if (result === undefined) {
    return 'none';
  }
  const own = fixture.homeId === clubId ? result.homeGoals : result.awayGoals;
  const other = fixture.homeId === clubId ? result.awayGoals : result.homeGoals;
  if (own > other) {
    return 'win';
  }
  return own === other ? 'draw' : 'loss';
}

export const OUTCOME_LABELS: Record<Outcome, string> = {
  win: 'П',
  draw: 'Н',
  loss: 'Пр',
  none: '—',
};

/** Имена игроков всех клубов лиги по id. */
export function playerNameMap(clubs: readonly Club[]): Map<PlayerId, string> {
  return new Map(
    clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)),
  );
}

/** Номера игроков всех клубов по id — для ленты матча. */
export function playerNumberMap(clubs: readonly Club[]): Map<PlayerId, number> {
  return new Map(
    clubs.flatMap((club) => club.squad.map((player) => [player.id, player.number] as const)),
  );
}

export const TRAIT_LABELS: Record<Trait, string> = {
  finisher: 'Бомбардир',
  playmaker: 'Плеймейкер',
  'shot-stopper': 'Мастер реакции',
  hothead: 'Горячая голова',
  composed: 'Хладнокровный',
  fragile: 'Хрупкий',
  iron: 'Железный',
  tireless: 'Неутомимый',
  leader: 'Лидер',
  professional: 'Профессионал',
  'early-bloomer': 'Раннее развитие',
  'late-bloomer': 'Позднее развитие',
};

export const TRAIT_EFFECTS: Record<Trait, string> = {
  finisher: 'чаще забивает: реализация удара +2,5 п. п.',
  playmaker: 'чаще отдаёт голевую передачу',
  'shot-stopper': 'реализация ударов по нему −2 п. п.',
  hothead: 'чаще получает карточки',
  composed: 'реже получает карточки',
  fragile: 'чаще травмируется',
  iron: 'реже травмируется',
  tireless: 'устаёт за матч на четверть меньше',
  leader: 'если сыграл, поражение меньше бьёт по морали команды',
  professional: 'не теряет мораль на скамейке',
  'early-bloomer': 'быстрее растёт в юности, раньше пик и спад',
  'late-bloomer': 'позже пик и спад',
};

const RENEWAL_REASON_TEXT: Record<RenewalReason, string> = {
  missing: 'игрок недоступен',
  retiring: 'игрок летом завершает карьеру',
  'pre-agreed': 'игрок уже договорился с другим клубом',
  'not-expiring': 'контракт игрока не истекает этим летом',
  'too-early': 'предконтракт можно подписать с 1 января',
  years: 'срок — от 1 до 5 сезонов',
  clause: 'отступные не могут быть ниже стоимости игрока',
  budget: 'не хватает трансферного бюджета на подъёмные',
  wage: 'не хватает свободной зарплатной ведомости',
  'squad-full': 'в составе не останется места',
  'step-down': 'игрок не хочет опускаться в дивизион ниже',
  role: 'игрок рассчитывает на роль заметнее',
  salary: 'игрока не устроила зарплата',
};

/** Ответ игрока на предложение контракта одной строкой. */
export function renewalReplyText(reply: RenewalReply): string {
  switch (reply.kind) {
    case 'signed':
      return 'контракт подписан';
    case 'blocked':
      return 'игрок пока не хочет разговаривать';
    case 'refuses':
      return 'игрок несчастлив в клубе и продлевать не станет';
    case 'walked-away':
      return `игрок прервал разговор: ${RENEWAL_REASON_TEXT[reply.reason ?? 'salary']}`;
    case 'rejected':
      return reply.reason === 'salary' && reply.amount !== undefined
        ? `игрок просит ${money(reply.amount)} в неделю`
        : RENEWAL_REASON_TEXT[reply.reason ?? 'missing'];
  }
}

/** Сыгранность в процентах из промилле ядра. */
export function integrationPct(integration: number): number {
  return Math.trunc(integration / 10);
}

/** Тон сыгранности: сыгран, вживается, новичок. */
export function integrationTone(integration: number): 'win' | 'draw' | 'loss' {
  if (integration >= 1000) return 'win';
  return integration >= 600 ? 'draw' : 'loss';
}

/** Адаптивность 1–5 звёздами. */
export function adaptStars(level: number): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

/** Связь нации игрока с клубом — подпись для переговоров. */
export const BOND_LABELS = {
  nation: 'своя нация',
  language: 'тот же язык',
  family: 'родственный язык',
  foreign: 'чужой язык',
} as const;

/** Нагрузка плана развития. */
export const INTENSITY_LABELS: Record<DevIntensity, string> = {
  light: 'лёгкая',
  normal: 'обычная',
  hard: 'высокая',
};

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  pace: 'Скорость',
  shooting: 'Удар',
  passing: 'Пас',
  dribbling: 'Дриблинг',
  defending: 'Отбор',
  physical: 'Физика',
  goalkeeping: 'Вратарь',
};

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
  if (left === 0) return 'финал';
  if (left === 1) return 'полуфинал';
  if (left === 2) return '1/4 финала';
  if (left === 3) return '1/8 финала';
  return round === 1 ? 'предварительный раунд' : `раунд ${round}`;
}

/** Оценка за матч из десятых: 82 → «8,2». */
export function ratingText(rating: number): string {
  return `${Math.trunc(rating / 10)},${rating % 10}`;
}

/** Тон оценки: яркий матч, обычный, провальный. */
export function ratingTone(rating: number): 'win' | 'neutral' | 'loss' {
  if (rating >= 75) {
    return 'win';
  }
  return rating < 58 ? 'loss' : 'neutral';
}

/** Разница мячей со знаком. */
export function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** Время записи сохранения: дата и часы-минуты. */
export function dateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Размер файла сохранения в килобайтах. */
export function sizeKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('ru-RU')} КБ`;
}

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

/** Заголовок месяца: «Август 2026». */
export function monthTitle(year: number, month: number): string {
  return `${MONTHS[month - 1] ?? ''} ${year}`;
}

/** Дни недели от понедельника, как в `weekday` ядра. */
export const WEEKDAY_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

/** Игровой день как «8 августа». */
export function dayMonth(day: number): string {
  const date = calendarDate(day);
  return `${date.day} ${MONTHS_GENITIVE[date.month - 1] ?? ''}`;
}

/** Игровой день с годом: «8 августа 2026». */
export function fullDate(day: number): string {
  return `${dayMonth(day)} ${calendarDate(day).year}`;
}

/** Склонение по числу: plural(5, 'день', 'дня', 'дней') → «дней». */
export function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100;
  const units = count % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  return units >= 2 && units <= 4 ? few : many;
}

const STOP_TEXTS: Record<StopReason, string> = {
  'match-day': 'День матча: выходите на поле или доверьте тур симуляции',
  mail: 'Пришло письмо, которое ждёт ответа',
  deadline: 'Последний день трансферного окна',
  'season-end': 'Сезон завершён: впереди межсезонье',
  fired: 'Совет уволил тренера',
};

/** Почему «Продолжить» остановило время. */
export function stopText(stop: StopReason): string {
  return STOP_TEXTS[stop];
}

const WINDOW_LABELS: Record<TransferWindow, string> = {
  summer: 'летнее окно открыто',
  winter: 'зимнее окно открыто',
  closed: 'окно закрыто',
};

export function windowLabel(window: TransferWindow): string {
  return WINDOW_LABELS[window];
}

const KIND_LABELS: Record<TransferKind, string> = {
  buy: 'покупка',
  loan: 'аренда',
};

export function transferKindLabel(kind: TransferKind): string {
  return KIND_LABELS[kind];
}

const REASON_LABELS: Record<OfferReason, string> = {
  ok: 'сделка согласована',
  price: 'владельца не устроила сумма',
  salary: 'игрока не устроила зарплата',
  budget: 'не хватает трансферного бюджета',
  wage: 'не хватает зарплатной ведомости',
  'squad-small': 'владелец не отпускает: состав и так мал',
  'squad-full': 'в составе нет места',
  'step-down': 'игрок не хочет опускаться в дивизион ниже',
  window: 'трансферное окно закрыто',
  missing: 'игрок недоступен',
  retiring: 'игрок летом завершает карьеру',
};

/** Ответ владельца одной строкой. */
export function verdictText(verdict: OfferVerdict): string {
  if (verdict.status === 'accepted') {
    return 'переход оформлен';
  }
  if (verdict.status === 'countered') {
    return `встречная цена: ${money(verdict.counterFee ?? 0)}`;
  }
  return `отказ: ${REASON_LABELS[verdict.reason]}`;
}

const TALK_REASON_LABELS: Record<Exclude<TalkReason, OfferReason>, string> = {
  role: 'игрок рассчитывает на роль повыше',
  years: 'срок контракта — от 1 до 5 сезонов',
  clause: 'отступные не могут быть ниже стоимости игрока',
  stage: 'сначала нужно договориться с клубом',
};

function talkReasonText(reason: TalkReason | undefined): string {
  if (reason === undefined) {
    return 'отказ';
  }
  return reason in TALK_REASON_LABELS
    ? TALK_REASON_LABELS[reason as keyof typeof TALK_REASON_LABELS]
    : REASON_LABELS[reason as OfferReason];
}

/** Ответ на ставку в переговорах одной строкой. */
export function talkReplyText(reply: TalkReply): string {
  switch (reply.kind) {
    case 'agreed':
      return `клуб согласен на ${money(reply.amount ?? 0)} — теперь контракт с игроком`;
    case 'countered':
      return `клуб просит ${money(reply.amount ?? 0)}`;
    case 'signed':
      return 'контракт подписан, игрок в команде';
    case 'walked-away':
      return 'терпение кончилось: переговоры сорваны на неделю';
    case 'blocked':
      return 'переговоры сорваны, вернуться к ним можно позже';
    case 'rejected':
      return reply.reason === 'salary'
        ? `игрок хочет не меньше ${money(reply.amount ?? 0)} в неделю`
        : `отказ: ${talkReasonText(reply.reason)}`;
  }
}

export const ROLE_LABELS: Record<SquadRole, string> = {
  crucial: 'ключевой',
  important: 'основной',
  rotation: 'ротация',
  sporadic: 'резерв',
  prospect: 'перспективный',
};

const DEPARTURE_LABELS: Record<DepartureReason, string> = {
  retired: 'повесил бутсы',
  released: 'контракт не продлён',
  'free-transfer': 'ушёл свободным агентом по предконтракту',
};

export function departureLabel(reason: DepartureReason): string {
  return DEPARTURE_LABELS[reason];
}

/** Место в таблице с указанием числа клубов. */
export function place(position: number, total: number): string {
  return `${position} из ${total}`;
}

const CAREER_EVENT_LABELS: Record<CareerEventKind, string> = {
  hired: 'назначен',
  warned: 'предупреждение совета',
  fired: 'уволен',
  'objective-met': 'задача выполнена',
  'objective-failed': 'задача провалена',
};

export function careerEventLabel(kind: CareerEventKind): string {
  return CAREER_EVENT_LABELS[kind];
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
    return 'совет доволен';
  }
  if (trust >= TRUST_WARNING) {
    return 'совет ждёт результата';
  }
  return trust >= TRUST_FIRE ? 'совет терпит' : 'совет готов к увольнению';
}

/**
 * Задача совета словами дивизиона: место в зоне повышения — «повышение», в
 * зоне плей-офф — «плей-офф», над зоной вылета — «сохранить прописку». В
 * низшем дивизионе вылетать некуда, поэтому последнее место — без задачи.
 */
export function objectiveText(targetPlace: number, division: Division): string {
  const size = division.clubIds.length;
  if (division.tier === 1 && targetPlace === 1) {
    return 'чемпионство';
  }
  if (targetPlace <= division.promote) {
    return `повышение: место не ниже ${targetPlace}`;
  }
  if (division.playoff && targetPlace <= division.promote + PLAYOFF_PLACES) {
    return `плей-офф: место не ниже ${targetPlace}`;
  }
  if (targetPlace >= size) {
    return division.relegate > 0 ? 'сохранить прописку' : 'задачи по месту нет';
  }
  if (division.relegate > 0 && targetPlace >= size - division.relegate) {
    return 'сохранить прописку';
  }
  return `место не ниже ${targetPlace}`;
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

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  hard: 'тяжёлая',
  medium: 'средняя',
  easy: 'посильная',
};

export function difficultyLabel(difficulty: Difficulty): string {
  return DIFFICULTY_LABELS[difficulty];
}

export function difficultyTone(difficulty: Difficulty): 'win' | 'draw' | 'loss' {
  if (difficulty === 'hard') {
    return 'loss';
  }
  return difficulty === 'medium' ? 'draw' : 'win';
}

const NATIONALITY_LABELS: Record<ManagerNationality, string> = {
  ru: 'Россия',
  by: 'Беларусь',
  ua: 'Украина',
  kz: 'Казахстан',
  en: 'Англия',
  de: 'Германия',
  es: 'Испания',
  it: 'Италия',
  fr: 'Франция',
  pt: 'Португалия',
  nl: 'Нидерланды',
  br: 'Бразилия',
  ar: 'Аргентина',
};

export function nationalityLabel(nationality: ManagerNationality): string {
  return NATIONALITY_LABELS[nationality];
}

const MANAGER_STYLE_LABELS: Record<ManagerStyle, string> = {
  defensive: 'защитный',
  balanced: 'сбалансированный',
  attacking: 'атакующий',
};

export function managerStyleLabel(style: ManagerStyle): string {
  return MANAGER_STYLE_LABELS[style];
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
  return `${AVATAR_GLYPHS[avatar]} вариант ${MANAGER_AVATARS.indexOf(avatar) + 1}`;
}

const TRAINING_FOCUS_LABELS: Record<TrainingFocusId, string> = {
  balanced: 'сбалансированный',
  attacking: 'атакующий',
  defending: 'защитный',
  physical: 'физический',
  recovery: 'восстановительный',
};

export function trainingFocusLabel(focus: TrainingFocusId): string {
  return TRAINING_FOCUS_LABELS[focus];
}

const MATCH_EVENT_LABELS: Record<MatchEventKind, string> = {
  goal: 'гол',
  substitution: 'замена',
  'yellow-card': 'жёлтая',
  'red-card': 'красная',
  injury: 'травма',
};

export function matchEventLabel(kind: MatchEventKind): string {
  return MATCH_EVENT_LABELS[kind];
}

const DIVISION_MOVE_LABELS: Record<DivisionMoveKind, string> = {
  promoted: 'повышение',
  playoff: 'повышение через плей-офф',
  relegated: 'вылет',
};

export function divisionMoveLabel(kind: DivisionMoveKind): string {
  return DIVISION_MOVE_LABELS[kind];
}

export function divisionMoveTone(kind: DivisionMoveKind): 'win' | 'loss' {
  return kind === 'relegated' ? 'loss' : 'win';
}
