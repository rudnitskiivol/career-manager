/**
 * Итоги матча как послематчевый экран FC: счёт сверху, слева факты матча,
 * в центре оценки игроков по командам (или лента событий), справа игрок
 * матча и другие матчи тура. Листается по сыгранным матчам клуба.
 */
import { useEffect, useState } from 'react';
import type { Club, Fixture, MatchEvent, Player } from '@core/index';
import { fixturesOfClub } from '@core/index';
import { Crest } from '../components/Crest.tsx';
import { Portrait, ShirtNumber } from '../components/Identity.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { dayMonth, fullScore, matchEventLabel, playerNameMap, positionLabel, ratingText, score } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { nameParts, shortName } from '../names.ts';
import { matchRatingColor } from '../rating.ts';
import { hintOnly, padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

type Middle = 'home' | 'away' | 'feed';

/** Строка фактов: значения хозяев и гостей с полосами, лучшая сторона выделена. */
function Fact({
  label,
  home,
  away,
  lowerBetter = false,
  unit = '',
}: {
  readonly label: string;
  readonly home: number;
  readonly away: number;
  readonly lowerBetter?: boolean;
  /** Знак после числа: «%» у владения. */
  readonly unit?: string;
}): React.JSX.Element {
  const total = Math.max(home + away, 1);
  const homeBetter = lowerBetter ? home < away : home > away;
  const awayBetter = lowerBetter ? away < home : away > home;
  return (
    <div className="live__stat post__fact">
      <span className="live__statHead">
        <b data-better={homeBetter ? '' : undefined}>{`${home}${unit}`}</b>
        <span className="mut">{label}</span>
        <b data-better={awayBetter ? '' : undefined}>{`${away}${unit}`}</b>
      </span>
      <span className="live__statBar" aria-hidden="true">
        <i style={{ width: `${Math.trunc((home * 100) / total)}%` }} />
        <i style={{ width: `${Math.trunc((away * 100) / total)}%` }} />
      </span>
    </div>
  );
}

export function MatchScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const played = fixturesOfClub(season, clubId).filter((item) => item.result !== undefined);
  const [index, setIndex] = useState(played.length - 1);
  const [middle, setMiddle] = useState<Middle>('home');

  // Новый сыгранный тур или смена клуба переводят экран на последний матч.
  useEffect(() => {
    setIndex(played.length - 1);
  }, [played.length, clubId]);

  const fixture = played[Math.min(index, played.length - 1)];
  const managedSide: Middle = fixture?.awayId === clubId ? 'away' : 'home';
  useEffect(() => {
    setMiddle(managedSide);
  }, [fixture?.id, managedSide]);

  const seen = fixture?.id;
  useEffect(() => {
    if (seen !== undefined) game.seeMatches([seen]);
  }, [seen]);

  // Фокус на «Продолжить» с открытия: A геймпада и Enter сразу ведут дальше, как в FC.
  useEffect(() => {
    document.querySelector<HTMLElement>('main [data-primary]')?.focus({ preventScroll: true });
  }, []);

  const prev = () => setIndex((value) => Math.max(value - 1, 0));
  const next = () => setIndex((value) => Math.min(value + 1, played.length - 1));
  useScreenActions(
    fixture === undefined
      ? []
      : [
          // A нажимает «Продолжить»: пилюля под фокусом, как в FC после матча.
          hintOnly('A', 'post:continue', t('nav.action.continue')),
          // Пробел — как «Продолжить» в Центре: сезон проходится одной клавишей.
          { id: 'post:continue-key', title: t('nav.action.continue'), code: 'Space', enabled: true, run: () => game.openScreen('hub') },
          padAction('X', 'post:feed', t('match.feedButton'), () => setMiddle(middle === 'feed' ? managedSide : 'feed')),
          padAction('Y', 'post:table', t('nav.screen.standings'), () => game.openScreen('standings')),
        ],
  );

  if (fixture === undefined) {
    return (
      <div className="post">
        <ScreenHeader screen="postmatch" onSection={() => game.openScreen('hub')} />
        <p className="empty">{t('match.playFirst')}</p>
      </div>
    );
  }

  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const players = playerNameMap(season.world.clubs);
  const owners = new Map<string, { readonly player: Player; readonly club: Club }>();
  for (const club of season.world.clubs) {
    for (const player of club.squad) owners.set(player.id, { player, club });
  }
  const home = clubs.get(fixture.homeId);
  const away = clubs.get(fixture.awayId);
  const events = fixture.events ?? [];
  const count = (kinds: readonly MatchEvent['kind'][], side: string) =>
    events.filter((event) => kinds.includes(event.kind) && event.clubId === side).length;
  const ratings = fixture.ratings ?? [];
  const best = ratings.find((one) => one.playerId === fixture.playerOfMatch);
  const bestOwner = best === undefined ? undefined : owners.get(best.playerId);
  const sideId = middle === 'away' ? fixture.awayId : fixture.homeId;
  const sideRatings = ratings
    .filter((one) => one.clubId === sideId)
    .sort((a, b) => b.minutes - a.minutes || b.rating - a.rating);
  const subbedIn = new Map(
    events.filter((event) => event.kind === 'substitution').map((event) => [event.playerId, event.minute] as const),
  );
  const others: readonly Fixture[] = season.fixtures.filter(
    (one) =>
      one.competitionId === fixture.competitionId &&
      one.round === fixture.round &&
      one.id !== fixture.id &&
      one.result !== undefined,
  );

  return (
    <div className="post">
      <ScreenHeader
        screen="postmatch"
        onSection={() => game.openScreen('hub')}
        right={
          <span className="pills">
            <Pill pad="A" primary onClick={() => game.openScreen('hub')} testId="post-continue">
              {t('nav.action.continue')}
            </Pill>
            <Pill alt onClick={prev} disabled={index <= 0}>
              {t('match.prev')}
            </Pill>
            <Pill alt onClick={next} disabled={index >= played.length - 1}>
              {t('match.next')}
            </Pill>
          </span>
        }
      />
      <div className="post__board">
        <span className="live__team">
          {home !== undefined && <Crest club={home} size={44} />}
          <b>{home?.name}</b>
        </span>
        <span className="live__score">{fullScore(fixture)}</span>
        <span className="live__team">
          <b>{away?.name}</b>
          {away !== undefined && <Crest club={away} size={44} />}
        </span>
      </div>
      <p className="live__clock">
        {t('match.note', { round: fixture.round, home: home?.name ?? '', away: away?.name ?? '' })} ·{' '}
        {dayMonth(fixture.date)}
      </p>
      <div className="post__body">
        <section className="panel post__col" aria-label={t('match.facts')}>
          <h2 className="hub-side__title">{t('match.facts')}</h2>
          <Fact label={t('match.fact.goals')} home={fixture.result?.homeGoals ?? 0} away={fixture.result?.awayGoals ?? 0} />
          {fixture.stats !== undefined && (
            <>
              <Fact label={t('live.stat.possession')} home={fixture.stats.homePossession} away={100 - fixture.stats.homePossession} unit="%" />
              <Fact label={t('live.stat.shots')} home={fixture.stats.homeShots} away={fixture.stats.awayShots} />
              <Fact label={t('live.stat.onTarget')} home={fixture.stats.homeOnTarget} away={fixture.stats.awayOnTarget} />
            </>
          )}
          <Fact label={t('match.fact.cards')} home={count(['yellow-card', 'red-card'], fixture.homeId)} away={count(['yellow-card', 'red-card'], fixture.awayId)} lowerBetter />
          <Fact label={t('match.fact.subs')} home={count(['substitution'], fixture.homeId)} away={count(['substitution'], fixture.awayId)} />
          <Fact label={t('match.fact.injuries')} home={count(['injury'], fixture.homeId)} away={count(['injury'], fixture.awayId)} lowerBetter />
        </section>
        <section className="panel post__col post__middle">
          <div className="live__tabs" role="tablist">
            {(['home', 'away', 'feed'] as const).map((id) => (
              <button key={id} type="button" role="tab" aria-selected={middle === id} onClick={() => setMiddle(id)}>
                {id === 'feed' ? t('match.feedButton') : (id === 'home' ? home : away)?.shortName}
              </button>
            ))}
          </div>
          {middle === 'feed' ? (
            events.length === 0 ? (
              <p className="dim">{t('match.noEvents')}</p>
            ) : (
              <table className="hub-table post__feed">
                <caption className="sr-only">{t('match.feed', { round: fixture.round })}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('match.col.minute')}</th>
                    <th scope="col">{t('match.col.event')}</th>
                    <th scope="col">{t('table.col.score')}</th>
                    <th scope="col">{t('table.col.club')}</th>
                    <th scope="col">{t('table.col.player')}</th>
                    <th scope="col">{t('match.col.second')}</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event, row) => {
                    const other =
                      event.kind === 'goal' ? event.assistId : event.kind === 'substitution' ? event.replacedId : undefined;
                    return (
                      <tr key={row} className="hub-row" data-mine={event.clubId === clubId ? '' : undefined}>
                        <td className="mut">{t('match.minute', { minute: event.minute })}</td>
                        <td>
                          <span className="live__event" data-kind={event.kind}>
                            <span className="live__eventIcon" aria-hidden="true" />
                            <span>{matchEventLabel(event.kind)}</span>
                          </span>
                        </td>
                        <td>{`${event.homeGoals}:${event.awayGoals}`}</td>
                        <td>{clubs.get(event.clubId)?.shortName ?? event.clubId}</td>
                        <td>{shortName(players.get(event.playerId) ?? event.playerId)}</td>
                        <td className="mut">
                          {event.kind === 'injury'
                            ? event.daysOut === undefined
                              ? ''
                              : t('match.daysOut', { days: event.daysOut })
                            : other === undefined
                              ? ''
                              : shortName(players.get(other) ?? other)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : (
            <table className="hub-table post__ratings">
              <caption className="sr-only">
                {t('match.ratingsCaption', { club: clubs.get(sideId)?.name ?? sideId })}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t('table.col.position')}</th>
                  <th scope="col">{t('table.col.player')}</th>
                  <th scope="col">{t('match.col.marks')}</th>
                  <th scope="col">{t('match.col.rating')}</th>
                </tr>
              </thead>
              <tbody>
                {sideRatings.map((one) => {
                  const owner = owners.get(one.playerId);
                  const entered = subbedIn.get(one.playerId);
                  const marks = [
                    one.playerId === fixture.playerOfMatch ? '★' : '',
                    '⚽'.repeat(one.goals),
                    one.assists > 0 ? t('match.assistsMark', { count: one.assists }) : '',
                    entered === undefined ? '' : `⇅ ${t('match.minute', { minute: entered })}`,
                  ]
                    .filter((mark) => mark !== '')
                    .join(' ');
                  return (
                    <tr key={one.playerId} className="hub-row" data-mine={one.playerId === fixture.playerOfMatch ? '' : undefined}>
                      <td className="mut">{owner === undefined ? '' : positionLabel(owner.player.position)}</td>
                      <td>
                        <ShirtNumber number={owner?.player.number} />{' '}
                        <PlayerLink
                          name={players.get(one.playerId) ?? one.playerId}
                          short
                          onOpen={() => game.openPlayer(one.playerId)}
                        />
                      </td>
                      <td className="post__marks">{marks}</td>
                      <td>
                        <span className="post__rating" style={{ background: matchRatingColor(one.rating) }}>
                          {ratingText(one.rating)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        <aside className="post__col post__aside">
          {best !== undefined && (
            <section className="panel post__motm" aria-label={t('match.playerOfMatch')}>
              <span className="post__kicker">{t('match.playerOfMatch')}</span>
              {bestOwner !== undefined && <Portrait player={bestOwner.player} club={bestOwner.club} size={84} />}
              {(() => {
                const { first, last } = nameParts(players.get(best.playerId) ?? best.playerId);
                return (
                  <>
                    <span className="mut">{first}</span>
                    <span className="hx post__last">{last}</span>
                  </>
                );
              })()}
              <span className="post__motmStats">
                <span>
                  <b style={{ color: matchRatingColor(best.rating) }}>{ratingText(best.rating)}</b>
                  <span className="mut">{t('match.col.rating')}</span>
                </span>
                <span>
                  <b>{best.goals}</b>
                  <span className="mut">{t('match.motm.goals', { count: best.goals })}</span>
                </span>
                <span>
                  <b>{best.assists}</b>
                  <span className="mut">{t('match.motm.assists', { count: best.assists })}</span>
                </span>
              </span>
            </section>
          )}
          <section className="panel post__others" aria-label={t('match.others')}>
            <h2 className="hub-side__title">{t('match.others')}</h2>
            {others.length === 0 ? (
              <p className="dim">{t('match.noOthers')}</p>
            ) : (
              others.map((one) => (
                <span key={one.id} className="post__other">
                  <span>{clubs.get(one.homeId)?.name}</span>
                  <b>{score(one.result)}</b>
                  <span>{clubs.get(one.awayId)?.name}</span>
                </span>
              ))
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
