/**
 * Центр, как Central в FC 26: слева крупная дата, следующее событие с
 * эмблемами и местами в таблице, одна кнопка «Продолжить» и список задач;
 * справа карусель карточек «Последний матч» и «Таблица». Вторичные действия
 * симуляции (сезон целиком, новый сезон) — в меню рядом с «Продолжить».
 */
import type { Club, ClubId, Letter, Player } from '@core/index';
import {
  atSeasonEnd,
  daysLeftInWindow,
  expiringPlayers,
  isAwaitingReply,
  isMatchDay,
  isSeasonFinished,
  managedDivision,
  ownRoundsDone,
  seasonRoundCount,
  seasonTable,
  tablePosition,
  windowAt,
  weekday,
} from '@core/index';
import { useState } from 'react';
import type { ClubMatch } from '../competitions.ts';
import { clubMatches } from '../competitions.ts';
import { Crest } from '../components/Crest.tsx';
import { Pill } from '../components/Shell.tsx';
import { euroNames } from '../europe.ts';
import { dayMonth, fullDate, objectiveText, playerNameMap, ratingText, score, stopText, weekdayShort } from '../format.ts';
import { letterText } from '../mail.ts';
import { shortName } from '../names.ts';
import { matchRatingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { tableWindow } from './OfficeSection.tsx';

type TaskIcon = 'mail' | 'injury' | 'contract' | 'ban' | 'offer';

interface Task {
  readonly id: string;
  readonly icon: TaskIcon;
  readonly text: string;
  readonly tone?: 'warn' | 'loss';
  readonly run: () => void;
}

/** Значки задач — свои линии в стиле макета, не иконки EA. */
function TaskGlyph({ icon }: { readonly icon: TaskIcon }): React.JSX.Element {
  const paths: Record<TaskIcon, React.JSX.Element> = {
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </>
    ),
    injury: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M12 8v8M8 12h8" />
      </>
    ),
    contract: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M14 3v5h5M9 13h7M9 17h5" />
      </>
    ),
    ban: (
      <>
        <rect x="7" y="3" width="10" height="16" rx="2" />
        <path d="M4 21h16" />
      </>
    ),
    offer: <path d="M4 8l4-4 4 4M8 4v12M20 16l-4 4-4-4M16 20V8" />,
  };
  return (
    <svg
      className="task__icon"
      data-icon={icon}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {paths[icon]}
    </svg>
  );
}

/** Значок турнира: инициалы названия, как круглый логотип в FC. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

export function CentralScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const byId = new Map(clubs.map((club) => [club.id, club]));
  const division = managedDivision(season);
  const table = seasonTable(season);
  const own = table.find((row) => row.clubId === clubId);
  const started = (own?.played ?? 0) > 0;
  const europe = euroNames(game.dataset);
  const matches = clubMatches(season, clubId, europe);
  const next = matches.find((match) => match.result === undefined && match.date >= season.date);
  const last = [...matches].reverse().find((match) => match.result !== undefined);
  const idle = !season.career.employed;
  const locked = idle || game.busy !== undefined;
  const matchDay = isMatchDay(season);
  const finished = isSeasonFinished(season);
  const seasonOver = atSeasonEnd(season);
  const [card, setCard] = useState(0);
  const [menu, setMenu] = useState(false);

  // Новый сезон — через разбор сезона с вердиктом совета, как в FC.
  const review = () => game.openScreen('review');
  // Главная кнопка дня: в день тура — к матчу, после сезона — новый сезон.
  const primary =
    finished && seasonOver
      ? { id: 'season:new', title: t('nav.action.newSeason'), run: review }
      : matchDay
        ? { id: 'season:prematch', title: t('central.toMatch'), run: () => game.openScreen('prematch') }
        : { id: 'season:continue', title: t('nav.action.continue'), run: game.continueDay };

  const cards = [
    ...(last === undefined ? [] : (['last'] as const)),
    ...(started ? (['table'] as const) : []),
    ...(!started ? (['season'] as const) : []),
  ];
  const shown = cards[Math.min(card, cards.length - 1)] ?? 'season';
  const flip = (step: number) => setCard((index) => (Math.min(index, cards.length - 1) + step + cards.length) % cards.length);

  useScreenActions([
    // B закрывает открытое меню симуляции раньше, чем «Выход» из Центра.
    padAction('B', 'menu:close', t('nav.close'), () => setMenu(false), menu),
    { ...padAction('X', primary.id, primary.title, primary.run, !locked, false), alt: 'Space' },
    {
      id: 'season:to-event',
      title: t('nav.action.toEvent'),
      code: 'Space',
      shift: true,
      enabled: !seasonOver && !locked,
      run: game.toEvent,
    },
    // Новый сезон с клавиатуры (N) — как пункт меню, когда туры сыграны.
    {
      id: 'season:new-key',
      title: t('nav.action.newSeason'),
      code: 'KeyN',
      enabled: finished && !locked,
      run: review,
    },
    padAction('RS_LEFT', 'cards:prev', t('central.prevCard'), () => flip(-1), cards.length > 1, false),
    padAction('RS_RIGHT', 'cards:next', t('central.nextCard'), () => flip(1), cards.length > 1, false),
    { ...padAction('RS', 'cards:hint', t('central.flip'), () => undefined, cards.length > 1), keys: '[ ]' },
    padAction('Y', 'cards:table', t('central.fullTable'), () => game.openScreen('standings'), shown === 'table', false),
  ]);

  const tasks = buildTasks(game, t);
  // Строка сезона: год, дивизион и тур — то, чего в крупной дате нет.
  const noteParams = {
    date: fullDate(season.date),
    division: dataName('division', division.id, division.name),
    round: season.nextRound,
    rounds: seasonRoundCount(season),
  };
  const seasonNote = finished
    ? t('hub.note.finished', noteParams)
    : ownRoundsDone(season)
      ? t('hub.note.waiting', noteParams)
      : t('hub.note.round', noteParams);
  const daysTo = next === undefined ? undefined : next.date - season.date;
  const window = windowAt(season.date);
  const windowLeft = daysLeftInWindow(season.date);
  const subline = [
    daysTo === undefined
      ? finished
        ? t('central.seasonOver')
        : undefined
      : daysTo === 0
        ? t('central.matchToday')
        : t('central.nextIn', { count: daysTo }),
    window === 'closed'
      ? undefined
      : windowLeft <= 1
        ? t('central.windowLast')
        : t('central.windowOpen', { count: windowLeft }),
  ].filter((part) => part !== undefined);
  // Остановка «письмо ждёт ответа» устаревает, как только на письмо ответили.
  const showStop =
    game.stop !== undefined &&
    !idle &&
    (game.stop !== 'mail' || season.mail.letters.some((letter) => isAwaitingReply(letter)));

  return (
    <div className="central">
      <div className="central__main">
        <h1 className="central__date">
          {t('central.date', { weekday: weekdayShort(weekday(season.date)), date: dayMonth(season.date) })}
        </h1>
        <p className="central__season" data-testid="season-note">
          {seasonNote}
        </p>
        {subline.length > 0 && <p className="central__sub">{subline.join(' · ')}</p>}
        {showStop && (
          <p className="central__stop" role="status" data-testid="stop-note">
            {stopText(game.stop)}
          </p>
        )}
        <span className="central__rule" aria-hidden="true" />
        <NextEvent game={game} next={next} started={started} table={table} byId={byId} />
        <div className="central__actions">
          <Pill pad="X" primary onClick={primary.run} disabled={locked} testId="advance">
            {primary.title}
          </Pill>
          <span className="central__menu">
            <Pill alt onClick={() => setMenu((open) => !open)} testId="sim-menu">
              {t('central.simMenu')}
            </Pill>
            {menu && (
              <span className="menu" role="menu" aria-label={t('central.simMenu')}>
                <button
                  type="button"
                  role="menuitem"
                  className="menu__item"
                  disabled={seasonOver || locked}
                  data-testid="sim-to-event"
                  onClick={() => {
                    setMenu(false);
                    game.toEvent();
                  }}
                >
                  {t('nav.action.toEvent')}
                </button>
                {finished && !seasonOver && (
                  <button
                    type="button"
                    role="menuitem"
                    className="menu__item"
                    disabled={locked}
                    onClick={() => {
                      setMenu(false);
                      review();
                    }}
                  >
                    {t('nav.action.newSeason')}
                  </button>
                )}
              </span>
            )}
          </span>
        </div>
        <ul className="tasks" aria-label={t('central.tasks')}>
          {tasks.slice(0, 5).map((task) => (
            <li key={task.id}>
              <button type="button" className="task" data-tone={task.tone} onClick={task.run}>
                <TaskGlyph icon={task.icon} />
                <span>{task.text}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="central__count">
          {tasks.length === 0 ? t('central.noTasks') : t('central.taskCount', { count: tasks.length })}
        </p>
      </div>
      <aside className="central__side" aria-label={t('central.cards')}>
        {shown === 'last' && last !== undefined && <LastMatchCard game={game} match={last} byId={byId} />}
        {shown === 'table' && (
          <section className="panel ccard ccard--static" aria-label={t('nav.screen.standings')}>
            <h2 className="ccard__title">{t('nav.screen.standings')}</h2>
            <span className="ccard__status">{dataName('division', division.id, division.name)}</span>
            <span className="ccard__body">
              {tableWindow(table, clubId).map((row) => {
                const rowClub = byId.get(row.clubId);
                return (
                  <span key={row.clubId} className="trow" data-own={row.clubId === clubId}>
                    <span className="mut">{table.indexOf(row) + 1}</span>
                    <span className="trow__club">
                      {rowClub !== undefined && <Crest club={rowClub} size={16} />}
                      {rowClub?.name}
                    </span>
                    <b>{row.points}</b>
                  </span>
                );
              })}
            </span>
            <button type="button" className="ccard__more" onClick={() => game.openScreen('standings')}>
              {t('central.fullTable')}
            </button>
          </section>
        )}
        {shown === 'season' && (
          <section className="panel ccard ccard--static" aria-label={t('central.seasonCard')}>
            <h2 className="ccard__title">{t('central.seasonCard')}</h2>
            <span className="ccard__status">{dataName('division', division.id, division.name)}</span>
            <span className="ccard__body">
              <span className="cbox">
                <span className="mut">{t('central.objective')}</span>
                <b>{objectiveText(season.career.objective.targetPlace, division)}</b>
              </span>
              <span className="cline">
                <span className="mut">{t('central.clubs')}</span>
                <b>{division.clubIds.length}</b>
              </span>
              {next !== undefined && (
                <span className="cline">
                  <span className="mut">{t('central.firstMatch')}</span>
                  <b>{dayMonth(next.date)}</b>
                </span>
              )}
            </span>
          </section>
        )}
        {cards.length > 1 && (
          <div className="dots" role="group" aria-label={t('central.cards')}>
            {cards.map((id, index) => (
              <button
                key={id}
                type="button"
                tabIndex={-1}
                className="dots__dot"
                data-on={id === shown}
                aria-label={id === 'last' ? t('hub.last') : t('nav.screen.standings')}
                onClick={() => setCard(index)}
              />
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

/** Следующее событие: турнир и дата, две эмблемы и названия с местом в таблице. */
function NextEvent({
  game,
  next,
  started,
  table,
  byId,
}: {
  readonly game: GameApi;
  readonly next: ClubMatch | undefined;
  readonly started: boolean;
  readonly table: ReturnType<typeof seasonTable>;
  readonly byId: ReadonlyMap<ClubId, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  const division = managedDivision(game.season);
  if (next === undefined) {
    return (
      <section className="event" aria-label={t('central.next')}>
        <span className="event__line">{t('central.noMatches')}</span>
      </section>
    );
  }
  const competition =
    next.kind === 'league' || next.kind === 'playoff'
      ? dataName('division', division.id, division.name)
      : next.short.length > 0
        ? next.short
        : next.title;
  // Места в таблице — только когда она есть: до первого тура все нули.
  const place = (id: ClubId) => {
    const position = started && table.some((row) => row.clubId === id) ? tablePosition(table, id) : undefined;
    return position === undefined ? undefined : t('shell.ordinal', { value: position });
  };
  return (
    <section className="event" aria-label={t('central.next')} data-testid="next-event">
      <span className="event__line">
        <span className="event__chip" aria-hidden="true">
          {initials(competition)}
        </span>
        <span>
          <b>{next.title}</b>
          {' · '}
          {t('central.when', { weekday: weekdayShort(weekday(next.date)).toLowerCase(), date: dayMonth(next.date) })}
        </span>
      </span>
      <span className="event__clubs">
        <span className="event__crests">
          {[next.homeId, next.awayId].map((id) => {
            const one = byId.get(id);
            return one === undefined ? null : <Crest key={id} club={one} size={44} />;
          })}
        </span>
        <span className="event__names">
          {[next.homeId, next.awayId].map((id) => (
            <span key={id} data-own={id === game.clubId}>
              {byId.get(id)?.name ?? id}
              {place(id) !== undefined && <span className="event__place">{place(id)}</span>}
            </span>
          ))}
        </span>
      </span>
    </section>
  );
}

/** Карточка последнего матча: счёт с эмблемами, голы по минутам, игрок матча. */
function LastMatchCard({
  game,
  match,
  byId,
}: {
  readonly game: GameApi;
  readonly match: ClubMatch;
  readonly byId: ReadonlyMap<ClubId, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  const names = playerNameMap(game.season.world.clubs);
  const goals = (match.events ?? []).filter((event) => event.kind === 'goal');
  const best = match.ratings?.find((one) => one.playerId === match.playerOfMatch);
  const side = (id: ClubId) => {
    const one = byId.get(id);
    return (
      <span className="lastm__side">
        {one !== undefined && <Crest club={one} size={48} />}
        <span>{one === undefined ? id : (one.name.split(' ')[0] ?? one.name)}</span>
      </span>
    );
  };
  return (
    <section className="panel ccard ccard--static" aria-label={t('hub.last')}>
      <span className="ccard__head">
        <h2 className="ccard__title">{t('hub.last')}</h2>
        <span className="mut">{dayMonth(match.date)}</span>
      </span>
      <button
        type="button"
        className="lastm"
        aria-label={t('nav.screen.postmatch')}
        onClick={() => game.openScreen('postmatch')}
      >
        {side(match.homeId)}
        <span className="lastm__score">{score(match.result)}</span>
        {side(match.awayId)}
      </button>
      <span className="ccard__body">
        {goals.slice(0, 5).map((goal, index) => (
          <span key={index} className="lastm__goal">
            <span>{t('central.goal', { club: byId.get(goal.clubId)?.name ?? '', player: names.get(goal.playerId) ?? '' })}</span>
            <span className="mut">{t('central.minute', { minute: goal.minute })}</span>
          </span>
        ))}
      </span>
      {match.playerOfMatch !== undefined && (
        <span className="lastm__best">
          <span className="lastm__initials" aria-hidden="true">
            {initials(names.get(match.playerOfMatch) ?? '')}
          </span>
          <span className="cline__main">
            <span className="cline__sub">{t('hub.playerOfMatch')}</span>
            <span>{shortName(names.get(match.playerOfMatch) ?? '')}</span>
          </span>
          {best !== undefined && (
            <b className="lastm__rating" style={{ background: matchRatingColor(best.rating) }}>
              {ratingText(best.rating)}
            </b>
          )}
        </span>
      )}
    </section>
  );
}

/** Задачи дня: письма, ждущие ответа, травмы и дисквалификации, истекающие контракты. */
function buildTasks(game: GameApi, t: ReturnType<typeof useI18n>['t']): readonly Task[] {
  const { season, clubId } = game;
  const europe = euroNames(game.dataset);
  const club = season.world.clubs.find((one) => one.id === clubId);
  const squad: readonly Player[] = club?.squad ?? [];
  const letters = season.mail.letters;
  const waiting: Letter[] = letters.filter((letter) => isAwaitingReply(letter));
  const unread = letters.filter((letter) => !letter.read && !isAwaitingReply(letter)).length;
  const inbox = () => game.openScreen('inbox');
  return [
    ...[...waiting].reverse().map(
      (letter): Task => ({
        id: letter.id,
        icon: letter.offerId === undefined ? 'mail' : 'offer',
        text: letterText(letter, season, europe).subject,
        tone: 'warn',
        run: inbox,
      }),
    ),
    ...squad
      .filter((player) => player.injuryDaysLeft > 0)
      .map(
        (player): Task => ({
          id: `injury-${player.id}`,
          icon: 'injury',
          text: t('central.task.injury', { player: shortName(player.name), count: player.injuryDaysLeft }),
          tone: 'loss',
          run: () => game.openPlayer(player.id),
        }),
      ),
    ...squad
      .filter((player) => player.suspendedMatches > 0)
      .map(
        (player): Task => ({
          id: `ban-${player.id}`,
          icon: 'ban',
          text: t('central.task.ban', { player: shortName(player.name), count: player.suspendedMatches }),
          tone: 'loss',
          run: () => game.openPlayer(player.id),
        }),
      ),
    ...expiringPlayers(season).map(
      (player): Task => ({
        id: `contract-${player.id}`,
        icon: 'contract',
        text: t('central.task.contract', { player: shortName(player.name) }),
        run: () => game.openContract(player.id, 'renew'),
      }),
    ),
    ...(unread > 0
      ? [{ id: 'unread', icon: 'mail' as const, text: t('central.task.unread', { count: unread }), run: inbox }]
      : []),
  ];
}
