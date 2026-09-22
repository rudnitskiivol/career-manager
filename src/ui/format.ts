/** Форматирование чисел и подписей для экранов. */
import type {
  CareerEventKind,
  Club,
  DepartureReason,
  Fixture,
  MatchEventKind,
  MatchResult,
  OfferReason,
  OfferVerdict,
  PlayerId,
  TrainingFocusId,
  TransferKind,
  TransferWindow,
} from '@core/index';
import { TRUST_FIRE, TRUST_START, TRUST_WARNING } from '@core/index';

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
export function outcomeFor(fixture: Fixture, clubId: string): Outcome {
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
  window: 'трансферное окно закрыто',
  missing: 'игрок недоступен',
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

const DEPARTURE_LABELS: Record<DepartureReason, string> = {
  retired: 'повесил бутсы',
  released: 'контракт не продлён',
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

/** Задача совета: место не ниже требуемого. */
export function objectiveText(targetPlace: number, total: number): string {
  return targetPlace >= total ? 'сохранить место в лиге' : `место не ниже ${targetPlace}`;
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
