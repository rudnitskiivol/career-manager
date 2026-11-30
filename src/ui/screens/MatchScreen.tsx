/** Матч: лента событий сыгранного матча клуба с переходом по сыгранным турам. */
import { useEffect, useState } from 'react';
import type { MatchEvent, MatchEventKind, PlayerRating } from '@core/index';
import { fixturesOfClub } from '@core/index';
import type { BadgeTone, Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Stat, Tile } from '../components/index.tsx';
import {
  matchEventLabel,
  outcomeLabel,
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
import { t } from '../i18n/index.ts';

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
        <ScreenHeader title={t('match.title')} note={t('match.notPlayed')} />
        <p className="empty">{t('match.playFirst')}</p>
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
    { key: 'minute', title: t('match.col.minute'), render: (event) => t('match.minute', { minute: event.minute }) },
    {
      key: 'kind',
      title: t('match.col.event'),
      render: (event) => <Badge tone={EVENT_TONE[event.kind]}>{matchEventLabel(event.kind)}</Badge>,
    },
    { key: 'score', title: t('table.col.score'), render: (event) => `${event.homeGoals}:${event.awayGoals}` },
    {
      key: 'club',
      title: t('table.col.club'),
      text: true,
      render: (event) => names.get(event.clubId) ?? event.clubId,
    },
    {
      key: 'player',
      title: t('table.col.player'),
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
      title: t('match.col.second'),
      text: true,
      render: (event) => {
        if (event.kind === 'injury') {
          return event.daysOut === undefined ? '' : t('match.daysOut', { days: event.daysOut });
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
      title: t('table.col.player'),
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
      title: t('table.col.position'),
      text: true,
      render: (one) => positionLabel(positions.get(one.playerId) ?? ''),
    },
    { key: 'minutes', title: t('match.col.minute'), render: (one) => one.minutes },
    { key: 'goals', title: t('match.col.goals'), render: (one) => one.goals },
    { key: 'assists', title: t('match.col.assists'), render: (one) => one.assists },
    {
      key: 'rating',
      title: t('match.col.rating'),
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
        title={t('match.title')}
        note={t('match.note', {
          round: fixture.round,
          home: names.get(fixture.homeId) ?? '',
          away: names.get(fixture.awayId) ?? '',
        })}
        actions={
          <>
            <Button onClick={() => setIndex((value) => value - 1)} disabled={index <= 0}>
              {t('match.prev')}
            </Button>
            <Button
              onClick={() => setIndex((value) => value + 1)}
              disabled={index >= played.length - 1}
            >
              {t('match.next')}
            </Button>
          </>
        }
      />

      <div className="grid">
        <Tile title={t('match.summary')}>
          <div className="match-teams">
            <ClubName club={season.world.clubs.find((club) => club.id === fixture.homeId)} size={36} />
            <span className="match-teams__score">{score(fixture.result)}</span>
            <ClubName club={season.world.clubs.find((club) => club.id === fixture.awayId)} size={36} />
          </div>
          <Stat
            label={t('match.outcome')}
            value={
              <Badge tone={outcome === 'none' ? 'neutral' : outcome}>
                {outcomeLabel(outcome)}
              </Badge>
            }
          />
          <Stat label={t('match.goals')} value={goals.length} />
          <Stat label={t('match.subs')} value={substitutions.length} />
          <Stat label={t('match.cards')} value={cards.length} />
          <Stat label={t('match.injuries')} value={injuries.length} />
        </Tile>
        {fixture.playerOfMatch !== undefined && (
          <Tile title={t('match.playerOfMatch')}>
            <Stat
              big
              label={names.get(best?.clubId ?? '') ?? ''}
              value={players.get(fixture.playerOfMatch) ?? fixture.playerOfMatch}
            />
            {best !== undefined && (
              <>
                <Stat
                  label={t('match.col.rating')}
                  value={<Badge tone={ratingTone(best.rating)}>{ratingText(best.rating)}</Badge>}
                />
                <Stat
                  label={t('match.goalsAssists')}
                  value={t('match.goalsAssistsValue', { goals: best.goals, assists: best.assists })}
                />
              </>
            )}
          </Tile>
        )}
      </div>

      {ratings.length > 0 && (
        <div className="grid grid--wide">
          {[fixture.homeId, fixture.awayId].map((side) => (
            <section key={side} className="section" aria-label={t('match.ratings', { club: names.get(side) ?? side })}>
              <h2 className="section__title">
                <ClubName club={season.world.clubs.find((club) => club.id === side)} size={28} />
              </h2>
              <DataTable
                caption={t('match.ratingsCaption', { club: names.get(side) ?? side })}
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
        caption={t('match.feed', { round: fixture.round })}
        columns={columns}
        items={events}
        rowKey={(event) => `${event.minute}-${event.kind}-${event.playerId}`}
        highlight={(event) => event.clubId === clubId}
        emptyNote={t('match.noEvents')}
      />
    </>
  );
}
