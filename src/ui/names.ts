/**
 * Имя игрока в духе FC: в списках — «M. Calvo», в панели — имя мелко и
 * ФАМИЛИЯ крупно. Фамилия — последнее слово; у односложного имени имени нет.
 */

export interface NameParts {
  readonly first: string;
  readonly last: string;
}

/** Приставки фамилий со строчной буквы: «Gijs de Vries» → фамилия «de Vries». */
const PARTICLES = new Set(['de', 'da', 'di', 'do', 'dos', 'das', 'del', 'della', 'der', 'den', 'van', 'von', 'le', 'la', 'du', 'ter', 'ten', 'bin', 'al', 'el']);

export function nameParts(name: string): NameParts {
  const words = name.trim().split(/\s+/);
  if (words.length <= 1) {
    return { first: '', last: words[0] ?? '' };
  }
  let start = words.length - 1;
  while (start > 1 && PARTICLES.has(words[start - 1] ?? '')) {
    start -= 1;
  }
  return { first: words.slice(0, start).join(' '), last: words.slice(start).join(' ') };
}

/** «Marco Calvo» → «M. Calvo». */
export function shortName(name: string): string {
  const { first, last } = nameParts(name);
  return first === '' ? last : `${first.charAt(0)}. ${last}`;
}
