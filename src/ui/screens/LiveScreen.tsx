/**
 * Живой матч как симуляция матча в FC: табло сверху по центру, поле сверху,
 * на котором команды и мяч двигаются, полоса давления по минутам, справа лента,
 * статистика и игроки. Замены и тактика — отдельная панель поверх, на паузе.
 *
 * Минуты считает ядро. Экран заглядывает на минуту вперёд (`advanceLive` —
 * чистая функция), показывает её на поле и только потом проводит в игре: счёт,
 * лента и звук меняются ровно тогда, когда мяч долетел.
 */
import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import type { Club, LiveRound, MatchEvent } from '@core/index';
import {
  advanceLive,
  FORMATION_IDS,
  isLiveFinished,
  liveBench,
  liveFixtureOf,
  liveFormationId,
  livePressure,
  liveRatings,
  liveShots,
  liveSlots,
  liveStats,
  liveSubsLeft,
  managedDivision,
  MAX_PRESSURE,
  MINUTES_PER_MATCH,
} from '@core/index';
import { Crest } from '../components/Crest.tsx';
import { ShirtNumber } from '../components/Identity.tsx';
import { LivePitch } from '../components/LivePitch.tsx';
import { Pill, ValueRow } from '../components/Shell.tsx';
import { crestStyle, matchKits } from '../crest.ts';
import { positionLabel, ratingText } from '../format.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import type { FeedItem } from '../liveFeed.ts';
import { feedMinute, liveFeed } from '../liveFeed.ts';
import type { Scene } from '../livePitch.ts';
import { sceneOf, sideSlots } from '../livePitch.ts';
import { matchShortNames, shortName } from '../names.ts';
import { matchRatingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

const HALFTIME = 45;
const SPEEDS: readonly number[] = [1, 2, 4];
const TABS = ['feed', 'stats', 'players'] as const;
type Tab = (typeof TABS)[number];

export interface LiveScreenProps {
  readonly game: GameApi;
  readonly live: LiveRound;
}

/** Давление по минутам: хозяева выше линии, гости ниже; голы — цветом акцента. */
function Pressure({
  live,
  names,
  clubs,
}: {
  readonly live: LiveRound;
  readonly names: ReadonlyMap<string, string>;
  readonly clubs: ReadonlyMap<string, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  const half = 44;
  const goals = live.match.events.filter((event) => event.kind === 'goal');
  return (
    <section className="live__flow" aria-label={t('live.flow')}>
      <svg viewBox={`0 0 ${MINUTES_PER_MATCH * 10} ${half * 2 + 2}`} preserveAspectRatio="none" aria-hidden="true">
        <rect y={half} width={MINUTES_PER_MATCH * 10} height={1.5} className="live__flowAxis" />
        <rect x={HALFTIME * 10 - 0.5} width={1.5} height={half * 2 + 2} className="live__flowAxis" />
        {livePressure(live).map((value, index) => {
          const height = Math.max((Math.abs(value) * (half - 4)) / MAX_PRESSURE, 1.5);
          return (
            <rect
              key={index}
              x={index * 10 + 1}
              y={value > 0 ? half - height : half + 2}
              width={8}
              height={height}
              className="live__flowBar"
              data-side={value > 0 ? 'home' : 'away'}
            />
          );
        })}
        {goals.map((event, index) => (
          <rect
            key={`goal-${index}`}
            x={(event.minute - 1) * 10}
            y={event.clubId === live.homeId ? 0 : half + 2}
            width={10}
            height={half}
            className="live__flowGoal"
          >
            <title>{`${t('match.minute', { minute: event.minute })} ${names.get(event.playerId) ?? ''}`}</title>
          </rect>
        ))}
      </svg>
      <div className="live__flowScale">
        <span aria-hidden="true">0'</span>
        <span>
          {t('live.flowNote', {
            home: clubs.get(live.homeId)?.shortName ?? '',
            away: clubs.get(live.awayId)?.shortName ?? '',
          })}
        </span>
        <span aria-hidden="true">90'</span>
      </div>
    </section>
  );
}

/** Строка ленты: минута, значок события, текст, клуб. */
function FeedLine({
  item,
  homeId,
  names,
  clubs,
}: {
  readonly item: FeedItem;
  readonly homeId: string;
  readonly names: ReadonlyMap<string, string>;
  readonly clubs: ReadonlyMap<string, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  // names — уже короткие имена матча (matchShortNames).
  const name = (id: string | undefined) => (id === undefined ? '' : (names.get(id) ?? id));
  const kind = item.type === 'event' ? item.event.kind : item.outcome;
  const clubId = item.type === 'event' ? item.event.clubId : item.clubId;
  const text = (): string => {
    if (item.type === 'shot') {
      return t(`live.shot.${item.outcome}`, { player: name(item.playerId) });
    }
    const { event } = item;
    const player = name(event.playerId);
    switch (event.kind) {
      case 'goal': {
        const score = `${event.homeGoals}:${event.awayGoals}`;
        return event.assistId === undefined
          ? t('live.feed.goal', { player, score })
          : t('live.feed.goalAssist', { player, assist: name(event.assistId), score });
      }
      case 'substitution':
        return t('live.feed.substitution', { in: player, out: name(event.replacedId) });
      default:
        return t(`live.feed.${event.kind}`, { player });
    }
  };
  return (
    <li className="live__event" data-kind={kind} data-side={clubId === homeId ? 'home' : 'away'}>
      <span className="live__eventMin">{t('match.minute', { minute: feedMinute(item) })}</span>
      <span className="live__eventIcon" aria-hidden="true" />
      <span>
        {text()} <span className="live__eventClub">{clubs.get(clubId)?.shortName}</span>
      </span>
    </li>
  );
}

/** Оценка за матч плашкой, как в итогах. */
function LiveRating({ value }: { readonly value: number | undefined }): React.JSX.Element | null {
  return value === undefined ? null : (
    <span className="post__rating" style={{ background: matchRatingColor(value) }}>
      {ratingText(value)}
    </span>
  );
}

function Fitness({ value }: { readonly value: number }): React.JSX.Element {
  const { t } = useI18n();
  return (
    <span className="live__fit">
      <span className="bar" aria-hidden="true">
        <i
          style={{
            width: `${value}%`,
            background: value >= 75 ? undefined : value >= 60 ? 'var(--color-draw)' : 'var(--color-loss)',
          }}
        />
      </span>
      {t('live.fitnessValue', { value })}
    </span>
  );
}

export function LiveScreen({ game, live }: LiveScreenProps): React.JSX.Element {
  const { t } = useI18n();
  // «Играть матч» уже нажато на предматче: свисток сразу, а загруженный посреди игры матч ждёт на паузе.
  const [running, setRunning] = useState(live.match.minute === 0);
  const [speed, setSpeed] = useState(1);
  const [tab, setTab] = useState<Tab>('feed');
  const [subs, setSubs] = useState(false);
  // Перерыв объявляется один раз: после «Второго тайма» часы идут до конца.
  const [resumed, setResumed] = useState(false);
  // Минута, после удара которой держится пауза; сцена нужна и тогда, когда минута уже проведена.
  const [held, setHeld] = useState<Scene | undefined>(undefined);
  /** Минута, показ которой начат: на паузе часы не отскакивают назад. */
  const [shown, setShown] = useState(0);

  const minute = live.match.minute;
  const finished = isLiveFinished(live);
  const halftime = minute >= HALFTIME && !resumed && !finished;

  // Следующая минута считается от нынешнего состояния: замена на паузе её пересчитает.
  const ahead = useMemo(() => sceneOf(live, advanceLive(live)), [live]);
  const holding = held !== undefined && held.minute === minute;
  const scene = holding ? held : ahead;
  const phase = holding ? 'hold' : 'build';
  const playing = running && !subs && (holding || (!finished && !halftime));

  const phaseEnd = () => {
    if (holding) {
      setHeld(undefined);
      return;
    }
    setHeld(ahead.hold > 0 ? ahead : undefined);
    game.liveMinutes();
  };

  const { season } = game;
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const homeClub = clubs.get(live.homeId);
  const awayClub = clubs.get(live.awayId);
  const names = matchShortNames([...(homeClub?.squad ?? []), ...(awayClub?.squad ?? [])]);
  const kits =
    homeClub === undefined || awayClub === undefined
      ? { home: '#f4f4f4', away: '#8a8d91' }
      : matchKits(crestStyle(homeClub.id, homeClub.shortName), crestStyle(awayClub.id, awayClub.shortName));
  const stats = liveStats(live);
  const events = live.match.events;
  const feed = liveFeed(events, liveShots(live)).reverse();
  const ratings = liveRatings(live);
  const fixture = liveFixtureOf(season);
  const division = managedDivision(season);
  const subsLeft = liveSubsLeft(live);

  if (playing && !holding && shown !== minute + 1) {
    setShown(minute + 1);
  }
  let clock = t('match.minute', { minute: !holding && shown === minute + 1 ? shown : minute });
  if (finished) {
    clock = t('live.fullTime');
  } else if (halftime && !holding) {
    clock = t('live.halftime');
  }

  const toggle = () => {
    if (halftime && !holding) {
      setResumed(true);
      setRunning(true);
      return;
    }
    setRunning((current) => !current);
  };
  const playLabel = halftime && !holding ? t('live.secondHalf') : running ? t('live.pause') : t('live.play');
  // Ход держит сама открытая панель, а «Продолжить матч» его и продолжает.
  const openSubs = () => setSubs(true);
  const closeSubs = () => {
    setSubs(false);
    setRunning(true);
  };

  useScreenActions(
    subs
      ? []
      : [
          padAction('MENU', 'live:play', playLabel, toggle, !finished),
          padAction('X', 'live:subs', t('live.subsTitle'), openSubs, !finished),
          finished
            ? padAction('Y', 'live:close', t('live.close'), game.liveApply)
            : padAction('Y', 'live:end', t('live.toEnd'), game.liveToEnd),
        ],
  );

  const count = (kind: MatchEvent['kind'], clubId: string) =>
    events.filter((event) => event.kind === kind && event.clubId === clubId).length;
  const rows: readonly (readonly [string, number, number, string, string])[] = [
    [t('live.stat.possession'), stats.homePossession, 100 - stats.homePossession, `${stats.homePossession}%`, `${100 - stats.homePossession}%`],
    [t('live.stat.shots'), stats.homeShots, stats.awayShots, String(stats.homeShots), String(stats.awayShots)],
    [t('live.stat.onTarget'), stats.homeOnTarget, stats.awayOnTarget, String(stats.homeOnTarget), String(stats.awayOnTarget)],
    ...(['yellow-card', 'red-card', 'substitution'] as const).map((kind) => {
      const h = count(kind, live.homeId);
      const a = count(kind, live.awayId);
      return [t(`live.stat.${kind}`), h, a, String(h), String(a)] as const;
    }),
  ];

  return (
    <div className="live" data-testid="live" style={{ '--kit-home': kits.home, '--kit-away': kits.away } as CSSProperties}>
      <header className="live__top">
        <span className="live__info mut">
          {fixture === undefined
            ? ''
            : t('live.info', { competition: dataName('division', division.id, division.name), round: fixture.round })}
        </span>
        <h1 className="live__board">
          <span className="live__team" data-own={live.managedHome ? '' : undefined}>
            {homeClub !== undefined && <Crest club={homeClub} size={36} />}
            <span>{homeClub?.shortName}</span>
          </span>
          <span className="live__score" aria-label={t('live.teams', { home: homeClub?.name ?? '', away: awayClub?.name ?? '' })}>
            {live.match.homeGoals} : {live.match.awayGoals}
          </span>
          <span className="live__team" data-own={live.managedHome ? undefined : ''}>
            <span>{awayClub?.shortName}</span>
            {awayClub !== undefined && <Crest club={awayClub} size={36} />}
          </span>
        </h1>
        <span className="live__state">
          <b>{finished ? t('live.fullTime') : halftime && !holding ? t('live.halftime') : running ? t('live.state.running') : t('live.state.paused')}</b>
          <span className="mut">{t('live.speedValue', { value: speed })}</span>
        </span>
      </header>
      <p className="live__clock" role="status">
        <b className="live__time" data-testid="live-clock">
          {clock}
        </b>
        <span>{t('live.subsLeft', { subs: subsLeft })}</span>
      </p>
      <div className="live__body">
        <div className="live__main">
          <LivePitch
            home={sideSlots(live, true)}
            away={sideSlots(live, false)}
            kits={kits}
            scene={scene}
            phase={phase}
            sceneKey={`${scene.minute}:${live.moves.length}`}
            running={playing}
            speed={speed}
            onPhaseEnd={phaseEnd}
          >
            {holding && scene.shot !== undefined && (
              <p className="live__caption" data-goal={scene.shot.outcome === 'goal' ? '' : undefined} aria-hidden="true">
                {t(`live.shot.${scene.shot.outcome}`, { player: names.get(scene.shot.playerId) ?? '' })}
              </p>
            )}
          </LivePitch>
          <Pressure live={live} names={names} clubs={clubs} />
        </div>
        <aside className="panel live__side" aria-label={t('live.sideTitle')}>
          <div className="live__tabs" role="tablist">
            {TABS.map((id) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                {t(`live.tab.${id}`)}
              </button>
            ))}
          </div>
          <div className="live__pane">
            {tab === 'feed' && (
              <ol className="live__feed" aria-label={t('live.feed')}>
                {feed.length === 0 ? (
                  <li className="dim">{t('live.noEvents')}</li>
                ) : (
                  feed.map((item, index) => (
                    <FeedLine key={feed.length - index} item={item} homeId={live.homeId} names={names} clubs={clubs} />
                  ))
                )}
              </ol>
            )}
            {tab === 'stats' && (
              <div className="live__stats">
                {rows.map(([label, h, a, hText, aText]) => {
                  const total = Math.max(h + a, 1);
                  return (
                    <div key={label} className="live__stat">
                      <span className="live__statHead">
                        <b data-better={h > a ? '' : undefined}>{hText}</b>
                        <span className="mut">{label}</span>
                        <b data-better={a > h ? '' : undefined}>{aText}</b>
                      </span>
                      <span className="live__statBar" aria-hidden="true">
                        <i style={{ width: `${Math.trunc((h * 100) / total)}%` }} />
                        <i style={{ width: `${Math.trunc((a * 100) / total)}%` }} />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {tab === 'players' && (
              <table className="live__players">
                <caption className="sr-only">{t('live.players')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('table.col.position')}</th>
                    <th scope="col">{t('table.col.player')}</th>
                    <th scope="col">{t('live.fitness')}</th>
                    <th scope="col">{t('live.rating')}</th>
                  </tr>
                </thead>
                <tbody>
                  {liveSlots(live).map((slot) => (
                    <tr key={slot.slot} data-out={slot.outOfPlay ? '' : undefined}>
                      <td className="mut">{positionLabel(slot.position)}</td>
                      <td>{names.get(slot.player.id)}</td>
                      <td>
                        <Fitness value={slot.fitness} />
                      </td>
                      <td>
                        <LiveRating value={ratings.get(slot.player.id)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </aside>
      </div>
      <div className="pills live__bar">
        <Pill pad="MENU" primary={!finished} onClick={toggle} disabled={finished}>
          {playLabel}
        </Pill>
        <Pill alt onClick={() => game.liveMinutes()} disabled={finished || halftime}>
          {t('live.minuteButton')}
        </Pill>
        <Pill alt onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)}>
          {t('live.speedButton', { value: speed })}
        </Pill>
        <Pill pad="X" alt onClick={openSubs} disabled={finished}>
          {t('live.subsTitle')}
        </Pill>
        <Pill {...(finished ? {} : { pad: 'Y' as const })} alt onClick={game.liveToEnd} disabled={finished}>
          {t('live.toEnd')}
        </Pill>
        <Pill {...(finished ? { pad: 'Y' as const } : {})} primary={finished} onClick={game.liveApply} disabled={!finished}>
          {t('live.close')}
        </Pill>
      </div>
      {subs && (
        <SubsPanel game={game} live={live} feed={feed} names={names} clubs={clubs} ratings={ratings} onClose={closeSubs} />
      )}
    </div>
  );
}

/** Замены и тактика на паузе, как Team Management из паузы FC. */
function SubsPanel({
  game,
  live,
  feed,
  names,
  clubs,
  ratings,
  onClose,
}: {
  readonly game: GameApi;
  readonly live: LiveRound;
  readonly feed: readonly FeedItem[];
  readonly names: ReadonlyMap<string, string>;
  readonly clubs: ReadonlyMap<string, Club>;
  readonly ratings: ReadonlyMap<string, number>;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const slots = liveSlots(live);
  const bench = liveBench(live);
  const left = liveSubsLeft(live);
  const [out, setOut] = useState(slots.length - 1);
  const leaving = slots[out];
  // Пока запасной не выбран — игрок той же позиции, иначе первый полевой: не вратарь вместо нападающего.
  const [picked, setPicked] = useState<number | undefined>(undefined);
  const twin = bench.findIndex((player) => player.position === leaving?.position);
  const field = bench.findIndex((player) => player.position !== 'GK');
  const inn = Math.min(picked ?? (twin >= 0 ? twin : Math.max(field, 0)), Math.max(bench.length - 1, 0));
  const coming = bench[inn];
  const formation = liveFormationId(live);
  const can = leaving !== undefined && coming !== undefined && left > 0 && out !== 0 && !leaving.outOfPlay;
  const substitute = () => {
    if (can) {
      game.liveSub(out, inn);
      setPicked(undefined);
    }
  };
  const shape = (step: number) => {
    const index = FORMATION_IDS.indexOf(formation);
    const next = FORMATION_IDS[(index + step + FORMATION_IDS.length) % FORMATION_IDS.length];
    if (next !== undefined) {
      game.liveShape(next);
    }
  };

  useScreenActions(
    [
      padAction('Y', 'subs:do', t('live.subDo'), substitute, can),
      padAction('B', 'subs:close', t('live.resume'), onClose),
      padAction('MENU', 'subs:resume', t('live.resume'), onClose, true, false),
    ],
    true,
  );

  return (
    <div className="live__subs" role="dialog" aria-modal="true" aria-label={t('live.subsTitle')}>
      <section className="panel live__subsCol">
        <h2 className="hub-side__title">{t('live.onPitchTitle')}</h2>
        <table className="hub-table">
          <caption className="sr-only">{t('live.onPitch')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('live.slot')}</th>
              <th scope="col">{t('table.col.player')}</th>
              <th scope="col">{t('table.col.ovr')}</th>
              <th scope="col">{t('live.fitness')}</th>
              <th scope="col">{t('live.rating')}</th>
              <th scope="col">{t('table.col.status')}</th>
            </tr>
          </thead>
          <tbody>
            {slots.map((slot) => (
              <tr
                key={slot.slot}
                className={slot.slot === out ? 'hub-row is-sel' : 'hub-row'}
                aria-selected={slot.slot === out}
                onClick={() => setOut(slot.slot)}
              >
                <td className="mut">{positionLabel(slot.position)}</td>
                <td>
                  <ShirtNumber number={slot.player.number} /> {shortName(slot.player.name)}
                </td>
                <td>
                  <b>{slot.player.overall}</b>
                </td>
                <td>
                  <Fitness value={slot.fitness} />
                </td>
                <td>
                  <LiveRating value={ratings.get(slot.player.id)} />
                </td>
                <td>
                  {slot.outOfPlay ? (
                    <span className="chip" data-tone="loss">
                      {t('live.outOfPlay')}
                    </span>
                  ) : slot.yellows > 0 ? (
                    <span className="chip" data-tone="warn">
                      {t('live.yellow')}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel live__subsCol" aria-label={t('live.benchTitle')}>
        <h2 className="hub-side__title">{t('live.benchTitle')}</h2>
        <div className="live__bench">
          {bench.length === 0 ? (
            <p className="dim">{t('live.benchEmpty')}</p>
          ) : (
            bench.map((player, index) => (
              <button
                key={player.id}
                type="button"
                className="live__benchRow"
                aria-pressed={index === inn}
                onClick={() => setPicked(index)}
              >
                <span className="mut">{positionLabel(player.position)}</span>
                <b>{shortName(player.name)}</b>
                <b>{player.overall}</b>
              </button>
            ))
          )}
        </div>
        <span className="mut">{t('live.subsLeftValue', { count: left })}</span>
        <p className="live__subsNote">{t('live.subsNote')}</p>
        <div className="pills">
          <Pill pad="Y" primary onClick={substitute} disabled={!can}>
            {leaving !== undefined && coming !== undefined
              ? t('live.subPair', { out: shortName(leaving.player.name), in: shortName(coming.name) })
              : t('live.subDo')}
          </Pill>
        </div>
      </section>
      <aside className="panel live__subsCol">
        <h2 className="hub-side__title">{t('live.formation')}</h2>
        <ValueRow label={t('live.formation')} value={formation} onPrev={() => shape(-1)} onNext={() => shape(1)} />
        <h2 className="hub-side__title">{t('live.feed')}</h2>
        <ol className="live__feed">
          {feed.slice(0, 4).map((item, index) => (
            <FeedLine key={feed.length - index} item={item} homeId={live.homeId} names={names} clubs={clubs} />
          ))}
        </ol>
        <div className="pills">
          <Pill pad="B" alt onClick={onClose}>
            {t('live.resume')}
          </Pill>
        </div>
      </aside>
    </div>
  );
}
