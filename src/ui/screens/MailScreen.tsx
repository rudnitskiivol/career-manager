/**
 * Почта: лента писем с фильтром по категории. Открытое письмо становится
 * прочитанным; на предложение отвечают прямо из письма.
 */
import { useState } from 'react';
import type { Letter, MailCategory } from '@core/index';
import { isAwaitingReply, MAIL_CATEGORIES, mailCategory, unreadCount } from '@core/index';
import { Badge, Button, ScreenHeader } from '../components/index.tsx';
import { dayMonth } from '../format.ts';
import { CATEGORY_LABELS, letterStatus, letterText } from '../mail.ts';
import { euroNames } from '../europe.ts';
import type { GameApi } from '../state/game.ts';

type Filter = MailCategory | 'all';

export function MailScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season } = game;
  const mail = season.mail;
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | undefined>(undefined);

  // Новые письма сверху: лента читается от сегодняшнего дня назад.
  const letters = [...mail.letters]
    .reverse()
    .filter((letter) => filter === 'all' || mailCategory(letter.kind) === filter);
  const opened = mail.letters.find((letter) => letter.id === openId);
  const unread = unreadCount(mail);
  const awaiting = mail.letters.filter(isAwaitingReply).length;
  const unreadIn = (category: Filter) =>
    mail.letters.filter(
      (letter) => !letter.read && (category === 'all' || mailCategory(letter.kind) === category),
    ).length;

  function open(letter: Letter): void {
    setOpenId(letter.id);
    if (!letter.read) {
      game.readLetter(letter.id);
    }
  }

  return (
    <>
      <ScreenHeader
        title="Почта"
        note={`Непрочитанных: ${unread} · ждут ответа: ${awaiting}`}
        actions={
          <Button onClick={game.readAllMail} disabled={unread === 0}>
            Прочитать все
          </Button>
        }
      />
      <div className="mail__filters" role="group" aria-label="Категории">
        {(['all', ...MAIL_CATEGORIES] as const).map((category) => (
          <button
            key={category}
            type="button"
            className="button mail__filter"
            aria-pressed={filter === category}
            onClick={() => setFilter(category)}
          >
            {category === 'all' ? 'Все' : CATEGORY_LABELS[category]}
            {unreadIn(category) > 0 && <span className="nav__count">{unreadIn(category)}</span>}
          </button>
        ))}
      </div>
      <div className="mail">
        {letters.length === 0 ? (
          <p className="empty">Писем нет</p>
        ) : (
          <ul className="mail__list" aria-label="Письма">
            {letters.map((letter) => (
              <li key={letter.id}>
                <button
                  type="button"
                  className="mail__item"
                  data-unread={!letter.read}
                  aria-current={letter.id === openId ? 'true' : undefined}
                  onClick={() => open(letter)}
                >
                  <span className="mail__meta">
                    {dayMonth(letter.day)} · {CATEGORY_LABELS[mailCategory(letter.kind)]}
                  </span>
                  <span className="mail__subject">{letterText(letter, season, euroNames(game.dataset)).subject}</span>
                  <LetterStatus letter={letter} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {opened !== undefined && <LetterView letter={opened} game={game} />}
      </div>
    </>
  );
}

function LetterStatus({ letter }: { readonly letter: Letter }): React.JSX.Element | null {
  const status = letterStatus(letter);
  if (status === undefined) {
    return null;
  }
  const tone =
    letter.resolution === 'accepted'
      ? 'win'
      : letter.resolution === undefined
        ? 'draw'
        : letter.resolution === 'expired'
          ? 'loss'
          : 'neutral';
  return <Badge tone={tone}>{status}</Badge>;
}

function LetterView({
  letter,
  game,
}: {
  readonly letter: Letter;
  readonly game: GameApi;
}): React.JSX.Element {
  const { subject, body } = letterText(letter, game.season, euroNames(game.dataset));
  const offerId = letter.offerId;
  const canReply = isAwaitingReply(letter) && offerId !== undefined;
  const job = letter.kind === 'job-offer';
  return (
    <article className="tile mail__letter" aria-label="Письмо">
      <p className="tile__title">
        {dayMonth(letter.day)} · {CATEGORY_LABELS[mailCategory(letter.kind)]}
      </p>
      <h2 className="section__title">{subject}</h2>
      <p className="mail__body">{body}</p>
      <LetterStatus letter={letter} />
      {canReply && letter.kind === 'player-request' && (
        <div className="screen-header__actions">
          <Button variant="primary" onClick={() => game.answerRequest(offerId, true)}>
            Пообещать место
          </Button>
          <Button onClick={() => game.answerRequest(offerId, false)}>Отказать</Button>
        </div>
      )}
      {canReply && letter.kind === 'press-conference' && (
        <div className="screen-header__actions">
          <Button variant="primary" onClick={() => game.answerPress(offerId, 'praise')}>
            Похвалить команду
          </Button>
          <Button onClick={() => game.answerPress(offerId, 'demand')}>Потребовать большего</Button>
          <Button onClick={() => game.answerPress(offerId, 'silent')}>Промолчать</Button>
        </div>
      )}
      {canReply && (letter.kind === 'offer-received' || job) && (
        <div className="screen-header__actions">
          <Button
            variant="primary"
            onClick={() => (job ? game.takeJob(offerId) : game.acceptOffer(offerId))}
          >
            Принять
          </Button>
          <Button onClick={() => (job ? game.declineJob(offerId) : game.rejectOffer(offerId))}>
            Отклонить
          </Button>
        </div>
      )}
    </article>
  );
}
