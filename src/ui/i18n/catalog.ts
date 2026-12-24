/**
 * Русский каталог — источник истины: подключается статически (он же последний
 * запасной язык), и из его типа выводятся ключи. Ключ, которого нет в русском
 * каталоге, не проходит `npm run typecheck`. Новое пространство добавляется
 * сюда отдельным импортом; тест сверяет список с файлами папки `locales/ru`.
 */
import common from './locales/ru/common.json';
import format from './locales/ru/format.json';
import player from './locales/ru/player.json';
import competitions from './locales/ru/competitions.json';
import data from './locales/ru/data.json';
import letters from './locales/ru/letters.json';
import settings from './locales/ru/settings.json';
import nav from './locales/ru/nav.json';
import leagues from './locales/ru/leagues.json';
import notes from './locales/ru/notes.json';
import errors from './locales/ru/errors.json';
import menu from './locales/ru/menu.json';
import sim from './locales/ru/sim.json';
import hub from './locales/ru/hub.json';
import briefing from './locales/ru/briefing.json';
import development from './locales/ru/development.json';
import career from './locales/ru/career.json';
import finance from './locales/ru/finance.json';
import contract from './locales/ru/contract.json';
import table from './locales/ru/table.json';
import europe from './locales/ru/europe.json';
import mail from './locales/ru/mail.json';
import calendar from './locales/ru/calendar.json';
import training from './locales/ru/training.json';
import match from './locales/ru/match.json';
import newCareer from './locales/ru/newCareer.json';
import live from './locales/ru/live.json';
import academy from './locales/ru/academy.json';
import squad from './locales/ru/squad.json';
import season from './locales/ru/season.json';
import transfers from './locales/ru/transfers.json';
import shell from './locales/ru/shell.json';
import central from './locales/ru/central.json';
import prematch from './locales/ru/prematch.json';
import squadHub from './locales/ru/squadHub.json';
import team from './locales/ru/team.json';
import market from './locales/ru/market.json';
import youth from './locales/ru/youth.json';
import office from './locales/ru/office.json';
import fin from './locales/ru/fin.json';
import press from './locales/ru/press.json';
// @imports

export const RU = {
  common,
  format,
  player,
  competitions,
  data,
  letters,
  settings,
  nav,
  leagues,
  notes,
  errors,
  menu,
  sim,
  hub,
  briefing,
  development,
  career,
  finance,
  contract,
  table,
  europe,
  mail,
  calendar,
  training,
  match,
  newCareer,
  live,
  academy,
  squad,
  season,
  transfers,
  shell,
  central,
  prematch,
  squadHub,
  team,
  market,
  youth,
  office,
  fin,
  press,
  // @namespaces
} as const;

type Ru = typeof RU;

type KeysOf<N extends keyof Ru, Want> = {
  [K in keyof Ru[N] & string]: Ru[N][K] extends Want ? `${N}.${K}` : never;
}[keyof Ru[N] & string];

type AllKeys<Want> = { [N in keyof Ru & string]: KeysOf<N, Want> }[keyof Ru & string];

/** Ключ обычного сообщения. */
export type MessageKey = AllKeys<string>;

/** Ключ сообщения с формами множественного числа: ему нужен параметр `count`. */
export type PluralKey = AllKeys<{ readonly other: string }>;

export type Key = MessageKey | PluralKey;

export type NamespaceId = keyof Ru & string;
