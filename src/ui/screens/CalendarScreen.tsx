/**
 * Календарь: сетка месяца с матчами всех турниров клуба, тренировками,
 * трансферными окнами и дедлайнами. Под сеткой — все матчи выбранного тура
 * своего дивизиона.
 */
import { useEffect, useState } from 'react';
import type { Fixture } from '@core/index';
import {
  calendarDate,
  dayOf,
  daysInMonth,
  daysLeftInWindow,
  divisionFixtures,
  fixturesOfRound,
  managedDivision,
  seasonEndDay,
  seasonRoundCount,
  seasonStartDay,
  weekday,
  windowAt,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, DataTable } from '../components/index.tsx';
import { Pill, ScreenHeader as FcHeader } from '../components/Shell.tsx';
import { padAction } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import { dayMonth, monthTitle, outcomeLabel, outcomeFor, fullScore, score, weekdayShort } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import type { ClubLike } from '../components/Crest.tsx';
import { ClubName, Crest } from '../components/Crest.tsx';
import type { ClubMatch } from '../competitions.ts';
import { clubMatches } from '../competitions.ts';
import { euroNames } from '../europe.ts';
import { dataName, t } from '../i18n/index.ts';

interface Month {
  readonly year: number;
  readonly month: number;
}

const monthOf = (day: number): Month => {
  const { year, month } = calendarDate(day);
  return { year, month };
};

const monthIndex = ({ year, month }: Month): number => year * 12 + month - 1;

const fromIndex = (index: number): Month => ({
  year: Math.floor(index / 12),
  month: (index % 12) + 1,
});

/** Дни месяца по неделям; пустые клетки до первого и после последнего числа — null. */
function weeksOf({ year, month }: Month): (number | null)[][] {
  const first = dayOf({ year, month, day: 1 });
  const length = daysInMonth(year, month);
  const cells: (number | null)[] = [
    ...Array.from({ length: weekday(first) }, () => null),
    ...Array.from({ length }, (_, index) => first + index),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

export function CalendarScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const today = season.date;
  const rounds = seasonRoundCount(season);
  const currentRound = Math.min(season.nextRound, rounds);
  const division = managedDivision(season);
  const league = divisionFixtures(season.fixtures, division);
  const roundDay = (round: number): number => fixturesOfRound(league, round)[0]?.date ?? today;

  const first = monthIndex(monthOf(seasonStartDay(season.seasonNo)));
  const last = monthIndex(monthOf(seasonEndDay(season.seasonNo)));
  const [shown, setShown] = useState(() => monthIndex(monthOf(today)));
  const [round, setRound] = useState(currentRound);

  // Время идёт из хаба: календарь следует за текущим днём и туром.
  useEffect(() => {
    setShown(monthIndex(monthOf(today)));
  }, [today]);
  useEffect(() => {
    setRound(currentRound);
  }, [currentRound]);

  const names = new Map(season.world.clubs.map((club) => [club.id, club]));
  const own = new Map(clubMatches(season, clubId, euroNames(game.dataset)).map((match) => [match.date, match]));
  const month = fromIndex(Math.min(Math.max(shown, first), last));
  const inSeason = (day: number) =>
    day >= seasonStartDay(season.seasonNo) && day <= seasonEndDay(season.seasonNo);

  const columns: readonly Column<Fixture>[] = [
    { key: 'home', title: t('table.col.home'), text: true, render: (item) => <ClubName club={names.get(item.homeId)} /> },
    { key: 'score', title: t('table.col.score'), render: (item) => score(item.result) },
    { key: 'away', title: t('table.col.away'), text: true, render: (item) => <ClubName club={names.get(item.awayId)} /> },
    {
      key: 'own',
      title: t('table.col.own'),
      render: (item) => {
        if (item.homeId !== clubId && item.awayId !== clubId) {
          return '';
        }
        const outcome = outcomeFor(item, clubId);
        return (
          <Badge tone={outcome === 'none' ? 'neutral' : outcome}>{outcomeLabel(outcome)}</Badge>
        );
      },
    },
  ];

  function dayCell(day: number): React.JSX.Element {
    const match = own.get(day);
    // Тур своего дивизиона выбирает список матчей под сеткой; кубки и плей-офф — нет.
    const leagueMatch = match?.kind === 'league' ? match : undefined;
    const window = windowAt(day);
    const deadline = window !== 'closed' && daysLeftInWindow(day) === 1;
    const training = match === undefined && inSeason(day) && weekday(day) !== 6;
    const state = day < today ? 'past' : day === today ? 'today' : 'future';
    const label = [
      dayMonth(day),
      day === today ? t('calendar.today') : '',
      leagueMatch !== undefined ? t('calendar.dayRound', { round: leagueMatch.round }) : '',
      match !== undefined && leagueMatch === undefined ? t('calendar.dayMatch', { title: match.title }) : '',
      training ? t('calendar.training') : '',
      window !== 'closed' ? t('calendar.windowOpen') : '',
      deadline ? t('calendar.deadlineFull') : '',
    ]
      .filter((part) => part !== '')
      .join(', ');
    const body = (
      <>
        <span className="calendar__number">{calendarDate(day).day}</span>
        {leagueMatch !== undefined && <MatchMark fixture={leagueMatch} clubId={clubId} names={names} />}
        {match !== undefined && leagueMatch === undefined && (
          <span className="calendar__cup">
            {match.short} · {names.get(match.homeId === clubId ? match.awayId : match.homeId)?.shortName ?? ''}
            {match.result !== undefined && ` ${score(match.result)}`}
          </span>
        )}
        {training && <span className="calendar__training" aria-hidden="true" />}
        {deadline && <span className="calendar__deadline">{t('calendar.deadline')}</span>}
      </>
    );
    return (
      <td
        key={day}
        className="calendar__day"
        data-state={state}
        data-window={window !== 'closed'}
        data-match={match !== undefined}
        data-selected={leagueMatch !== undefined && leagueMatch.round === round}
      >
        {leagueMatch !== undefined ? (
          <button
            type="button"
            className="calendar__cell"
            aria-label={label}
            aria-pressed={leagueMatch.round === round}
            onClick={() => setRound(leagueMatch.round)}
          >
            {body}
          </button>
        ) : (
          <div className="calendar__cell" aria-label={label}>
            {body}
          </div>
        )}
      </td>
    );
  }

  const toMonth = (step: number) => setShown(Math.min(Math.max(monthIndex(month) + step, first), last));
  const selectedDay = roundDay(round);
  const selected = own.get(selectedDay);
  const selectedRival =
    selected === undefined ? undefined : names.get(selected.homeId === clubId ? selected.awayId : selected.homeId);
  const window = windowAt(today);

  useScreenActions([
    padAction('L1', 'calendar:back', t('calendar.back'), () => toMonth(-1), monthIndex(month) > first, false),
    padAction('R1', 'calendar:forward', t('calendar.forward'), () => toMonth(1), monthIndex(month) < last, false),
    {
      ...padAction('L1R1', 'calendar:months', t('calendar.months'), () => undefined),
      keys: 'Q E',
    },
  ]);

  return (
    <div className="office">
      <FcHeader
        screen="calendar"
        onSection={() => game.openScreen('office')}
        right={
          <span className="mut">
            {t('calendar.note', { month: monthTitle(month.year, month.month), date: dayMonth(today) })}
          </span>
        }
      />
      <div className="pills">
        <Pill pad="L1" alt onClick={() => toMonth(-1)} disabled={monthIndex(month) <= first}>
          {t('calendar.back')}
        </Pill>
        <Pill alt onClick={() => setShown(monthIndex(monthOf(today)))}>
          {t('calendar.todayButton')}
        </Pill>
        <Pill pad="R1" alt onClick={() => toMonth(1)} disabled={monthIndex(month) >= last}>
          {t('calendar.forward')}
        </Pill>
      </div>
      <div className="cal">
        <aside className="panel cal__side" aria-label={t('calendar.selected')}>
          <span className="mut">{t('calendar.selectedRound', { round })}</span>
          <span className="hx cal__date">
            {weekdayShort(weekday(selectedDay))}, {dayMonth(selectedDay)}
          </span>
          {selected !== undefined && selectedRival !== undefined ? (
            <span className="cal__match">
              <span className="mut">{selected.title}</span>
              <span className="cal__teams">
                <Crest club={names.get(selected.homeId) ?? selectedRival} size={44} />
                <b className="hx">{selected.result === undefined ? t('calendar.vs') : fullScore(selected)}</b>
                <Crest club={names.get(selected.awayId) ?? selectedRival} size={44} />
              </span>
              <span>
                {names.get(selected.homeId)?.shortName} — {names.get(selected.awayId)?.shortName}
              </span>
            </span>
          ) : (
            <span className="mut">{t('calendar.quiet')}</span>
          )}
          <span className="cal__window">
            <span className="office__icon" aria-hidden="true">
              ⇄
            </span>
            <span className="office__stateText">
              <b>{window === 'closed' ? t('calendar.windowClosed') : t('calendar.windowOpenTitle')}</b>
              {window !== 'closed' && (
                <span className="mut">{t('calendar.windowLeft', { count: daysLeftInWindow(today) })}</span>
              )}
            </span>
          </span>
        </aside>
        <div className="cal__main">
      <div className="calendar">
        <table className="calendar__grid">
          <caption className="sr-only">{monthTitle(month.year, month.month)}</caption>
          <thead>
            <tr>
              {[0, 1, 2, 3, 4, 5, 6].map(weekdayShort).map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, index) => (
              <tr key={index}>
                {week.map((day, cell) =>
                  day === null ? <td key={`empty-${cell}`} className="calendar__day" /> : dayCell(day),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="calendar__legend" aria-label={t('calendar.legend')}>
          <li>
            <span className="calendar__swatch calendar__swatch--match" /> {t('calendar.legend.match')}
          </li>
          <li>
            <span className="calendar__training" /> {t('calendar.legend.training')}
          </li>
          <li>
            <span className="calendar__swatch calendar__swatch--window" /> {t('calendar.legend.window')}
          </li>
          <li>
            <span className="calendar__deadline">{t('calendar.deadline')}</span> {t('calendar.legend.deadline')}
          </li>
        </ul>
      </div>
        </div>
      </div>
      <h2 className="section__title">
        {t('calendar.round', {
          division: dataName('division', division.id, division.name),
          round,
          rounds,
          date: dayMonth(roundDay(round)),
        })}
      </h2>
      <DataTable
        caption={t('calendar.roundMatches', { round })}
        columns={columns}
        items={fixturesOfRound(league, round)}
        rowKey={(item) => item.id}
        highlight={(item) => item.homeId === clubId || item.awayId === clubId}
      />
    </div>
  );
}

function MatchMark({
  fixture,
  clubId,
  names,
}: {
  readonly fixture: ClubMatch;
  readonly clubId: string;
  readonly names: ReadonlyMap<string, ClubLike>;
}): React.JSX.Element {
  const home = fixture.homeId === clubId;
  const rival = names.get(home ? fixture.awayId : fixture.homeId);
  const opponent = rival?.shortName ?? '';
  const outcome = outcomeFor(fixture, clubId);
  return (
    <span className="calendar__match">
      <span className="calendar__opponent">
        {rival !== undefined && <Crest club={rival} size={14} />}
        {opponent}
        <span className="calendar__venue"> {home ? t('calendar.home') : t('calendar.away')}</span>
      </span>
      {fixture.result !== undefined && (
        <Badge tone={outcome === 'none' ? 'neutral' : outcome}>{score(fixture.result)}</Badge>
      )}
    </span>
  );
}
