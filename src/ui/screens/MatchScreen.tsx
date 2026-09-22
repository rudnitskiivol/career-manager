/** Матч: лента событий сыгранного матча клуба с переходом по сыгранным турам. */
import { useEffect, useState } from 'react';
import type { MatchEvent, MatchEventKind } from '@core/index';
import { fixturesOfClub } from '@core/index';
import type { BadgeTone, Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Stat, Tile } from '../components/index.tsx';
import { matchEventLabel, OUTCOME_LABELS, outcomeFor, playerNameMap, score } from '../format.ts';
import type { GameApi } from '../state/game.ts';

const EVENT_TONE: Record<MatchEventKind, BadgeTone> = {
  goal: 'win',
  substitution: 'neutral',
  'yellow-card': 'draw',
  'red-card': 'loss',
  injury: 'loss',
};

export function MatchScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const played = fixturesOfClub(season, clubId).filter((item) => item.result !== undefined);
  const [index, setIndex] = useState(played.length - 1);

  // Новый сыгранный тур или смена клуба переводят экран на последний матч.
  useEffect(() => {
    setIndex(played.length - 1);
  }, [played.length, clubId]);

  const names = new Map(season.league.clubs.map((club) => [club.id, club.name]));
  const players = playerNameMap(season.league.clubs);
  const fixture = played[Math.min(index, played.length - 1)];

  if (fixture === undefined) {
    return (
      <>
        <ScreenHeader title="Матч" note="Клуб ещё не играл в этом сезоне" />
        <p className="empty">Сыграйте тур, чтобы увидеть ленту матча</p>
      </>
    );
  }

  const outcome = outcomeFor(fixture, clubId);
  const events = fixture.events ?? [];

  const goals = events.filter((event) => event.kind === 'goal');
  const substitutions = events.filter((event) => event.kind === 'substitution');
  const cards = events.filter((event) => event.kind === 'yellow-card' || event.kind === 'red-card');
  const injuries = events.filter((event) => event.kind === 'injury');

  const columns: readonly Column<MatchEvent>[] = [
    { key: 'minute', title: 'Мин.', render: (event) => `${event.minute}'` },
    {
      key: 'kind',
      title: 'Событие',
      render: (event) => <Badge tone={EVENT_TONE[event.kind]}>{matchEventLabel(event.kind)}</Badge>,
    },
    { key: 'score', title: 'Счёт', render: (event) => `${event.homeGoals}:${event.awayGoals}` },
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (event) => names.get(event.clubId) ?? event.clubId,
    },
    {
      key: 'player',
      title: 'Игрок',
      text: true,
      render: (event) => players.get(event.playerId) ?? event.playerId,
    },
    {
      key: 'second',
      title: 'Передача / вышел вместо / срок',
      text: true,
      render: (event) => {
        if (event.kind === 'injury') {
          return event.daysOut === undefined ? '' : `${event.daysOut} дн.`;
        }
        const other = event.kind === 'goal' ? event.assistId : event.replacedId;
        return other === undefined ? '' : (players.get(other) ?? other);
      },
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Матч"
        note={`Тур ${fixture.round} · ${names.get(fixture.homeId) ?? ''} — ${names.get(fixture.awayId) ?? ''}`}
        actions={
          <>
            <Button onClick={() => setIndex((value) => value - 1)} disabled={index <= 0}>
              Предыдущий
            </Button>
            <Button
              onClick={() => setIndex((value) => value + 1)}
              disabled={index >= played.length - 1}
            >
              Следующий
            </Button>
          </>
        }
      />

      <div className="grid">
        <Tile title="Итог">
          <Stat big label="Счёт" value={score(fixture.result)} />
          <Stat
            label="Исход"
            value={
              <Badge tone={outcome === 'none' ? 'neutral' : outcome}>
                {OUTCOME_LABELS[outcome]}
              </Badge>
            }
          />
          <Stat label="Голов в матче" value={goals.length} />
          <Stat label="Замен" value={substitutions.length} />
          <Stat label="Карточек" value={cards.length} />
          <Stat label="Травм" value={injuries.length} />
        </Tile>
      </div>

      <DataTable
        caption={`Лента матча тура ${fixture.round}`}
        columns={columns}
        items={events}
        rowKey={(event) => `${event.minute}-${event.kind}-${event.playerId}`}
        highlight={(event) => event.clubId === clubId}
        emptyNote="Матч прошёл без событий"
      />
    </>
  );
}
