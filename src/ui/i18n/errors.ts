/**
 * Текст ошибки для игрока: у структурных ошибок ядра и платформы — сообщение
 * каталога по коду, у прочих (невозможные состояния) — их собственный текст.
 */
import type { CoreErrorCode } from '@core/index';
import { CodedError, isCodedError } from '@core/index';
import type { PackErrorCode } from '@platform/packs';
import type { MessageKey } from './catalog.ts';
import { i18n, t } from './index.ts';

/** Ошибки самого интерфейса: проверка id пакета перед сохранением. */
export type UiErrorCode = 'pack.id-format' | 'pack.id-reserved';

export type ErrorCode = CoreErrorCode | PackErrorCode | UiErrorCode;

// У каждого кода есть сообщение в русском каталоге — иначе typecheck падает здесь.
type Unlisted = Exclude<`errors.${ErrorCode}`, MessageKey>;
const EVERY_CODE_LISTED: [Unlisted] extends [never] ? true : Unlisted = true;
void EVERY_CODE_LISTED;

export function uiError(code: UiErrorCode, params: Readonly<Record<string, string | number>>, message: string): CodedError<UiErrorCode> {
  return new CodedError(code, params, message);
}

export function errorText(error: unknown): string {
  if (isCodedError(error)) {
    const key = `errors.${error.code}`;
    if (i18n().has(key)) {
      return t(key as MessageKey, error.params);
    }
  }
  return error instanceof Error ? error.message : t('errors.unknown');
}
