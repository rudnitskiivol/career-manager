/**
 * Канонический JSON для сохранений: ключи объектов пишутся по алфавиту,
 * поля со значением undefined опускаются. Тогда одно и то же состояние даёт
 * один и тот же текст независимо от порядка полей в коде и от платформы,
 * а сейвы можно сравнивать побайтово (см. docs/plan.md, раздел 4, пункт 6).
 */
import { CodedError } from '../errors.ts';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

function writeString(value: string): string {
  return JSON.stringify(value);
}

function writeNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error('В сохранении допустимы только конечные числа');
  }
  return JSON.stringify(value);
}

/** Текст значения; порядок ключей — алфавитный. */
export function canonicalJson(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return writeString(value);
  }
  if (typeof value === 'number') {
    return writeNumber(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => (item === undefined ? 'null' : canonicalJson(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const keys = Object.keys(source).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const item = source[key];
      if (item === undefined) {
        continue;
      }
      parts.push(`${writeString(key)}:${canonicalJson(item)}`);
    }
    return `{${parts.join(',')}}`;
  }
  throw new Error(`Значение типа ${typeof value} нельзя сохранить`);
}

/** Разбор текста сейва с понятной ошибкой вместо исключения движка. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new CodedError('save.not-json', {}, 'Файл сохранения повреждён: это не JSON');
  }
}
