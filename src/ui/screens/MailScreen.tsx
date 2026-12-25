/**
 * Почта: лента писем с фильтром по категории. Открытое письмо становится
 * прочитанным; на предложение отвечают прямо из письма.
 */
import { useState } from 'react';
import type { Letter, MailCategory } from '@core/index';
import { isAwaitingReply, MAIL_CATEGORIES, mailCategory, unreadCount } from '@core/index';
import { Badge, Button } from '../components/index.tsx';
import { OfferFacts } from '../components/HagglePanel.tsx';
import { Pill, ScreenHeader as FcHeader } from '../components/Shell.tsx';
import { padAction } from '../state/actions.ts';
import { senderName } from '../senders.ts';
import { useScreenActions } from '../state/layers.ts';
import { EMPTY_SEARCH, setSearch } from '../state/search.ts';
import { Crest } from '../components/Crest.tsx';
import { dayMonth, money } from '../format.ts';
import { categoryLabel, letterLink, letterStatus, letterText, newsHeadlines } from '../mail.ts';
import { euroNames } from '../europe.ts';
import type { GameApi } from '../state/game.ts';
import { t } from '../i18n/index.ts';

type Filter = MailCategory | 'all';

export function MailScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season } = game;
  const mail = season.mail;
  const [filter, setFilter] = useState<Filter>('all');
  // Задача из Центра открывает сразу своё письмо, а не список.
  const [openId, setOpenId] = useState<string | undefined>(game.tab);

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

  useScreenActions([padAction('RS', 'mail:readAll', t('mail.readAll'), game.readAllMail, unread > 0, false)]);

  function open(letter: Letter): void {
    setOpenId(letter.id);
    if (!letter.read) {
      game.readLetter(letter.id);
    }
  }

  return (
    <div className="office">
      <FcHeader
        screen="inbox"
        title={t('mail.title')}
        right={<span className="mut">{t('mail.note', { unread, awaiting })}</span>}
      />
      <div className="pills">
        <Pill pad="RS" alt onClick={game.readAllMail} disabled={unread === 0}>
          {t('mail.readAll')}
        </Pill>
      </div>
      <div className="mail__filters" role="group" aria-label={t('mail.categories')}>
        {(['all', ...MAIL_CATEGORIES] as const).map((category) => (
          <button
            key={category}
            type="button"
            className="button mail__filter"
            aria-pressed={filter === category}
            onClick={() => setFilter(category)}
          >
            {category === 'all' ? t('mail.all') : categoryLabel(category)}
            {unreadIn(category) > 0 && <span className="nav__count">{unreadIn(category)}</span>}
          </button>
        ))}
      </div>
      <div className="mail">
        {letters.length === 0 ? (
          <p className="empty">{t('mail.empty')}</p>
        ) : (
          <ul className="mail__list" aria-label={t('mail.letters')}>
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
                    {t('mail.metaSender', { date: dayMonth(letter.day), sender: senderName(letter, season.world.clubs) })}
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
    </div>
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

/** Главные сделки недели строками ленты: эмблема «откуда» → эмблема «куда», игрок, сумма. */
function NewsList({ letter, game }: { readonly letter: Letter; readonly game: GameApi }): React.JSX.Element {
  const byId = new Map(game.season.world.clubs.map((club) => [club.id, club]));
  return (
    <ul className="mail__news" data-testid="transfer-news">
      {newsHeadlines(letter, game.season).map((deal) => {
        const from = byId.get(deal.fromClubId);
        const to = byId.get(deal.toClubId);
        return (
          <li key={`${deal.playerId}-${deal.day}`} className="mail__deal">
            <span className="mail__clubs">
              {from !== undefined && <Crest club={from} size={22} />}
              <span aria-hidden="true">→</span>
              {to !== undefined && <Crest club={to} size={22} />}
            </span>
            <span className="mail__dealText">
              <b>{deal.playerName}</b>
              <span className="mut">
                {from?.name} → {to?.name}
              </span>
            </span>
            <b className="mail__fee">{deal.kind === 'loan' ? t('letters.transfer-news.loan') : money(deal.fee)}</b>
          </li>
        );
      })}
    </ul>
  );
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
  const link = letterLink(letter);
  const go = () => {
    if (link !== undefined) {
      if (link.player !== undefined) {
        // Без прежних фильтров: игрок обязан найтись, даже если к нам не пойдёт.
        const free = game.season.freeAgents.some((agent) => agent.player.id === letter.playerId);
        setSearch({ ...EMPTY_SEARCH, name: link.player, status: free ? 'free' : 'all' });
      }
      game.openScreen(link.screen, link.tab);
    }
  };
  const goLabel =
    link === undefined
      ? ''
      : link.player !== undefined
        ? t('mail.goToPlayer')
        : t('mail.goTo', { screen: t(`nav.screen.${link.screen}`) });
  useScreenActions(link === undefined ? [] : [padAction('X', 'mail:goTo', goLabel, go)]);
  return (
    <article className="tile mail__letter" aria-label={t('mail.letter')}>
      <p className="tile__title">
        {t('mail.meta', { date: dayMonth(letter.day), category: categoryLabel(mailCategory(letter.kind)) })}
      </p>
      <p className="mail__from" data-testid="letter-from">
        {t('mail.from', { sender: senderName(letter, game.season.world.clubs) })}
      </p>
      <h2 className="section__title">{subject}</h2>
      <p className="mail__body">{body}</p>
      {letter.kind === 'transfer-news' && <NewsList letter={letter} game={game} />}
      <LetterStatus letter={letter} />
      {link !== undefined && (
        <div className="pills">
          <Pill pad="X" onClick={go} testId="letter-link">
            {goLabel}
          </Pill>
        </div>
      )}
      {canReply && letter.kind === 'player-request' && (
        <div className="screen-header__actions">
          <Button variant="primary" onClick={() => game.answerRequest(offerId, true)}>
            {t('mail.promise')}
          </Button>
          <Button onClick={() => game.answerRequest(offerId, false)}>{t('mail.refuse')}</Button>
        </div>
      )}
      {canReply && letter.kind === 'press-conference' && (
        <div className="screen-header__actions">
          <Button variant="primary" onClick={() => game.openPress(offerId)}>
            {t('press.open')}
          </Button>
        </div>
      )}
      {canReply && letter.kind === 'offer-received' && <OfferFacts season={game.season} offerId={offerId} />}
      {canReply && (letter.kind === 'offer-received' || job) && (
        <div className="screen-header__actions">
          <Button
            variant="primary"
            onClick={() => (job ? game.takeJob(offerId) : game.acceptOffer(offerId))}
          >
            {t('mail.accept')}
          </Button>
          {!job && <Button onClick={() => game.openHaggle(offerId)}>{t('contract.haggle.open')}</Button>}
          <Button onClick={() => (job ? game.declineJob(offerId) : game.rejectOffer(offerId))}>
            {t('mail.reject')}
          </Button>
        </div>
      )}
    </article>
  );
}
