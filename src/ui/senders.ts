/**
 * Отправители писем, как в почте FC: письмо пишет человек — совет, помощник,
 * скаут, врач, игрок, — а не журнал событий. Ядро отдаёт только код письма;
 * кто его подписал, решает интерфейс.
 */
import type { Club, Letter, MailKind } from '@core/index';
import { t } from './i18n/index.ts';

/** Роли отправителей. `player` и `otherClub` подписываются именем из письма. */
export const SENDERS = [
  'board',
  'director',
  'assistant',
  'medical',
  'chiefScout',
  'youth',
  'press',
  'league',
  'news',
  'player',
  'otherClub',
] as const;

export type SenderId = (typeof SENDERS)[number];

const SENDER_OF: Readonly<Record<MailKind, SenderId>> = {
  'offer-received': 'otherClub',
  'window-opened': 'director',
  'window-deadline': 'director',
  'window-closed': 'director',
  'player-injured': 'medical',
  'player-recovered': 'medical',
  'player-suspended': 'assistant',
  'player-departed': 'director',
  'player-request': 'player',
  'pledge-kept': 'player',
  'pledge-broken': 'player',
  'match-result': 'assistant',
  'cup-result': 'assistant',
  'cup-draw': 'league',
  'euro-result': 'assistant',
  'euro-draw': 'league',
  'season-summary': 'league',
  'division-move': 'league',
  'playoff-draw': 'league',
  'playoff-result': 'league',
  'objective-set': 'board',
  'career-event': 'board',
  'job-offer': 'otherClub',
  'press-conference': 'press',
  'scout-report': 'youth',
  'academy-left': 'youth',
  'release-clause': 'director',
  'scout-player': 'chiefScout',
  'dev-position': 'assistant',
  'player-retiring': 'player',
  'development-summary': 'assistant',
  'contracts-expiring': 'director',
  'pre-contract': 'director',
  'transfer-request': 'player',
  'transfer-news': 'news',
};

export function senderOf(letter: Pick<Letter, 'kind' | 'playerName' | 'clubId'>, clubs: readonly Club[]): SenderId {
  const sender = SENDER_OF[letter.kind];
  // Без имени в письме подпись роли надёжнее пустой строки.
  if (sender === 'player' && letter.playerName === undefined) return 'assistant';
  if (sender === 'otherClub' && clubs.every((club) => club.id !== letter.clubId)) return 'board';
  return sender;
}

/** Подпись отправителя: роль или имя игрока, совет другого клуба — с названием клуба. */
export function senderName(letter: Pick<Letter, 'kind' | 'playerName' | 'clubId'>, clubs: readonly Club[]): string {
  const sender = senderOf(letter, clubs);
  if (sender === 'player') return letter.playerName ?? '';
  if (sender === 'otherClub') {
    const club = clubs.find((one) => one.id === letter.clubId);
    return t('mail.sender.otherClub', { club: club?.name ?? '' });
  }
  return t(`mail.sender.${sender}`);
}
