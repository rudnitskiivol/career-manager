/**
 * Раздел «Офис»: задачи совета, таблица, календарь, финансы, турниры, моя
 * карьера и итоги сезона — каждая карточка с живым содержимым.
 */
import type { Club } from '@core/index';
import {
  calendarDate,
  clubCup,
  cupRounds,
  cupStanding,
  dayOf,
  daysInMonth,
  financeSummary,
  goalsProgress,
  isSeasonFinished,
  managedDivision,
  seasonRoundCount,
  seasonTable,
  tablePosition,
  weekday,
} from '@core/index';
import type { CarouselCard } from '../components/Carousel.tsx';
import { Carousel } from '../components/Carousel.tsx';
import { Crest } from '../components/Crest.tsx';
import { clubMatches } from '../competitions.ts';
import { clubEuroCup, euroNames } from '../europe.ts';
import { cupRoundLabel, dayMonth, money, monthTitle, objectiveText, trustText, weekdayShort } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { dataName, i18n, useI18n } from '../i18n/index.ts';
import { capitalize } from '../i18n/translator.ts';
import { Donut } from '../components/Donut.tsx';

/** Строки таблицы вокруг своего клуба: шесть, как в карточке FC. */
export function tableWindow<T extends { readonly clubId: string }>(rows: readonly T[], clubId: string, size = 6): T[] {
  const index = rows.findIndex((row) => row.clubId === clubId);
  const start = Math.max(0, Math.min(index - Math.floor(size / 2), rows.length - size));
  return rows.slice(start, start + size);
}

export function OfficeSection({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t, ordinal } = useI18n();
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const byId = new Map(clubs.map((club) => [club.id, club]));
  const club = byId.get(clubId) as Club;
  const division = managedDivision(season);
  const table = seasonTable(season);
  const position = tablePosition(table, clubId);
  const own = table[position - 1];
  const goals = goalsProgress(season);
  const summary = financeSummary(season);
  const income = summary.gate + summary.europe + summary.prize + summary.sales;
  const profit = income + summary.purchases + summary.release;
  const matches = clubMatches(season, clubId, euroNames(game.dataset));
  const next = matches.find((match) => match.result === undefined && match.date >= season.date);
  const today = calendarDate(season.date);
  const first = dayOf({ year: today.year, month: today.month, day: 1 });
  const length = daysInMonth(today.year, today.month);
  const byDay = new Map(matches.map((match) => [match.date, match]));
  const lead = weekday(first);
  const cup = clubCup(season, 'cup');
  const leagueCup = clubCup(season, 'league-cup');
  const euro = clubEuroCup(season.europe, clubId);
  const finished = isSeasonFinished(season);
  const rounds = seasonRoundCount(season);
  const played = own?.played ?? 0;
  const cupStage = (state: typeof cup) => {
    if (state === undefined) {
      return t('shell.office.cup.absent');
    }
    const standing = cupStanding(state, clubId);
    return standing.state === 'playing'
      ? cupRoundLabel(standing.round, cupRounds(state.entrants))
      : t(`shell.office.cup.${standing.state}`);
  };

  const cards: CarouselCard[] = [
    {
      id: 'objectives',
      title: t('nav.screen.objectives'),
      status: capitalize(trustText(season.career.trust), i18n().intl),
      enter: t('shell.enter', {
        screen: t('nav.screen.objectives').toLowerCase(),
      }),
      onEnter: () => game.openScreen('objectives'),
      body: (
        <>
          <span className="cbox">
            <span className="cbar__head">
              <span className="mut">{t('shell.office.place')}</span>
              <span className="mut">{objectiveText(season.career.objective.targetPlace, division)}</span>
            </span>
            <span className="cbar__head">
              <span className="hx cbig">{played === 0 ? '—' : ordinal(position)}</span>
              <span className={position <= season.career.objective.targetPlace ? 'acc' : 'warn'}>
                {played === 0
                  ? t('shell.office.notStarted')
                  : position <= season.career.objective.targetPlace
                    ? t('shell.office.onTrack')
                    : t('shell.office.behind')}
              </span>
            </span>
          </span>
          {goals.slice(0, 3).map((row, index) => (
            <span key={index} className="cline">
              <span className="dot" data-tone={row.met ? 'win' : row.failed === true ? 'loss' : 'draw'} aria-hidden="true" />
              <span className="cline__main">
                <span>{t(`shell.goal.${row.goal.kind}`)}</span>
              </span>
              <span className={row.failed === true ? 'bad' : 'mut'}>
                {t(row.met ? 'shell.office.met' : row.failed === true ? 'shell.office.failed' : 'shell.office.notMet')}
              </span>
            </span>
          ))}
        </>
      ),
    },
    {
      id: 'standings',
      title: t('nav.screen.standings'),
      status: t('shell.office.division', {
        division: dataName('division', division.id, division.name),
        place: played === 0 ? '—' : ordinal(position),
      }),
      enter: t('shell.enter', {
        screen: t('nav.screen.standings').toLowerCase(),
      }),
      onEnter: () => game.openScreen('standings'),
      body: tableWindow(table, clubId).map((row) => {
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
      }),
    },
    {
      id: 'calendar',
      title: t('nav.screen.calendar'),
      status:
        next === undefined
          ? monthTitle(today.year, today.month)
          : t('shell.office.nextMatch', {
              month: monthTitle(today.year, today.month),
              date: dayMonth(next.date),
            }),
      enter: t('shell.enter', {
        screen: t('nav.screen.calendar').toLowerCase(),
      }),
      onEnter: () => game.openScreen('calendar'),
      body: (
        <>
          <span className="mcal">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <span key={`w${day}`} className="mcal__wd">
                {weekdayShort(day)}
              </span>
            ))}
            {Array.from({ length: lead }, (_, index) => (
              <span key={`e${index}`} />
            ))}
            {Array.from({ length }, (_, index) => {
              const day = first + index;
              const match = byDay.get(day);
              return (
                <span
                  key={day}
                  className="mcal__day"
                  data-today={day === season.date}
                  data-kind={
                    match === undefined
                      ? undefined
                      : match.kind === 'euro'
                        ? 'euro'
                        : match.kind === 'league' || match.kind === 'playoff'
                          ? 'league'
                          : 'cup'
                  }
                >
                  {index + 1}
                </span>
              );
            })}
          </span>
          <span className="legend">
            <span data-kind="league">{t('shell.office.league')}</span>
            <span data-kind="cup">{t('shell.office.cup')}</span>
            <span data-kind="euro">{t('shell.office.euro')}</span>
          </span>
        </>
      ),
    },
    {
      id: 'finances',
      title: t('nav.screen.finances'),
      status: t('shell.office.profit', {
        amount: `${profit >= 0 ? '+' : '−'}${money(Math.abs(profit))}`,
      }),
      tone: profit >= 0 ? 'acc' : 'loss',
      enter: t('shell.enter', {
        screen: t('nav.screen.finances').toLowerCase(),
      }),
      onEnter: () => game.openScreen('finances'),
      body: (
        <>
          <Donut
            size={150}
            parts={[
              { value: summary.gate, color: 'var(--color-accent)' },
              { value: summary.sales, color: 'var(--color-accent-2)' },
              { value: summary.prize, color: 'var(--color-draw)' },
              { value: summary.europe, color: '#c05cc4' },
            ]}
          />
          <span className="cline">
            <span className="mut">{t('shell.office.transferBudget')}</span>
            <b>{money(club.budget.transfer)}</b>
          </span>
          <span className="cline">
            <span className="mut">{t('shell.office.payroll')}</span>
            <b>{t('finance.perWeek', { amount: money(summary.payroll) })}</b>
          </span>
        </>
      ),
    },
    {
      id: 'tournaments',
      title: t('nav.screen.tournaments'),
      status: t('shell.office.cups'),
      enter: t('shell.enter', {
        screen: t('nav.screen.tournaments').toLowerCase(),
      }),
      onEnter: () => game.openScreen('tournaments'),
      body: (
        <>
          <span className="cline">
            <span>{t('shell.office.nationalCup')}</span>
            <span className="mut">{cupStage(cup)}</span>
          </span>
          <span className="cline">
            <span>{t('shell.office.leagueCup')}</span>
            <span className="mut">{cupStage(leagueCup)}</span>
          </span>
          {euro !== undefined && (
            <span className="cline">
              <span>{euroNames(game.dataset)[euro.kind]}</span>
              <span className="mut">
                {euro.cup.winnerId === clubId ? t('shell.office.winner') : t('shell.office.inPlay')}
              </span>
            </span>
          )}
        </>
      ),
    },
    {
      id: 'career',
      title: t('nav.screen.career'),
      status: t('shell.office.seasonAt', {
        season: season.seasonNo,
        club: club.shortName,
      }),
      enter: t('shell.enter', { screen: t('nav.screen.career').toLowerCase() }),
      onEnter: () => game.openScreen('career'),
      body: (
        <>
          <span className="wdl">
            <span>
              <b>{own?.won ?? 0}</b>
              <span className="mut">{t('shell.office.won')}</span>
            </span>
            <span>
              <b>{own?.drawn ?? 0}</b>
              <span className="mut">{t('shell.office.drawn')}</span>
            </span>
            <span>
              <b>{own?.lost ?? 0}</b>
              <span className="mut">{t('shell.office.lost')}</span>
            </span>
          </span>
          <span className="cline">
            <span className="mut">{t('shell.office.trustLabel')}</span>
            <b>{season.career.trust}</b>
          </span>
          <span className="cline">
            <span className="mut">{t('shell.office.offers')}</span>
            <b>{season.career.offers.length}</b>
          </span>
        </>
      ),
    },
    {
      id: 'summary',
      title: t('nav.screen.summary'),
      status: finished ? t('shell.office.finished') : t('shell.office.round', { played, rounds }),
      tone: finished ? 'warn' : 'acc',
      enter: t('shell.enter', {
        screen: t('nav.screen.summary').toLowerCase(),
      }),
      onEnter: () => game.openScreen('summary'),
      body: <span className="cfoot">{finished ? t('shell.office.summaryReady') : t('shell.office.summaryLater')}</span>,
    },
  ];
  return <Carousel label={t('nav.section.office')} cards={cards} />;
}
