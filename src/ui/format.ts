/** Форматирование чисел и подписей для экранов. */
import type { Club, Fixture, MatchResult, PlayerId } from '@core/index';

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
