/**
 * Живой матч: табло, часы, лента событий по минутам, замены и перестройка по ходу.
 * Часы идут таймером интерфейса, минуты считает ядро — экран только показывает
 * состояние и вызывает его функции.
 */
import { useEffect, useState } from 'react';
import type { FormationId, LiveRound, MatchEvent, MatchEventKind, PitchSlot } from '@core/index';
import {
  FORMATION_IDS,
  isLiveFinished,
  liveBench,
  liveFormationId,
  liveSlots,
  liveSubsLeft,
  MINUTES_PER_MATCH,
} from '@core/index';
import type { BadgeTone, Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Stat, Tile } from '../components/index.tsx';
import { matchEventLabel, playerNameMap, playerNumberMap, positionLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ShirtNumber } from '../components/Identity.tsx';
import { t } from '../i18n/index.ts';

/** Минута матча в реальном времени при однократной скорости. */
const MINUTE_MS = 1000;
const HALFTIME = 45;
const SPEEDS: readonly number[] = [1, 2, 4];

const EVENT_TONE: Record<MatchEventKind, BadgeTone> = {
  goal: 'win',
  substitution: 'neutral',
  'yellow-card': 'draw',
  'red-card': 'loss',
  injury: 'loss',
};

export interface LiveScreenProps {
  readonly game: GameApi;
  readonly live: LiveRound;
}

export function LiveScreen({ game, live }: LiveScreenProps): React.JSX.Element {
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Перерыв объявляется один раз: после «Второго тайма» часы идут до конца.
  const [resumed, setResumed] = useState(false);

  const minute = live.match.minute;
  const finished = isLiveFinished(live);
  const halftime = minute >= HALFTIME && !resumed && !finished;

  useEffect(() => {
    if (!running || finished || halftime) {
      return;
    }
    const id = setInterval(() => game.liveMinutes(), Math.trunc(MINUTE_MS / speed));
    return () => clearInterval(id);
  }, [running, finished, halftime, speed, game]);

  const clubs = game.season.world.clubs;
  const names = new Map(clubs.map((club) => [club.id, club.name]));
  const players = playerNameMap(clubs);
  const numbers = playerNumberMap(clubs);
  const slots = liveSlots(live);
  const bench = liveBench(live);
  const subsLeft = liveSubsLeft(live);
  const feed = [...live.match.events].reverse();

  const slotColumns: readonly Column<PitchSlot>[] = [
    { key: 'pos', title: t('live.slot'), render: (slot) => positionLabel(slot.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (slot) => (
        <>
          <ShirtNumber number={slot.player.number} />
          {slot.player.name}
        </>
      ),
    },
    { key: 'rating', title: t('live.inSlot'), render: (slot) => slot.rating },
    { key: 'fitness', title: t('live.fitness'), render: (slot) => t('live.fitnessValue', { value: slot.fitness }) },
    { key: 'goals', title: t('live.goals'), render: (slot) => slot.goals },
    {
      key: 'status',
      title: t('table.col.status'),
      text: true,
      render: (slot) => {
        if (slot.outOfPlay) {
          return <Badge tone="loss">{t('live.outOfPlay')}</Badge>;
        }
        return slot.yellows > 0 ? <Badge tone="draw">{t('live.yellow')}</Badge> : '';
      },
    },
    {
      key: 'sub',
      title: t('live.sub'),
      text: true,
      render: (slot) => (
        <select
          className="field__control field__control--inline"
          aria-label={t('live.subLabel', { slot: slot.slot + 1, position: positionLabel(slot.position) })}
          value=""
          disabled={finished || subsLeft === 0 || slot.slot === 0 || slot.outOfPlay}
          onChange={(event) => game.liveSub(slot.slot, Number(event.target.value))}
        >
          <option value="">—</option>
          {bench.map((player, index) => (
            <option key={player.id} value={index}>
              {t('live.benchOption', {
                name: player.name,
                position: positionLabel(player.position),
                overall: player.overall,
              })}
            </option>
          ))}
        </select>
      ),
    },
  ];

  const feedColumns: readonly Column<MatchEvent>[] = [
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
  ];

  let clock = t('match.minute', { minute });
  if (finished) {
    clock = t('live.fullTime');
  } else if (halftime) {
    clock = t('live.halftime');
  }
  const teams = t('live.teams', { home: names.get(live.homeId) ?? '', away: names.get(live.awayId) ?? '' });

  return (
    <>
      <ScreenHeader
        title={teams}
        note={t('live.note', { clock, minute, total: MINUTES_PER_MATCH, subs: subsLeft })}
        actions={
          <>
            {halftime ? (
              <Button variant="primary" onClick={() => setResumed(true)}>
                {t('live.secondHalf')}
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => setRunning((current) => !current)}
                disabled={finished}
              >
                {running ? t('live.pause') : t('live.play')}
              </Button>
            )}
            <Button onClick={() => game.liveMinutes()} disabled={finished || halftime}>
              {t('live.minuteButton')}
            </Button>
            <Button onClick={game.liveToEnd} disabled={finished}>
              {t('live.toEnd')}
            </Button>
            <Button variant="primary" onClick={game.liveApply} disabled={!finished}>
              {t('live.close')}
            </Button>
          </>
        }
      />

      <div className="grid">
        <Tile title={t('live.scoreboard')}>
          <Stat big label={teams} value={`${live.match.homeGoals}:${live.match.awayGoals}`} />
          <Stat label={t('live.time')} value={clock} />
          <Stat label={t('live.half')} value={minute > HALFTIME ? t('live.second') : t('live.first')} />
        </Tile>

        <Tile title={t('live.flow')}>
          <label className="field">
            <span className="field__label">{t('live.speed')}</span>
            <select
              className="field__control"
              value={speed}
              onChange={(event) => setSpeed(Number(event.target.value))}
            >
              {SPEEDS.map((value) => (
                <option key={value} value={value}>
                  {t('live.speedValue', { value })}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('live.formation')}</span>
            <select
              className="field__control"
              value={liveFormationId(live)}
              disabled={finished}
              onChange={(event) => game.liveShape(event.target.value as FormationId)}
            >
              {FORMATION_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <Stat label={t('live.subsLeft')} value={subsLeft} />
          <Stat label={t('live.bench')} value={bench.length} />
        </Tile>
      </div>

      <DataTable
        caption={t('live.onPitch')}
        columns={slotColumns}
        items={slots}
        rowKey={(slot) => String(slot.slot)}
      />

      <DataTable
        caption={t('live.feed')}
        columns={feedColumns}
        items={feed}
        rowKey={(event) => `${event.minute}-${event.kind}-${event.playerId}`}
        highlight={(event) => event.clubId === game.clubId}
        emptyNote={t('live.noEvents')}
      />
    </>
  );
}
