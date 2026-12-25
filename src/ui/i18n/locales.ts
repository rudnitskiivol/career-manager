/**
 * Языки игры — набор EA SPORTS FC 26 в Steam — и выбор языка по настройкам
 * системы. Коды совпадают с именами папок каталогов в `locales/`.
 */

export const LOCALES = [
  'ru',
  'en',
  'fr',
  'it',
  'de',
  'es',
  'es-419',
  'ar',
  'nl',
  'ja',
  'ko',
  'pl',
  'pt-BR',
  'pt-PT',
  'zh-Hans',
  'zh-Hant',
  'tr',
  'cs',
  'da',
  'nb',
  'sv',
] as const;

export type Locale = (typeof LOCALES)[number];

/** Исходный язык: из него выводятся ключи, он же — последний запасной. */
export const SOURCE_LOCALE: Locale = 'ru';

/** Язык по умолчанию, когда язык системы не из списка. */
export const DEFAULT_LOCALE: Locale = 'en';

export interface LocaleInfo {
  readonly code: Locale;
  /** Самоназвание: так язык подписан в списке выбора на любом языке интерфейса. */
  readonly endonym: string;
  readonly dir: 'ltr' | 'rtl';
  /** Тег для Intl: арабский — с латинскими цифрами, как счёт и рейтинги в строках. */
  readonly intl: string;
  /** Тег для дат: у английского они британские («8 August»), а деньги — как в FC (€12.5M). */
  readonly dates: string;
}

// Самоназвания не переводятся: это данные о языках, а не текст интерфейса.
const ENDONYMS: Record<Locale, string> = {
  ru: 'Русский',
  en: 'English',
  fr: 'Français',
  it: 'Italiano',
  de: 'Deutsch',
  es: 'Español – España',
  'es-419': 'Español – Latinoamérica',
  ar: 'العربية',
  nl: 'Nederlands',
  ja: '日本語',
  ko: '한국어',
  pl: 'Polski',
  'pt-BR': 'Português – Brasil',
  'pt-PT': 'Português – Portugal',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  tr: 'Türkçe',
  cs: 'Čeština',
  da: 'Dansk',
  nb: 'Norsk',
  sv: 'Svenska',
};

const INTL_TAGS: Partial<Record<Locale, string>> = {
  ar: 'ar-u-nu-latn',
  es: 'es-ES',
};

export function localeInfo(code: Locale): LocaleInfo {
  return {
    code,
    endonym: ENDONYMS[code],
    dir: code === 'ar' ? 'rtl' : 'ltr',
    intl: INTL_TAGS[code] ?? code,
    dates: code === 'en' ? 'en-GB' : (INTL_TAGS[code] ?? code),
  };
}

export function isLocale(value: string | null | undefined): value is Locale {
  return value !== null && value !== undefined && (LOCALES as readonly string[]).includes(value);
}

/** Страны, где говорят на латиноамериканском испанском, — всё, кроме Испании. */
function spanish(region: string | undefined): Locale {
  return region === undefined || region === 'ES' ? 'es' : 'es-419';
}

/** Португальский без региона — бразильский: его аудитория больше. */
function portuguese(region: string | undefined): Locale {
  return region === undefined || region === 'BR' ? 'pt-BR' : 'pt-PT';
}

function chinese(script: string | undefined, region: string | undefined): Locale {
  if (script === 'Hant') return 'zh-Hant';
  if (script === 'Hans') return 'zh-Hans';
  return region === 'TW' || region === 'HK' || region === 'MO' ? 'zh-Hant' : 'zh-Hans';
}

/** Язык игры для одного тега BCP 47 из настроек системы или undefined. */
export function matchLocale(tag: string): Locale | undefined {
  const parts = tag.trim().replace(/_/g, '-').split('-').filter((part) => part !== '');
  const language = parts[0]?.toLowerCase();
  if (language === undefined) {
    return undefined;
  }
  let script: string | undefined;
  let region: string | undefined;
  for (const part of parts.slice(1)) {
    if (part.length === 4 && script === undefined && region === undefined) {
      script = part[0]?.toUpperCase() + part.slice(1).toLowerCase();
    } else if ((part.length === 2 || /^\d{3}$/.test(part)) && region === undefined) {
      region = part.toUpperCase();
    }
  }
  switch (language) {
    case 'es':
      return spanish(region);
    case 'pt':
      return portuguese(region);
    case 'zh':
      return chinese(script, region);
    case 'no':
    case 'nb':
    case 'nn':
      return 'nb';
    default:
      return LOCALES.find((code) => code === language);
  }
}

/** Первый подходящий язык из списка системы; ничего не подошло — английский. */
export function detectLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const locale = matchLocale(tag);
    if (locale !== undefined) {
      return locale;
    }
  }
  return DEFAULT_LOCALE;
}

/** Цепочка поиска сообщения: язык, затем английский, затем русский — без повторов. */
export function fallbackChain(locale: Locale): readonly Locale[] {
  return [...new Set<Locale>([locale, DEFAULT_LOCALE, SOURCE_LOCALE])];
}
