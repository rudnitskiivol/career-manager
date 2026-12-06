/**
 * Имя игрока в духе FC: в списках — «M. Calvo», в панели — имя мелко и
 * ФАМИЛИЯ крупно. Фамилия — последнее слово; у односложного имени имени нет.
 */

export interface NameParts {
  readonly first: string;
  readonly last: string;
}

export function nameParts(name: string): NameParts {
  const words = name.trim().split(/\s+/);
  if (words.length <= 1) {
    return { first: '', last: words[0] ?? '' };
  }
  return { first: words.slice(0, -1).join(' '), last: words[words.length - 1] ?? '' };
}

/** «Marco Calvo» → «M. Calvo». */
export function shortName(name: string): string {
  const { first, last } = nameParts(name);
  return first === '' ? last : `${first.charAt(0)}. ${last}`;
}
