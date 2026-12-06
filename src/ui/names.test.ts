import { describe, expect, it } from 'vitest';
import { nameParts, shortName } from './names.ts';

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
