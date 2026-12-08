import { describe, expect, it } from 'vitest';
import type { Club } from '@core/index';
import { MAIL_KINDS } from '@core/index';
import { SENDERS, senderName, senderOf } from './senders.ts';

const club = { id: 'c1', name: 'Bramley Town' } as Club;

describe('отправители писем', () => {
  it('у каждого кода письма есть отправитель с подписью', () => {
    for (const kind of MAIL_KINDS) {
      const letter = { kind, playerName: 'Marco Calvo', clubId: club.id };
      expect(SENDERS).toContain(senderOf(letter, [club]));
      expect(senderName(letter, [club])).not.toBe('');
    }
  });

  it('игрок подписывает письмо своим именем, чужой совет — названием клуба', () => {
    expect(senderName({ kind: 'transfer-request', playerName: 'Marco Calvo' }, [])).toBe('Marco Calvo');
    expect(senderName({ kind: 'job-offer', clubId: club.id }, [club])).toContain('Bramley Town');
  });

  it('без имени или клуба в письме подпись — роль, а не пустая строка', () => {
    expect(senderOf({ kind: 'transfer-request' }, [])).toBe('assistant');
    expect(senderOf({ kind: 'offer-received', clubId: 'gone' }, [club])).toBe('board');
  });
});
