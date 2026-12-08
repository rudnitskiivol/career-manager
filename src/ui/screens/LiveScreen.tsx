/**
 * Живой матч как симуляция матча в FC: табло сверху по центру, поле сверху
 * с расстановками, полоса хода матча с отметками событий, справа статистика
 * и лента. Замены и тактика — отдельная панель поверх, на паузе.
 * Часы идут таймером интерфейса, минуты считает ядро.
 */
import { useEffect, useState } from 'react';
import type { Club, LiveRound, MatchEvent, PitchSlot } from '@core/index';
import {
  FORMATION_IDS,
  isLiveFinished,
  liveBench,
  liveFixtureOf,
  liveFormationId,
  liveOpponentSlots,
  liveSlots,
  liveStats,
  liveSubsLeft,
  managedDivision,
  MINUTES_PER_MATCH,
} from '@core/index';
import { Crest } from '../components/Crest.tsx';
import { ShirtNumber } from '../components/Identity.tsx';
import { Pill, ValueRow } from '../components/Shell.tsx';
import { crestStyle } from '../crest.ts';
import { matchEventLabel, positionLabel } from '../format.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { matchShortNames, shortName } from '../names.ts';
import { slotPoints } from '../pitch.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

/** Минута матча в реальном времени при однократной скорости. */
const MINUTE_MS = 1000;
const HALFTIME = 45;
const SPEEDS: readonly number[] = [1, 2, 4];

/** Поле в координатах SVG: ворота управляемой команды слева. */
const PITCH_W = 1000;
const PITCH_H = 600;

export interface LiveScreenProps {
  readonly game: GameApi;
  readonly live: LiveRound;
}

/**
 * Точки слотов на горизонтальном поле. `slotPoints` считает вертикально
 * (свои ворота снизу); здесь своя команда атакует вправо, соперник — влево.
 */
function sidePoints(slots: readonly PitchSlot[], left: boolean): { x: number; y: number }[] {
  return slotPoints(slots.map((slot) => slot.position)).map((point) => {
    const depth = ((100 - point.y) * PITCH_W) / 200;
    return left
      ? { x: depth, y: (point.x * PITCH_H) / 100 }
      : { x: PITCH_W - depth, y: ((100 - point.x) * PITCH_H) / 100 };
  });
}

function Pitch({
  own,
  rival,
  ownClub,
  rivalClub,
}: {
  readonly own: readonly PitchSlot[];
  readonly rival: readonly PitchSlot[];
  readonly ownClub: Club | undefined;
  readonly rivalClub: Club | undefined;
}): React.JSX.Element {
  const { t } = useI18n();
  const colors = (club: Club | undefined) =>
    club === undefined ? { primary: '#8a8d91', ink: '#ffffff' } : crestStyle(club.id, club.shortName);
  const dots = (slots: readonly PitchSlot[], left: boolean, club: Club | undefined) => {
    const { primary, ink } = colors(club);
    const points = sidePoints(slots, left);
    return slots.map((slot, index) => {
      const point = points[index] ?? { x: 0, y: 0 };
      return (
        <g key={`${left ? 'o' : 'r'}-${slot.slot}`} opacity={slot.outOfPlay ? 0.3 : 1}>
          <circle cx={point.x} cy={point.y} r={20} fill={primary} stroke="#f3f6f7" strokeWidth={2} />
          <text x={point.x} y={point.y + 6} textAnchor="middle" fontSize={16} fontWeight={700} fill={ink}>
            {slot.player.number}
          </text>
        </g>
      );
    });
  };
  return (
    <section className="live__pitch" aria-label={t('live.pitch')}>
      <svg viewBox={`0 0 ${PITCH_W} ${PITCH_H}`} role="img" aria-label={t('live.pitch')}>
        <rect width={PITCH_W} height={PITCH_H} rx={10} fill="#1d5a3c" />
        {[0, 2, 4, 6, 8].map((index) => (
          <rect key={index} x={index * 100 + 100} width={100} height={PITCH_H} fill="#1f6141" />
        ))}
        <g fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={3}>
          <rect x={10} y={10} width={PITCH_W - 20} height={PITCH_H - 20} />
          <line x1={PITCH_W / 2} y1={10} x2={PITCH_W / 2} y2={PITCH_H - 10} />
          <circle cx={PITCH_W / 2} cy={PITCH_H / 2} r={70} />
          <rect x={10} y={150} width={150} height={300} />
          <rect x={PITCH_W - 160} y={150} width={150} height={300} />
          <rect x={10} y={230} width={50} height={140} />
          <rect x={PITCH_W - 60} y={230} width={50} height={140} />
        </g>
        {dots(rival, false, rivalClub)}
        {dots(own, true, ownClub)}
      </svg>
    </section>
  );
}

/** Отметки событий на полосе хода матча: свои сверху, соперника снизу. */
function Flow({
  events,
  minute,
  ownId,
  names,
}: {
  readonly events: readonly MatchEvent[];
  readonly minute: number;
  readonly ownId: string;
  readonly names: ReadonlyMap<string, string>;
}): React.JSX.Element {
  const { t } = useI18n();
  const width = 900;
  const x = (value: number) => Math.trunc((value * width) / MINUTES_PER_MATCH);
  return (
    <section className="live__flow" aria-label={t('live.flow')}>
      <svg viewBox={`0 0 ${width} 64`} preserveAspectRatio="none" aria-hidden="true">
        <rect y={28} width={width} height={8} rx={4} fill="rgba(255,255,255,0.08)" />
        <rect y={28} width={x(minute)} height={8} rx={4} fill="var(--color-accent)" />
        <line x1={x(HALFTIME)} x2={x(HALFTIME)} y1={20} y2={44} stroke="rgba(255,255,255,0.3)" strokeWidth={2} />
        {events.map((event, index) => {
          const up = event.clubId === ownId;
          const cx = Math.min(Math.max(x(event.minute), 8), width - 8);
          const cy = up ? 12 : 52;
          const fill =
            event.kind === 'goal'
              ? '#ffffff'
              : event.kind === 'yellow-card'
                ? '#e6c34a'
                : event.kind === 'red-card' || event.kind === 'injury'
                  ? '#ef6a5f'
                  : '#35d49a';
          return event.kind === 'goal' ? (
            <circle key={index} cx={cx} cy={cy} r={7} fill={fill}>
              <title>{`${t('match.minute', { minute: event.minute })} ${matchEventLabel(event.kind)} ${names.get(event.playerId) ?? ''}`}</title>
            </circle>
          ) : (
            <rect key={index} x={cx - 5} y={cy - 7} width={10} height={14} rx={2} fill={fill} />
          );
        })}
      </svg>
      <div className="live__flowScale" aria-hidden="true">
        <span>0'</span>
        <span>45'</span>
        <span>90'</span>
      </div>
    </section>
  );
}

/** Строка ленты: минута, значок события, текст. */
function FeedLine({
  event,
  names,
  clubs,
}: {
  readonly event: MatchEvent;
  readonly names: ReadonlyMap<string, string>;
  readonly clubs: ReadonlyMap<string, Club>;
}): React.JSX.Element {
  const { t } = useI18n();
  // names — уже короткие имена матча (matchShortNames).
  const player = names.get(event.playerId) ?? event.playerId;
  const club = clubs.get(event.clubId)?.shortName ?? '';
  if (event.kind === 'substitution') {
    return (
      <li className="live__event" data-kind={event.kind}>
        <span className="live__eventMin">{t('match.minute', { minute: event.minute })}</span>
        <span className="live__eventIcon" aria-hidden="true" />
        <span>
          {t('live.subText', {
            club,
            out: event.replacedId === undefined ? '' : (names.get(event.replacedId) ?? event.replacedId),
            in: player,
          })}
        </span>
      </li>
    );
  }
  const other = event.kind === 'goal' ? event.assistId : undefined;
  return (
    <li className="live__event" data-kind={event.kind}>
      <span className="live__eventMin">{t('match.minute', { minute: event.minute })}</span>
      <span className="live__eventIcon" aria-hidden="true" />
      <span>
        {t('live.eventText', {
          event: matchEventLabel(event.kind),
          player,
          club,
        })}
        {other !== undefined && ` · ${names.get(other) ?? other}`}
        {event.kind === 'goal' && ` · ${event.homeGoals}:${event.awayGoals}`}
      </span>
    </li>
  );
}

export function LiveScreen({ game, live }: LiveScreenProps): React.JSX.Element {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [tab, setTab] = useState<'stats' | 'feed'>('stats');
  const [subs, setSubs] = useState(false);
  // Перерыв объявляется один раз: после «Второго тайма» часы идут до конца.
  const [resumed, setResumed] = useState(false);

  const minute = live.match.minute;
  const finished = isLiveFinished(live);
  const halftime = minute >= HALFTIME && !resumed && !finished;

  useEffect(() => {
    if (!running || finished || halftime || subs) {
      return;
    }
    const id = setInterval(() => game.liveMinutes(), Math.trunc(MINUTE_MS / speed));
    return () => clearInterval(id);
  }, [running, finished, halftime, subs, speed, game]);

  const { season } = game;
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const home = clubs.get(live.homeId);
  const away = clubs.get(live.awayId);
  const names = matchShortNames([...(home?.squad ?? []), ...(away?.squad ?? [])]);
  const ownId = live.managedHome ? live.homeId : live.awayId;
  const own = liveSlots(live);
  const rival = liveOpponentSlots(live);
  const stats = liveStats(live);
  const events = live.match.events;
  const feed = [...events].reverse();
  const fixture = liveFixtureOf(season);
  const division = managedDivision(season);
  const subsLeft = liveSubsLeft(live);

  let clock = t('match.minute', { minute });
  if (finished) {
    clock = t('live.fullTime');
  } else if (halftime) {
    clock = t('live.halftime');
  }
  const status = t('live.note', { clock, minute, total: MINUTES_PER_MATCH, subs: subsLeft });

  const toggle = () => {
    if (halftime) {
      setResumed(true);
      setRunning(true);
      return;
    }
    setRunning((current) => !current);
  };
  const playLabel = halftime ? t('live.secondHalf') : running ? t('live.pause') : t('live.play');
  const openSubs = () => {
    setRunning(false);
    setSubs(true);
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
    ...(['yellow-card', 'red-card', 'substitution'] as const).map((kind) => {
      const h = count(kind, live.homeId);
      const a = count(kind, live.awayId);
      return [t(`live.stat.${kind}`), h, a, String(h), String(a)] as const;
    }),
  ];

  return (
    <div className="live" data-testid="live">
      <header className="live__top">
        <span className="live__info mut">
          {fixture === undefined
            ? ''
            : t('live.info', { competition: dataName('division', division.id, division.name), round: fixture.round })}
        </span>
        <h1 className="live__board">
          <span className="live__team">
            {home !== undefined && <Crest club={home} size={36} />}
            <span>{home?.shortName}</span>
          </span>
          <span className="live__score" aria-label={t('live.teams', { home: home?.name ?? '', away: away?.name ?? '' })}>
            {live.match.homeGoals} : {live.match.awayGoals}
          </span>
          <span className="live__team">
            <span>{away?.shortName}</span>
            {away !== undefined && <Crest club={away} size={36} />}
          </span>
        </h1>
        <span className="live__state">
          <b>{finished ? t('live.fullTime') : halftime ? t('live.halftime') : running ? t('live.state.running') : t('live.state.paused')}</b>
          <span className="mut">{t('live.speedValue', { value: speed })}</span>
        </span>
      </header>
      <p className="live__clock" role="status">
        {status}
      </p>
      <div className="live__body">
        <div className="live__main">
          <Pitch own={own} rival={rival} ownClub={clubs.get(ownId)} rivalClub={clubs.get(ownId === live.homeId ? live.awayId : live.homeId)} />
          <Flow events={events} minute={minute} ownId={ownId} names={names} />
        </div>
        <aside className="panel live__side" aria-label={t('live.sideTitle')}>
          <div className="live__tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'stats'} onClick={() => setTab('stats')}>
              {t('live.tab.stats')}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'feed'} onClick={() => setTab('feed')}>
              {t('live.tab.feed')}
            </button>
          </div>
          {tab === 'stats' ? (
            <>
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
              <h2 className="hub-side__title">{t('live.last')}</h2>
              <ol className="live__feed">
                {feed.slice(0, 3).map((event, index) => (
                  <FeedLine key={index} event={event} names={names} clubs={clubs} />
                ))}
              </ol>
            </>
          ) : (
            <ol className="live__feed" aria-label={t('live.feed')}>
              {feed.length === 0 ? (
                <li className="dim">{t('live.noEvents')}</li>
              ) : (
                feed.map((event, index) => <FeedLine key={index} event={event} names={names} clubs={clubs} />)
              )}
            </ol>
          )}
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
      {subs && <SubsPanel game={game} live={live} feed={feed} names={names} clubs={clubs} onClose={() => setSubs(false)} />}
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
  onClose,
}: {
  readonly game: GameApi;
  readonly live: LiveRound;
  readonly feed: readonly MatchEvent[];
  readonly names: ReadonlyMap<string, string>;
  readonly clubs: ReadonlyMap<string, Club>;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const slots = liveSlots(live);
  const bench = liveBench(live);
  const left = liveSubsLeft(live);
  const [out, setOut] = useState(slots.length - 1);
  const [inn, setInn] = useState(0);
  const leaving = slots[out];
  const coming = bench[Math.min(inn, bench.length - 1)];
  const formation = liveFormationId(live);
  const can = leaving !== undefined && coming !== undefined && left > 0 && out !== 0 && !leaving.outOfPlay;
  const substitute = () => {
    if (can) {
      game.liveSub(out, Math.min(inn, bench.length - 1));
      setInn(0);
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
              <th scope="col">{t('live.fitness')}</th>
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
                  <span className="live__fit">
                    <span className="bar" aria-hidden="true">
                      <i
                        style={{
                          width: `${slot.fitness}%`,
                          background: slot.fitness >= 75 ? undefined : slot.fitness >= 60 ? 'var(--color-draw)' : 'var(--color-loss)',
                        }}
                      />
                    </span>
                    {t('live.fitnessValue', { value: slot.fitness })}
                  </span>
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
                onClick={() => setInn(index)}
              >
                <span className="mut">{positionLabel(player.position)}</span>
                <b>{shortName(player.name)}</b>
                <b>{player.overall}</b>
              </button>
            ))
          )}
        </div>
        <span className="mut">{t('live.subsLeftValue', { count: left })}</span>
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
          {feed.slice(0, 4).map((event, index) => (
            <FeedLine key={index} event={event} names={names} clubs={clubs} />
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
