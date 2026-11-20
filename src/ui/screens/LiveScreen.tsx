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
    { key: 'pos', title: 'Слот', render: (slot) => positionLabel(slot.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (slot) => (
        <>
          <ShirtNumber number={slot.player.number} />
          {slot.player.name}
        </>
      ),
    },
    { key: 'rating', title: 'В слоте', render: (slot) => slot.rating },
    { key: 'fitness', title: 'Готовность', render: (slot) => `${slot.fitness}%` },
    { key: 'goals', title: 'Голы', render: (slot) => slot.goals },
    {
      key: 'status',
      title: 'Статус',
      text: true,
      render: (slot) => {
        if (slot.outOfPlay) {
          return <Badge tone="loss">вне игры</Badge>;
        }
        return slot.yellows > 0 ? <Badge tone="draw">жёлтая</Badge> : '';
      },
    },
    {
      key: 'sub',
      title: 'Замена',
      text: true,
      render: (slot) => (
        <select
          className="field__control field__control--inline"
          aria-label={`Замена в слоте ${slot.slot + 1}: ${positionLabel(slot.position)}`}
          value=""
          disabled={finished || subsLeft === 0 || slot.slot === 0 || slot.outOfPlay}
          onChange={(event) => game.liveSub(slot.slot, Number(event.target.value))}
        >
          <option value="">—</option>
          {bench.map((player, index) => (
            <option key={player.id} value={index}>
              {`${player.name} · ${positionLabel(player.position)} · ${player.overall}`}
            </option>
          ))}
        </select>
      ),
    },
  ];

  const feedColumns: readonly Column<MatchEvent>[] = [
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
  ];

  let clock = `${minute}'`;
  if (finished) {
    clock = 'матч окончен';
  } else if (halftime) {
    clock = 'перерыв';
  }

  return (
    <>
      <ScreenHeader
        title={`${names.get(live.homeId) ?? ''} — ${names.get(live.awayId) ?? ''}`}
        note={`${clock} · ${minute} из ${MINUTES_PER_MATCH} минут · замен осталось ${subsLeft}`}
        actions={
          <>
            {halftime ? (
              <Button variant="primary" onClick={() => setResumed(true)}>
                Второй тайм
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => setRunning((current) => !current)}
                disabled={finished}
              >
                {running ? 'Пауза' : 'Играть'}
              </Button>
            )}
            <Button onClick={() => game.liveMinutes()} disabled={finished || halftime}>
              Минута
            </Button>
            <Button onClick={game.liveToEnd} disabled={finished}>
              Досимулировать
            </Button>
            <Button variant="primary" onClick={game.liveApply} disabled={!finished}>
              Закрыть матч
            </Button>
          </>
        }
      />

      <div className="grid">
        <Tile title="Табло">
          <Stat
            big
            label={`${names.get(live.homeId) ?? ''} — ${names.get(live.awayId) ?? ''}`}
            value={`${live.match.homeGoals}:${live.match.awayGoals}`}
          />
          <Stat label="Время" value={clock} />
          <Stat label="Тайм" value={minute > HALFTIME ? 'второй' : 'первый'} />
        </Tile>

        <Tile title="Ход матча">
          <label className="field">
            <span className="field__label">Скорость</span>
            <select
              className="field__control"
              value={speed}
              onChange={(event) => setSpeed(Number(event.target.value))}
            >
              {SPEEDS.map((value) => (
                <option key={value} value={value}>
                  {`×${value}`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Формация</span>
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
          <Stat label="Замен осталось" value={subsLeft} />
          <Stat label="На скамейке" value={bench.length} />
        </Tile>
      </div>

      <DataTable
        caption="Состав на поле"
        columns={slotColumns}
        items={slots}
        rowKey={(slot) => String(slot.slot)}
      />

      <DataTable
        caption="Лента матча"
        columns={feedColumns}
        items={feed}
        rowKey={(event) => `${event.minute}-${event.kind}-${event.playerId}`}
        highlight={(event) => event.clubId === game.clubId}
        emptyNote="Событий пока не было"
      />
    </>
  );
}
