/**
 * Переводчик: поиск сообщения по цепочке языков, подстановка параметров,
 * множественное число по правилам CLDR и форматирование чисел, денег и дат
 * через Intl. Без React и без загрузки файлов — чистая функция от каталогов.
 */
import { calendarDate } from '@core/index';
import type { Locale } from './locales.ts';
import { fallbackChain, localeInfo } from './locales.ts';
import type { Message } from './message.ts';
import { isPluralMessage, splitMessage } from './message.ts';

export type { Message, PluralCategory, PluralMessage } from './message.ts';

/** Каталог языка, возможно неполный: пространство → сообщения. */
export type NamespaceData = Readonly<Record<string, Message>>;

export type LocaleData = Readonly<Record<string, NamespaceData | undefined>>;

export type ParamValue = string | number;

export type Params = Readonly<Record<string, ParamValue>>;

/** Каталоги по языкам; отсутствующий язык — пустой каталог. */
export type Catalogs = Readonly<Partial<Record<Locale, LocaleData>>>;

/** Первая буква заглавной — для названий месяцев и дней недели из Intl. */
export function capitalize(text: string, intl: string): string {
  return text.slice(0, 1).toLocaleUpperCase(intl) + text.slice(1);
}

export interface Translator {
  readonly locale: Locale;
  readonly dir: 'ltr' | 'rtl';
  /** Тег для Intl и атрибута lang. */
  readonly intl: string;
  /** Сообщение по ключу `пространство.ключ`; для множественного нужен `count`. */
  readonly t: (key: string, params?: Params) => string;
  /** Есть ли сообщение хоть в одном языке цепочки. */
  readonly has: (key: string) => boolean;
  /** Сообщение, разрезанное по плейсхолдерам, — для подстановки React-узлов. */
  readonly parts: <T>(key: string, values: Readonly<Record<string, T>>, count?: number) => (string | T)[];
  readonly number: (value: number) => string;
  /** Порядковое числительное: «3-е», 3rd — формы `shell.ordinal.*` по правилам языка, где нашлось сообщение. */
  readonly ordinal: (value: number) => string;
  /** Число с фиксированным числом знаков после запятой: оценка 8,2. */
  readonly decimal: (value: number, digits: number) => string;
  /** Проценты: значение уже в процентах (42 → «42 %»). */
  readonly percent: (value: number) => string;
  /** Деньги коротко: 12,5 млн €, 850 тыс. €, 850 €. */
  readonly money: (euro: number) => string;
  /** Деньги до евро: 31 500 €. Для сумм, где шаг меньше тысячи, — иначе «32 тыс.» против «32 тыс.». */
  readonly moneyExact: (euro: number) => string;
  /** Игровой день как «8 августа». */
  readonly dayMonth: (day: number) => string;
  /** Игровой день с годом. */
  readonly fullDate: (day: number) => string;
  /** Название месяца 1–12 в именительном падеже с заглавной. */
  readonly monthName: (month: number) => string;
  /** Короткий день недели: 0 — понедельник, как `weekday` ядра. */
  readonly weekdayShort: (index: number) => string;
  /** Время записи файла: дата и часы-минуты. */
  readonly dateTime: (iso: string) => string;
}

/** Найденное сообщение и язык, по чьим правилам считать множественное. */
interface Found {
  readonly message: Message;
  readonly locale: Locale;
}

function splitKey(key: string): [string, string] {
  const dot = key.indexOf('.');
  return dot < 0 ? ['', key] : [key.slice(0, dot), key.slice(dot + 1)];
}

function utc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

export function createTranslator(locale: Locale, catalogs: Catalogs): Translator {
  const info = localeInfo(locale);
  const chain = fallbackChain(locale);
  const plurals = new Map<Locale, Intl.PluralRules>();
  const pluralRules = (code: Locale) => {
    let rules = plurals.get(code);
    if (rules === undefined) {
      rules = new Intl.PluralRules(localeInfo(code).intl);
      plurals.set(code, rules);
    }
    return rules;
  };
  // useGrouping 'min2': год 2026 остаётся «2026», а 12 026 — с разделителем.
  const numbers = new Intl.NumberFormat(info.intl, { useGrouping: 'min2' } as unknown as Intl.NumberFormatOptions);
  const percents = new Intl.NumberFormat(info.intl, { style: 'percent', maximumFractionDigits: 1 });
  const euro = (options: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(info.intl, { style: 'currency', currency: 'EUR', ...options });
  const millions = euro({ notation: 'compact', maximumFractionDigits: 1 });
  const thousands = euro({ notation: 'compact', maximumFractionDigits: 0 });
  const plain = euro({ maximumFractionDigits: 0 });
  const dayMonthFormat = new Intl.DateTimeFormat(info.dates, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const fullDateFormat = new Intl.DateTimeFormat(info.dates, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const monthFormat = new Intl.DateTimeFormat(info.dates, { month: 'long', timeZone: 'UTC' });
  const weekdayFormat = new Intl.DateTimeFormat(info.dates, { weekday: 'short', timeZone: 'UTC' });
  const stampFormat = new Intl.DateTimeFormat(info.dates, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const find = (key: string): Found | undefined => {
    const [namespace, name] = splitKey(key);
    for (const code of chain) {
      const message = catalogs[code]?.[namespace]?.[name];
      if (typeof message === 'string' || isPluralMessage(message)) {
        return { message, locale: code };
      }
    }
    return undefined;
  };

  const number = (value: number) => numbers.format(value);

  const ordinal = (value: number): string => {
    // Правила — языка, чьё сообщение нашлось: запасной английский и в немецком считает 1st, 2nd.
    const { locale: code } = find('shell.ordinal.other') ?? { locale };
    const category = new Intl.PluralRules(localeInfo(code).intl, { type: 'ordinal' }).select(value);
    const own = catalogs[code]?.shell?.[`ordinal.${category}`];
    return t(typeof own === 'string' ? `shell.ordinal.${category}` : 'shell.ordinal.other', { value });
  };

  const text = (key: string, count: number | undefined): string | undefined => {
    const found = find(key);
    if (found === undefined) {
      return undefined;
    }
    if (typeof found.message === 'string') {
      return found.message;
    }
    const forms = found.message;
    const category = pluralRules(found.locale).select(count ?? 0);
    return forms[category] ?? forms.other ?? Object.values(forms)[0] ?? key;
  };

  const t = (key: string, params: Params = {}): string => {
    const count = typeof params.count === 'number' ? params.count : undefined;
    const template = text(key, count);
    if (template === undefined) {
      return key;
    }
    const values: Record<string, string> = {};
    for (const [name, value] of Object.entries(params)) {
      values[name] = typeof value === 'number' ? number(value) : value;
    }
    return splitMessage(template, values).join('');
  };

  return {
    locale,
    dir: info.dir,
    intl: info.intl,
    t,
    has: (key) => find(key) !== undefined,
    parts: (key, values, count) => splitMessage(text(key, count) ?? key, values),
    number,
    ordinal,
    decimal: (value, digits) =>
      new Intl.NumberFormat(info.intl, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value),
    percent: (value) => percents.format(value / 100),
    money: (amount) => {
      const size = Math.abs(amount);
      if (size >= 1_000_000) return millions.format(amount);
      return size >= 1000 ? thousands.format(amount) : plain.format(amount);
    },
    moneyExact: (amount) => plain.format(amount),
    dayMonth: (day) => {
      const date = calendarDate(day);
      return dayMonthFormat.format(utc(date.year, date.month, date.day));
    },
    fullDate: (day) => {
      const date = calendarDate(day);
      return fullDateFormat.format(utc(date.year, date.month, date.day));
    },
    monthName: (month) => capitalize(monthFormat.format(utc(2026, month, 1)), info.intl),
    // 5 января 2026 — понедельник.
    weekdayShort: (index) => capitalize(weekdayFormat.format(utc(2026, 1, 5 + index)), info.intl),
    dateTime: (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? '—' : stampFormat.format(date);
    },
  };
}
