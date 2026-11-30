/**
 * Проверка каталогов переводов против русского:
 *
 *   npm run i18n:check                 — все языки, у которых есть папка
 *   npm run i18n:check -- de fr        — только эти языки
 *   npm run i18n:check -- de --allow-missing — недостающие ключи не ошибка
 *
 * Ненулевой код выхода, если есть ошибки. См. docs/localization.md.
 */
import { parseArgs } from 'node:util';
import type { Issue } from '../../src/ui/i18n/validate.ts';
import { checkLocale, isIncomplete } from '../../src/ui/i18n/validate.ts';
import { presentLocales, readLocale } from './catalogs.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'allow-missing': { type: 'boolean', default: false } },
});

const source = readLocale('ru');
const locales = positionals.length > 0 ? positionals : presentLocales();
let errors = 0;
let warnings = 0;

function line(issue: Issue): string {
  const where = issue.key === undefined ? `${issue.namespace}.json` : `${issue.namespace}.json  "${issue.key}"`;
  return `  [${issue.kind}] ${where}: ${issue.detail}`;
}

for (const locale of locales) {
  const issues = checkLocale(locale, source, readLocale(locale));
  const soft = values['allow-missing'] === true ? issues.filter(isIncomplete) : [];
  const hard = issues.filter((issue) => !soft.includes(issue));
  errors += hard.length;
  warnings += soft.length;
  const keys = Object.values(source).reduce(
    (sum, file) => sum + (file.ok ? Object.keys(file.data as object).length : 0),
    0,
  );
  const missing = issues.filter((issue) => issue.kind === 'missing').length;
  const status = hard.length === 0 ? 'OK' : `${hard.length} ошибок / errors`;
  console.log(`${locale}: ${status}${missing > 0 ? `; нет перевода / untranslated: ${missing} из ${keys}` : ''}`);
  for (const issue of hard) {
    console.log(line(issue));
  }
}

if (warnings > 0) {
  console.log(`Недостающие ключи пропущены (--allow-missing): ${warnings}`);
}
process.exit(errors > 0 ? 1 : 0);
