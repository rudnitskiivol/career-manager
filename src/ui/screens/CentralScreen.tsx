/**
 * Центр: афиша следующего матча во всю ширину (отсчёт дней, обе эмблемы с
 * местом и формой, «Продолжить» и меню симуляции), под ней сразу три панели —
 * задачи, последний матч, таблица. Вторичные действия симуляции (до события,
 * новый сезон) — в меню рядом с «Продолжить».
 */
import type { Club, ClubId, Letter, Player } from '@core/index';
import {
  atSeasonEnd,
  daysLeftInWindow,
  divisionFixtures,
  expiringPlayers,
  isAwaitingReply,
  isMatchDay,
  isSeasonFinished,
  losingStreak,
  managedDivision,
  matchAhead,
  ownRoundsDone,
  pledgesAtRisk,
  pledgeStatuses,
  returnedPlayers,
  seasonRoundCount,
  seasonTable,
  tablePosition,
  weekday,
} from '@core/index';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import type { ClubMatch } from '../competitions.ts';
import { clubMatches } from '../competitions.ts';
import { Crest } from '../components/Crest.tsx';
import { Pill } from '../components/Shell.tsx';
import { crestStyle } from '../crest.ts';
import { euroNames } from '../europe.ts';
import type { StopDetails } from '../format.ts';
import {
  dayMonth,
  fullDate,
  objectiveText,
  outcomeFor,
  outcomeLabel,
  penaltiesText,
  playerNameMap,
  ratingText,
  score,
  stopText,
  weekdayShort,
} from '../format.ts';
import { letterText } from '../mail.ts';
import { shortName } from '../names.ts';
import { matchRatingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { tableWindow } from './OfficeSection.tsx';

/** Цвет полосы задачи: срочное письмо, выбывший игрок, контракт, просто почта. */
type TaskTone = 'warn' | 'loss' | 'acc' | 'info';

interface Task {
  readonly id: string;
  readonly text: string;
  readonly tone: TaskTone;
  /** Срок справа: «сегодня» или дата ответа на письмо. */
  readonly meta?: string | undefined;
  readonly urgent?: boolean;
  readonly run: () => void;
}

const FORM_LENGTH = 5;
const TABLE_ROWS = 7;
/** Сколько матчей прыжка «До события» помещается в панель; старые уходят. */
const JUMP_ROWS = 6;

type Table = ReturnType<typeof seasonTable>;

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
  // Прыжок «До события» сыграл несколько матчей подряд: показываем все, а не только последний.
  const jumped =
    game.jumpFrom === undefined
      ? []
      : matches.filter((match) => match.result !== undefined && match.date >= (game.jumpFrom as number));
  // Счёт прыжка и последнего матча уже на экране: письма о них не копятся непрочитанными.
  const shown = game.busy === undefined ? [...jumped, ...(last === undefined ? [] : [last])].map((match) => match.id).join() : '';
  useEffect(() => {
    if (shown !== '') game.seeMatches(shown.split(','));
  }, [shown]);
  const idle = !season.career.employed;
  const locked = idle || game.busy !== undefined;
  const matchDay = isMatchDay(season);
  const finished = isSeasonFinished(season);
  const seasonOver = atSeasonEnd(season);
  const [menu, setMenu] = useState(false);

  // Новый сезон — через разбор сезона с вердиктом совета.
  const review = () => game.openScreen('review');
  // Главная кнопка дня: в день тура — к матчу, после сезона — новый сезон.
  const primary =
    finished && seasonOver
      ? { id: 'season:new', title: t('nav.action.newSeason'), run: review }
      : matchDay
        ? { id: 'season:prematch', title: t('central.toMatch'), run: () => game.openScreen('prematch') }
        : { id: 'season:continue', title: t('nav.action.continue'), run: game.continueDay };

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
    padAction('Y', 'central:table', t('central.fullTable'), () => game.openScreen('standings')),
  ]);

  const tasks = buildTasks(game, t);
  // Строка сезона: дата, дивизион и тур; по ней же тесты видят, что время идёт.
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
  const namesOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const player = byId.get(clubId)?.squad.find((one) => one.id === id);
      return player === undefined ? [] : [shortName(player.name)];
    });
  const details: StopDetails =
    game.stop === 'pledge'
      ? { players: namesOf(pledgesAtRisk(season)) }
      : game.stop === 'returned'
        ? { players: namesOf(returnedPlayers(season)) }
        : { match: matchAhead(season), losses: losingStreak(season) };
  // Остановка «письмо ждёт ответа» устаревает, как только на письмо ответили,
  // «сгорит обещание» и «вернулся» — как только игрок поставлен в основу.
  const showStop =
    game.stop !== undefined &&
    !idle &&
    (game.stop !== 'mail' || season.mail.letters.some((letter) => isAwaitingReply(letter))) &&
    ((game.stop !== 'pledge' && game.stop !== 'returned') || (details.players ?? []).length > 0) &&
    (game.stop !== 'big-match' || details.match !== undefined);

  // Форма — последние матчи дивизиона, новые справа.
  const played = divisionFixtures(season.fixtures, division)
    .filter((fixture) => fixture.result !== undefined)
    .sort((a, b) => b.date - a.date);
  const formOf = (id: ClubId) =>
    played
      .filter((fixture) => fixture.homeId === id || fixture.awayId === id)
      .slice(0, FORM_LENGTH)
      .reverse()
      .map((fixture) => outcomeFor(fixture, id));
  const colour = (id: ClubId | undefined) => {
    const club = id === undefined ? undefined : byId.get(id);
    return club === undefined ? 'transparent' : crestStyle(club.id, club.shortName).primary;
  };
  const bannerStyle = { '--home': colour(next?.homeId), '--away': colour(next?.awayId) } as CSSProperties;

  return (
    <div className="cen">
      <section className="panel cen__banner" aria-label={t('central.next')} style={bannerStyle}>
        <div className="cen__when">
          <span className="lbl">{t('central.next')}</span>
          {/* Кубковый или еврокубковый матч называется сам: строка сезона говорит о туре лиги. */}
          {next !== undefined && next.kind !== 'league' && next.kind !== 'playoff' && (
            <b className="cen__cup" data-testid="next-title">
              {next.title}
            </b>
          )}
          <span className="cen__season" data-testid="season-note">
            {seasonNote}
          </span>
          {/* Матчей больше нет — отсчёта нет: внизу колонки остаётся только подпись. */}
          {daysTo !== undefined && (
            <span className="cen__count">
              {daysTo === 0 ? (
                <b className="cen__today">{t('central.today')}</b>
              ) : (
                <>
                  <b>{daysTo}</b>
                  <span>{t('central.daysUnit', { count: daysTo })}</span>
                </>
              )}
            </span>
          )}
          <span className={daysTo === undefined ? 'mut cen__date cen__date--end' : 'mut cen__date'}>
            {next === undefined
              ? finished
                ? t('central.seasonOver')
                : t('central.noMatches')
              : t('central.matchWhen', {
                  date: t('central.when', { weekday: weekdayShort(weekday(next.date)), date: dayMonth(next.date) }),
                  venue: next.homeId === clubId ? t('central.home') : t('central.away'),
                })}
          </span>
        </div>
        <NextEvent game={game} next={next} started={started} table={table} byId={byId} formOf={formOf} />
        <div className="cen__actions">
          <Pill pad="X" primary onClick={primary.run} disabled={locked} testId="advance">
            {primary.title}
          </Pill>
          <span className="cen__menu">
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
          {showStop && (
            <span className="cen__stop" role="status" data-testid="stop-note">
              {stopText(game.stop, details)}
              {/* Письмо в тот же день не должно прятать дедлайн: завтра покупать будет поздно. */}
              {game.stop !== 'deadline' && daysLeftInWindow(season.date) === 1 && ` · ${t('format.stop.deadline')}`}
            </span>
          )}
        </div>
      </section>

      <div className="cen__panels">
        <section className="panel cen__panel cen__tasks" aria-label={t('central.tasks')}>
          <div className="cen__head">
            <h2 className="cen__title">{t('central.tasks')}</h2>
            {tasks.length > 0 && <span className="cen__badge">{tasks.length}</span>}
          </div>
          {tasks.length === 0 ? (
            <p className="mut cen__empty">{t('central.noTasks')}</p>
          ) : (
            <ul className="cen__list" aria-label={t('central.tasks')}>
              {tasks.slice(0, 5).map((task) => (
                <li key={task.id}>
                  <button type="button" className="ctask" data-tone={task.tone} onClick={task.run}>
                    <span className="ctask__bar" aria-hidden="true" />
                    <span className="ctask__text">{task.text}</span>
                    {task.meta !== undefined && (
                      <span className="ctask__meta" data-urgent={task.urgent === true}>
                        {task.meta}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {tasks.length > 5 && (
            <p className="dim cen__more">{t('central.taskCount', { count: tasks.length })}</p>
          )}
        </section>

        {jumped.length > 1 ? (
          <JumpPanel game={game} matches={jumped} byId={byId} />
        ) : last === undefined ? (
          <SeasonPanel game={game} next={next} />
        ) : (
          <LastMatchPanel game={game} match={last} byId={byId} />
        )}

        <TablePanel game={game} table={table} started={started} byId={byId} colour={colour} />
      </div>
    </div>
  );
}

/** Две эмблемы со своим местом, очками и формой; между ними «VS». */
function NextEvent({
  game,
  next,
  started,
  table,
  byId,
  formOf,
}: {
  readonly game: GameApi;
  readonly next: ClubMatch | undefined;
  readonly started: boolean;
  readonly table: Table;
  readonly byId: ReadonlyMap<ClubId, Club>;
  readonly formOf: (id: ClubId) => ReturnType<typeof outcomeFor>[];
}): React.JSX.Element {
  const { t, ordinal } = useI18n();
  const division = managedDivision(game.season);
  if (next === undefined) {
    return <div className="cen__vs cen__vs--empty mut">{t('central.noMatches')}</div>;
  }
  const competition =
    next.kind === 'league' || next.kind === 'playoff'
      ? dataName('division', division.id, division.name)
      : next.short.length > 0
        ? next.short
        : next.title;
  const side = (id: ClubId) => {
    const club = byId.get(id);
    // Место и очки — только когда таблица есть: до первого тура все нули.
    const row = started ? table.find((one) => one.clubId === id) : undefined;
    const form = formOf(id);
    return (
      <span className="cen__club" data-own={id === game.clubId}>
        {club !== undefined && <Crest club={club} size={72} />}
        <b className="cen__name">{club?.name ?? id}</b>
        {row !== undefined && (
          <span className="mut cen__place">
            {t('central.placePoints', {
              place: ordinal(tablePosition(table, id)),
              points: t('central.points', { count: row.points }),
            })}
          </span>
        )}
        {form.length > 0 && (
          <span className="std__form" aria-label={t('central.form', { form: form.map(outcomeLabel).join(', ') })}>
            {form.map((outcome, index) => (
              <i key={index} data-outcome={outcome}>
                {outcomeLabel(outcome)}
              </i>
            ))}
          </span>
        )}
      </span>
    );
  };
  return (
    <div className="cen__vs" data-testid="next-event">
      <span className="cen__comp">{next.kind === 'league' || next.kind === 'playoff' ? next.title : competition}</span>
      {side(next.homeId)}
      <span className="cen__vsmark" aria-hidden="true">
        {t('central.vs')}
      </span>
      {side(next.awayId)}
    </div>
  );
}

/** Последний матч: счёт с эмблемами, голы по минутам, игрок матча с оценкой. */
function LastMatchPanel({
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
  const side = (id: ClubId, end: boolean) => {
    const club = byId.get(id);
    return (
      <span className="cen__lside" data-end={end}>
        {club !== undefined && <Crest club={club} size={26} />}
        <b>{club?.shortName ?? id}</b>
      </span>
    );
  };
  return (
    <section className="panel cen__panel" aria-label={t('hub.last')}>
      <div className="cen__head">
        <h2 className="cen__title">{t('hub.last')}</h2>
        <span className="dim cen__aside">{dayMonth(match.date)}</span>
      </div>
      <button
        type="button"
        className="cen__score"
        aria-label={t('nav.screen.postmatch')}
        onClick={() => game.openScreen('postmatch')}
      >
        {side(match.homeId, false)}
        <span className="cen__result">{score(match.result)}</span>
        {side(match.awayId, true)}
      </button>
      {match.penalties !== undefined && <span className="mut cen__pens">{penaltiesText(match).trim()}</span>}
      <span className="cen__goals">
        {goals.slice(0, 4).map((goal, index) => (
          <span key={index} className="cen__goal">
            <span>{names.get(goal.playerId) ?? byId.get(goal.clubId)?.name ?? ''}</span>
            <span className="dim">{t('central.minute', { minute: goal.minute })}</span>
          </span>
        ))}
      </span>
      {match.playerOfMatch !== undefined && (
        <span className="cen__best">
          <span className="cen__bestText">
            <span className="lbl">{t('hub.playerOfMatch')}</span>
            <b>{shortName(names.get(match.playerOfMatch) ?? '')}</b>
          </span>
          {best !== undefined && (
            <b className="cen__rating" style={{ color: matchRatingColor(best.rating) }}>
              {ratingText(best.rating)}
            </b>
          )}
        </span>
      )}
    </section>
  );
}

/** После «До события» — сыгранное за прыжок: исход, соперник, турнир, счёт. */
function JumpPanel({
  game,
  matches,
  byId,
}: {
  readonly game: GameApi;
  readonly matches: readonly ClubMatch[];
  readonly byId: ReadonlyMap<ClubId, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  // Предложения, на которых прыжок не встал и чей срок вышел; живые ждут в «Задачах».
  const lapsed = game.season.mail.letters.filter(
    (letter) =>
      letter.kind === 'offer-received' && letter.resolution === 'expired' && letter.day >= (game.jumpFrom ?? letter.day),
  ).length;
  const earlier = Math.max(matches.length - JUMP_ROWS, 0);
  return (
    <section className="panel cen__panel" aria-label={t('central.jump')} data-testid="jump-summary">
      <div className="cen__head">
        <h2 className="cen__title">{t('central.jump')}</h2>
        <span className="dim cen__aside">{t('central.jumpCount', { count: matches.length })}</span>
      </div>
      <ul className="cen__jump">
        {matches.slice(-JUMP_ROWS).map((match) => {
          const outcome = outcomeFor(match, game.clubId);
          const home = match.homeId === game.clubId;
          const rival = home ? match.awayId : match.homeId;
          return (
            <li key={match.id} className="cen__jrow">
              <span className="std__form">
                <i data-outcome={outcome}>{outcomeLabel(outcome)}</i>
              </span>
              <span className="cen__jname">
                <b>{byId.get(rival)?.name ?? rival}</b>
                <span className="dim">
                  {match.title} · {home ? t('central.home') : t('central.away')}
                </span>
              </span>
              <b className="cen__jscore">
                {score(match.result)}
                {match.penalties !== undefined && <small className="mut">{penaltiesText(match)}</small>}
              </b>
            </li>
          );
        })}
      </ul>
      {earlier > 0 && (
        <button type="button" className="cen__lapsed" onClick={() => game.openScreen('calendar')} data-testid="jump-earlier">
          {t('central.jumpEarlier', { count: earlier })}
        </button>
      )}
      {lapsed > 0 && (
        <button type="button" className="cen__lapsed" onClick={() => game.openScreen('inbox')} data-testid="jump-lapsed">
          {t('central.jumpLapsed', { count: lapsed })}
        </button>
      )}
    </section>
  );
}

/** До первого матча вместо последнего матча — задача сезона и первый матч. */
function SeasonPanel({ game, next }: { readonly game: GameApi; readonly next: ClubMatch | undefined }): React.JSX.Element {
  const { t } = useI18n();
  const { season } = game;
  const division = managedDivision(season);
  return (
    <section className="panel cen__panel" aria-label={t('central.seasonCard')}>
      <div className="cen__head">
        <h2 className="cen__title">{t('central.seasonCard')}</h2>
        <span className="dim cen__aside">{dataName('division', division.id, division.name)}</span>
      </div>
      <span className="cen__best cen__goal--box">
        <span className="cen__bestText">
          <span className="lbl">{t('central.objective')}</span>
          <b>{objectiveText(season.career.objective.targetPlace, division)}</b>
        </span>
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
    </section>
  );
}

/** Кусок таблицы вокруг своего клуба; до первого тура очков нет — прочерк. */
function TablePanel({
  game,
  table,
  started,
  byId,
  colour,
}: {
  readonly game: GameApi;
  readonly table: Table;
  readonly started: boolean;
  readonly byId: ReadonlyMap<ClubId, Club>;
  readonly colour: (id: ClubId) => string;
}): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const own = table.find((row) => row.clubId === clubId);
  return (
    <section className="panel cen__panel" aria-label={t('nav.screen.standings')}>
      <div className="cen__head">
        <h2 className="cen__title">{t('nav.screen.standings')}</h2>
        <span className="dim cen__aside">
          {started
            ? t('central.rounds', { played: own?.played ?? 0, total: seasonRoundCount(season) })
            : t('central.notStarted')}
        </span>
      </div>
      <span className="cen__table">
        {tableWindow(table, clubId, TABLE_ROWS).map((row) => (
          <span key={row.clubId} className="cen__trow" data-own={row.clubId === clubId}>
            <span className="dim">{table.indexOf(row) + 1}</span>
            <span className="cen__tclub">
              <i style={{ background: colour(row.clubId) }} aria-hidden="true" />
              {byId.get(row.clubId)?.name ?? row.clubId}
            </span>
            <b>{started ? row.points : '—'}</b>
          </span>
        ))}
      </span>
      <button type="button" className="cen__link" onClick={() => game.openScreen('standings')}>
        <span className="sk" aria-hidden="true">
          Y
        </span>
        {t('central.fullTable')}
      </button>
    </section>
  );
}

/** Задачи дня: письма, ждущие ответа, обещания места, вернувшиеся, травмы и дисквалификации, истекающие контракты. */
function buildTasks(game: GameApi, t: ReturnType<typeof useI18n>['t']): readonly Task[] {
  const { season, clubId } = game;
  const europe = euroNames(game.dataset);
  const club = season.world.clubs.find((one) => one.id === clubId);
  const squad: readonly Player[] = club?.squad ?? [];
  const letters = season.mail.letters;
  const waiting: Letter[] = letters.filter((letter) => isAwaitingReply(letter));
  const openLetter = (letter: Letter) => {
    game.readLetter(letter.id);
    game.openScreen('inbox', letter.id);
  };
  const fresh = letters.filter((letter) => !letter.read && !isAwaitingReply(letter));
  const [onlyFresh] = fresh;
  const atRisk = new Set(pledgesAtRisk(season));
  const due = (letter: Letter) =>
    letter.dueDay === undefined
      ? undefined
      : letter.dueDay <= season.date
        ? t('central.today')
        : dayMonth(letter.dueDay);
  return [
    ...(daysLeftInWindow(season.date) === 1
      ? [
          {
            id: 'deadline',
            text: t('format.stop.deadline'),
            tone: 'warn' as const,
            meta: t('central.today'),
            urgent: true,
            run: () => game.openScreen('transferHub'),
          },
        ]
      : []),
    ...[...waiting].reverse().map(
      (letter): Task => ({
        id: letter.id,
        text: letterText(letter, season, europe).subject,
        tone: 'warn',
        meta: due(letter),
        urgent: letter.dueDay !== undefined && letter.dueDay <= season.date,
        run: () => openLetter(letter),
      }),
    ),
    ...pledgeStatuses(season).flatMap((pledge): Task[] => {
      const player = squad.find((one) => one.id === pledge.playerId);
      if (player === undefined) return [];
      return [
        {
          id: `pledge-${player.id}`,
          text: t('central.task.pledge', {
            player: shortName(player.name),
            starts: pledge.starts,
            needed: pledge.needed,
          }),
          tone: 'warn',
          meta: t('central.task.pledgeLeft', { count: pledge.roundsLeft }),
          urgent: atRisk.has(player.id),
          run: () => game.openScreen('teamManagement'),
        },
      ];
    }),
    ...returnedPlayers(season).flatMap((id): Task[] => {
      const player = squad.find((one) => one.id === id);
      return player === undefined
        ? []
        : [
            {
              id: `returned-${id}`,
              text: t('central.task.returned', { player: shortName(player.name) }),
              tone: 'acc',
              run: () => game.openScreen('teamManagement'),
            },
          ];
    }),
    ...squad
      .filter((player) => player.injuryDaysLeft > 0)
      .map(
        (player): Task => ({
          id: `injury-${player.id}`,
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
          text: t('central.task.ban', { player: shortName(player.name), count: player.suspendedMatches }),
          tone: 'loss',
          run: () => game.openPlayer(player.id),
        }),
      ),
    ...expiringPlayers(season).map(
      (player): Task => ({
        id: `contract-${player.id}`,
        text: t('central.task.contract', { player: shortName(player.name) }),
        tone: 'acc',
        run: () => game.openContract(player.id, 'renew'),
      }),
    ),
    ...(onlyFresh !== undefined
      ? [
          {
            id: 'unread',
            text: t('central.task.unread', { count: fresh.length }),
            tone: 'info' as const,
            run: () => (fresh.length === 1 ? openLetter(onlyFresh) : game.openScreen('inbox')),
          },
        ]
      : []),
  ];
}
