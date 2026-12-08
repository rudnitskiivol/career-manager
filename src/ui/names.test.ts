import { describe, expect, it } from 'vitest';
import { nameParts, shortName, matchShortNames } from './names.ts';

describe('имена игроков', () => {
  it('фамилия — последнее слово, имя — остальное', () => {
    expect(nameParts('Marco Calvo')).toEqual({ first: 'Marco', last: 'Calvo' });
    expect(shortName('Marco Calvo')).toBe('M. Calvo');
  });

  it('приставка со строчной буквы остаётся в фамилии', () => {
    expect(nameParts('Gijs de Vries')).toEqual({ first: 'Gijs', last: 'de Vries' });
    expect(shortName('Jan van der Berg')).toBe('J. van der Berg');
  });

  it('односложное имя — только фамилия', () => {
    expect(nameParts('Pelé')).toEqual({ first: '', last: 'Pelé' });
    expect(shortName('Pelé')).toBe('Pelé');
  });
});

describe('matchShortNames', () => {
  it('разные инициалы — коротко, тёзки-однофамильцы — полным именем', () => {
    const names = matchShortNames([
      { id: 'a', name: 'Dan Whitlock' },
      { id: 'b', name: 'Eli Whitlock' },
      { id: 'c', name: 'John Marsh' },
      { id: 'd', name: 'Jack Marsh' },
      { id: 'e', name: 'Gijs de Vries' },
    ]);
    expect(names.get('a')).toBe('D. Whitlock');
    expect(names.get('b')).toBe('E. Whitlock');
    expect(names.get('c')).toBe('John Marsh');
    expect(names.get('d')).toBe('Jack Marsh');
    expect(names.get('e')).toBe('G. de Vries');
  });
});
