/**
 * Календарь: сетка месяца с матчами, тренировками, трансферными окнами
 * и дедлайнами. Под сеткой — все матчи выбранного тура.
 */
import { useEffect, useState } from 'react';
import type { Fixture } from '@core/index';
import {
  calendarDate,
  dayOf,
  daysInMonth,
  daysLeftInWindow,
  fixturesOfRound,
  seasonEndDay,
  seasonRoundCount,
  seasonStartDay,
  weekday,
  windowAt,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader } from '../components/index.tsx';
import { dayMonth, monthTitle, OUTCOME_LABELS, outcomeFor, score, WEEKDAY_SHORT } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import type { ClubLike } from '../components/Crest.tsx';
import { ClubName, Crest } from '../components/Crest.tsx';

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
  const roundDay = (round: number): number => fixturesOfRound(season.fixtures, round)[0]?.date ?? today;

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

  const names = new Map(season.league.clubs.map((club) => [club.id, club]));
  const own = new Map(
    season.fixtures
      .filter((fixture) => fixture.homeId === clubId || fixture.awayId === clubId)
      .map((fixture) => [fixture.date, fixture]),
  );
  const month = fromIndex(Math.min(Math.max(shown, first), last));
  const inSeason = (day: number) =>
    day >= seasonStartDay(season.seasonNo) && day <= seasonEndDay(season.seasonNo);

  const columns: readonly Column<Fixture>[] = [
    { key: 'home', title: 'Хозяева', text: true, render: (item) => <ClubName club={names.get(item.homeId)} /> },
    { key: 'score', title: 'Счёт', render: (item) => score(item.result) },
    { key: 'away', title: 'Гости', text: true, render: (item) => <ClubName club={names.get(item.awayId)} /> },
    {
      key: 'own',
      title: 'Ваш матч',
      render: (item) => {
        if (item.homeId !== clubId && item.awayId !== clubId) {
          return '';
        }
        const outcome = outcomeFor(item, clubId);
        return (
          <Badge tone={outcome === 'none' ? 'neutral' : outcome}>{OUTCOME_LABELS[outcome]}</Badge>
        );
      },
    },
  ];

  const cupTies = new Map(
    season.cup.ties
      .filter((tie) => tie.homeId === clubId || tie.awayId === clubId)
      .map((tie) => [tie.date, tie]),
  );

  function dayCell(day: number): React.JSX.Element {
    const match = own.get(day);
    const cupTie = cupTies.get(day);
    const window = windowAt(day);
    const deadline = window !== 'closed' && daysLeftInWindow(day) === 1;
    const training = match === undefined && cupTie === undefined && inSeason(day) && weekday(day) !== 6;
    const state = day < today ? 'past' : day === today ? 'today' : 'future';
    const label = [
      dayMonth(day),
      day === today ? 'сегодня' : '',
      match !== undefined ? `матч, тур ${match.round}` : '',
      cupTie !== undefined ? 'матч кубка' : '',
      training ? 'тренировка' : '',
      window !== 'closed' ? 'окно открыто' : '',
      deadline ? 'дедлайн окна' : '',
    ]
      .filter((part) => part !== '')
      .join(', ');
    const body = (
      <>
        <span className="calendar__number">{calendarDate(day).day}</span>
        {match !== undefined && <MatchMark fixture={match} clubId={clubId} names={names} />}
        {cupTie !== undefined && (
          <span className="calendar__cup">
            кубок · {names.get(cupTie.homeId === clubId ? cupTie.awayId : cupTie.homeId)?.shortName ?? ''}
            {cupTie.result !== undefined && ` ${score(cupTie.result)}`}
          </span>
        )}
        {training && <span className="calendar__training" aria-hidden="true" />}
        {deadline && <span className="calendar__deadline">дедлайн</span>}
      </>
    );
    return (
      <td
        key={day}
        className="calendar__day"
        data-state={state}
        data-window={window !== 'closed'}
        data-match={match !== undefined || cupTie !== undefined}
        data-selected={match !== undefined && match.round === round}
      >
        {match !== undefined ? (
          <button
            type="button"
            className="calendar__cell"
            aria-label={label}
            aria-pressed={match.round === round}
            onClick={() => setRound(match.round)}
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

  return (
    <>
      <ScreenHeader
        title="Календарь"
        note={`${monthTitle(month.year, month.month)} · сегодня ${dayMonth(today)}`}
        actions={
          <>
            <Button onClick={() => setShown(monthIndex(month) - 1)} disabled={monthIndex(month) <= first}>
              Назад
            </Button>
            <Button onClick={() => setShown(monthIndex(monthOf(today)))}>Сегодня</Button>
            <Button onClick={() => setShown(monthIndex(month) + 1)} disabled={monthIndex(month) >= last}>
              Вперёд
            </Button>
          </>
        }
      />
      <div className="calendar">
        <table className="calendar__grid">
          <caption className="sr-only">{monthTitle(month.year, month.month)}</caption>
          <thead>
            <tr>
              {WEEKDAY_SHORT.map((name) => (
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
        <ul className="calendar__legend" aria-label="Обозначения">
          <li>
            <span className="calendar__swatch calendar__swatch--match" /> ваш матч
          </li>
          <li>
            <span className="calendar__training" /> тренировка
          </li>
          <li>
            <span className="calendar__swatch calendar__swatch--window" /> трансферное окно
          </li>
          <li>
            <span className="calendar__deadline">дедлайн</span> последний день окна
          </li>
        </ul>
      </div>
      <h2 className="section__title">
        Тур {round} из {rounds} · {dayMonth(roundDay(round))}
      </h2>
      <DataTable
        caption={`Матчи тура ${round}`}
        columns={columns}
        items={fixturesOfRound(season.fixtures, round)}
        rowKey={(item) => item.id}
        highlight={(item) => item.homeId === clubId || item.awayId === clubId}
      />
    </>
  );
}

function MatchMark({
  fixture,
  clubId,
  names,
}: {
  readonly fixture: Fixture;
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
        <span className="calendar__venue">{home ? ' (д)' : ' (г)'}</span>
      </span>
      {fixture.result !== undefined && (
        <Badge tone={outcome === 'none' ? 'neutral' : outcome}>{score(fixture.result)}</Badge>
      )}
    </span>
  );
}
