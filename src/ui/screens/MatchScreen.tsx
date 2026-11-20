/** Матч: лента событий сыгранного матча клуба с переходом по сыгранным турам. */
import { useEffect, useState } from 'react';
import type { MatchEvent, MatchEventKind, PlayerRating } from '@core/index';
import { fixturesOfClub } from '@core/index';
import type { BadgeTone, Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Stat, Tile } from '../components/index.tsx';
import {
  matchEventLabel,
  OUTCOME_LABELS,
  outcomeFor,
  playerNameMap,
  playerNumberMap,
  positionLabel,
  ratingText,
  ratingTone,
  score,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ShirtNumber } from '../components/Identity.tsx';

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

  const names = new Map(season.world.clubs.map((club) => [club.id, club.name]));
  const players = playerNameMap(season.world.clubs);
  const numbers = playerNumberMap(season.world.clubs);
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
      render: (event) => (
        <>
          <ShirtNumber number={numbers.get(event.playerId)} />
          {players.get(event.playerId) ?? event.playerId}
        </>
      ),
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

  const positions = new Map(
    season.world.clubs.flatMap((club) => club.squad.map((player) => [player.id, player.position] as const)),
  );
  const nationalities = new Map(
    season.world.clubs.flatMap((club) => club.squad.map((player) => [player.id, player.nationality] as const)),
  );
  const ratings = fixture.ratings ?? [];
  const best = ratings.find((one) => one.playerId === fixture.playerOfMatch);
  const ratingColumns: readonly Column<PlayerRating>[] = [
    {
      key: 'player',
      title: 'Игрок',
      text: true,
      render: (one) => (
        <>
          <PlayerLink
            name={players.get(one.playerId) ?? one.playerId}
            nationality={nationalities.get(one.playerId)}
            onOpen={() => game.openPlayer(one.playerId)}
          />
          {one.playerId === fixture.playerOfMatch && <> ★</>}
        </>
      ),
    },
    {
      key: 'position',
      title: 'Поз.',
      text: true,
      render: (one) => positionLabel(positions.get(one.playerId) ?? ''),
    },
    { key: 'minutes', title: 'Мин.', render: (one) => one.minutes },
    { key: 'goals', title: 'Г', render: (one) => one.goals },
    { key: 'assists', title: 'П', render: (one) => one.assists },
    {
      key: 'rating',
      title: 'Оценка',
      render: (one) => <Badge tone={ratingTone(one.rating)}>{ratingText(one.rating)}</Badge>,
    },
  ];
  const sideRatings = (side: string) =>
    ratings
      .filter((one) => one.clubId === side)
      .sort((a, b) => b.rating - a.rating || b.minutes - a.minutes);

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
          <div className="match-teams">
            <ClubName club={season.world.clubs.find((club) => club.id === fixture.homeId)} size={36} />
            <span className="match-teams__score">{score(fixture.result)}</span>
            <ClubName club={season.world.clubs.find((club) => club.id === fixture.awayId)} size={36} />
          </div>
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
        {fixture.playerOfMatch !== undefined && (
          <Tile title="Игрок матча">
            <Stat
              big
              label={names.get(best?.clubId ?? '') ?? ''}
              value={players.get(fixture.playerOfMatch) ?? fixture.playerOfMatch}
            />
            {best !== undefined && (
              <>
                <Stat
                  label="Оценка"
                  value={<Badge tone={ratingTone(best.rating)}>{ratingText(best.rating)}</Badge>}
                />
                <Stat label="Голы · передачи" value={`${best.goals} · ${best.assists}`} />
              </>
            )}
          </Tile>
        )}
      </div>

      {ratings.length > 0 && (
        <div className="grid grid--wide">
          {[fixture.homeId, fixture.awayId].map((side) => (
            <section key={side} className="section" aria-label={`Оценки: ${names.get(side) ?? side}`}>
              <h2 className="section__title">
                <ClubName club={season.world.clubs.find((club) => club.id === side)} size={28} />
              </h2>
              <DataTable
                caption={`Оценки игроков ${names.get(side) ?? side}`}
                columns={ratingColumns}
                items={sideRatings(side)}
                rowKey={(one) => one.playerId}
                highlight={(one) => one.playerId === fixture.playerOfMatch}
              />
            </section>
          ))}
        </div>
      )}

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
