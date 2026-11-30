/**
 * Ошибки, которые видит игрок: код и параметры вместо готового текста — ядро
 * не знает языков, текст по коду собирает интерфейс из каталога. Русское
 * `message` остаётся для журналов и тестов. Ошибки невозможных состояний
 * остаются обычными `Error`.
 */

/** Чтение и проверка сохранения. */
export type SaveErrorCode =
  | 'save.not-json'
  | 'save.version'
  | 'save.object'
  | 'save.array'
  | 'save.string'
  | 'save.int'
  | 'save.bool'
  | 'save.one-of'
  | 'save.traits'
  | 'save.integration'
  | 'save.retiring'
  | 'save.numbers'
  | 'save.unknown-club'
  | 'save.club-division'
  | 'save.potential'
  | 'save.unknown-country'
  | 'save.euro-club'
  | 'save.club-missing'
  | 'save.dataset-mismatch';

/** Пирамида мира: размеры дивизионов, повышение и вылет. */
export type WorldErrorCode =
  | 'world.club-division'
  | 'world.countries'
  | 'world.division-ids'
  | 'world.tiers'
  | 'world.even'
  | 'world.top-promote'
  | 'world.bottom-relegate'
  | 'world.balance'
  | 'world.places';

/** Проверка датасета лиги из пакета. Параметр `path` — поле в JSON пакета. */
export type DatasetErrorCode =
  | 'dataset.object'
  | 'dataset.string'
  | 'dataset.int-range'
  | 'dataset.strings'
  | 'dataset.unique'
  | 'dataset.position'
  | 'dataset.attribute'
  | 'dataset.player-field'
  | 'dataset.overall-or-attributes'
  | 'dataset.alt-positions-size'
  | 'dataset.alt-positions-unique'
  | 'dataset.potential'
  | 'dataset.traits-size'
  | 'dataset.trait'
  | 'dataset.traits-unique'
  | 'dataset.traits-conflict'
  | 'dataset.number'
  | 'dataset.players'
  | 'dataset.numbers-unique'
  | 'dataset.squad-size'
  | 'dataset.clubs-even'
  | 'dataset.bool'
  | 'dataset.divisions'
  | 'dataset.division-ids'
  | 'dataset.coefficients'
  | 'dataset.coefficient'
  | 'dataset.country-ids'
  | 'dataset.division-ids-world'
  | 'dataset.countries'
  | 'dataset.nations'
  | 'dataset.colors'
  | 'dataset.color'
  | 'dataset.pattern'
  | 'dataset.name-pools'
  | 'dataset.nation-ids'
  | 'dataset.clubs-or-divisions'
  | 'dataset.club-short-names'
  | 'dataset.unknown-club'
  | 'dataset.divisions-or-countries'
  | 'dataset.player-name'
  | 'dataset.club-names'
  | 'dataset.club-short-unique'
  | 'dataset.nation'
  | 'dataset.no-nations'
  | 'dataset.player-nation';

export type CoreErrorCode = SaveErrorCode | WorldErrorCode | DatasetErrorCode;

export type ErrorParams = Readonly<Record<string, string | number>>;

export class CodedError<Code extends string = CoreErrorCode> extends Error {
  readonly code: Code;
  readonly params: ErrorParams;

  constructor(code: Code, params: ErrorParams, message: string) {
    super(message);
    this.name = 'CodedError';
    this.code = code;
    this.params = params;
  }
}

export function isCodedError(error: unknown): error is CodedError<string> {
  return error instanceof CodedError;
}
