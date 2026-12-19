/**
 * «Управление командой» и «Тактика» — две подвкладки одного экрана FC.
 * Управление: поле с плашками основы, под ним запасные и резерв; нажатие на
 * двух игроков меняет их местами, справа — сведения о выбранном. Тактика:
 * карусель схем ◄ ►, поле с плашками «позиция · сила в слоте», под полем
 * сила линий, справа сравнение схем. Ролей и тактического видения у нас нет.
 */
import { useState } from 'react';
import type { Club, FormationId, Player, PledgeStatus, Position } from '@core/index';
import {
  effectiveRating,
  formationById,
  FORMATION_IDS,
  integrationOf,
  lineupIntegrationPct,
  pledgeStatuses,
  reshapeTactics,
  resolveBench,
  resolveLineup,
  teamOverall,
  teamStrength,
  withTactics,
} from '@core/index';
import { Portrait, ShirtNumber } from '../components/Identity.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { attributeLabel, integrationPct, moraleTone, positionLabel, traitLabel } from '../format.ts';
import { nameParts } from '../names.ts';
import { slotPoints } from '../pitch.ts';
import { panelAttributes, ratingColor } from '../rating.ts';
import { hintOnly, padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { useI18n } from '../i18n/index.ts';

type Tab = 'teamManagement' | 'tactics';

function clubOf(game: GameApi): Club {
  return game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
}

/** Общая сила состава по линиям — одно число, как OVR команды в FC. */
function overallOf(club: Club): number {
  return teamOverall(teamStrength(club));
}

function TeamHeader({ game, tab, right }: { readonly game: GameApi; readonly tab: Tab; readonly right: React.ReactNode }): React.JSX.Element {
  const { t } = useI18n();
  return (
    <ScreenHeader
      screen={tab}
      onSection={() => game.openScreen('squad')}
      tabs={[
        { id: 'teamManagement', label: t('team.tab.squad') },
        { id: 'tactics', label: t('team.tab.tactics') },
      ]}
      tab={tab}
      onTab={(id) => game.openScreen(id as Tab)}
      right={right}
    />
  );
}

function unavailable(player: Player): boolean {
  return player.injuryDaysLeft > 0 || player.suspendedMatches > 0;
}

/** Цвет полоски энергии: свежий, уставший, выжатый. */
function energyColor(fitness: number): string {
  return fitness >= 85 ? 'var(--color-accent)' : fitness >= 70 ? 'var(--color-draw)' : 'var(--color-loss)';
}

function Plate({
  player,
  club,
  position,
  rating,
  state,
  onPick,
}: {
  readonly player: Player;
  readonly club: Club;
  readonly position: Position;
  readonly rating: number;
  readonly state: 'sel' | 'from' | undefined;
  readonly onPick: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const { last } = nameParts(player.name);
  const off = position !== player.position;
  return (
    <button
      type="button"
      className="plate"
      data-state={state}
      data-off={off || undefined}
      aria-label={t('team.plate', { name: player.name, position: positionLabel(position), rating })}
      aria-pressed={state === 'from'}
      onClick={onPick}
    >
      <Portrait player={player} club={club} size={34} />
      <span className="plate__top">
        <b style={{ color: ratingColor(rating) }}>{rating}</b>
        <span>{positionLabel(position)}</span>
      </span>
      <span className="plate__name">{last}</span>
      <span className="plate__meta">
        <span className="plate__energy" aria-hidden="true">
          <i style={{ width: `${player.fitness}%`, background: energyColor(player.fitness) }} />
        </span>
        <span className="mood mood--small" data-tone={moraleTone(player.morale)} aria-hidden="true" />
      </span>
      <ShirtNumber number={player.number} />
    </button>
  );
}

function BenchCard({
  player,
  club,
  state,
  onPick,
}: {
  readonly player: Player;
  readonly club: Club;
  readonly state: 'sel' | 'from' | undefined;
  readonly onPick: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const out = unavailable(player);
  return (
    <button
      type="button"
      className="benchcard"
      data-state={state}
      data-out={out || undefined}
      aria-label={t('team.plate', { name: player.name, position: positionLabel(player.position), rating: player.overall })}
      aria-pressed={state === 'from'}
      onClick={onPick}
    >
      <span className="benchcard__top">
        <span className="mut">{positionLabel(player.position)}</span>
        <b style={{ color: ratingColor(player.overall) }}>{player.overall}</b>
      </span>
      <Portrait player={player} club={club} size={34} />
      <span className="benchcard__name">{nameParts(player.name).last}</span>
      {out && (
        <span className="bad benchcard__flag">
          {player.injuryDaysLeft > 0
            ? t('team.injury', { count: player.injuryDaysLeft })
            : t('team.ban', { count: player.suspendedMatches })}
        </span>
      )}
    </button>
  );
}

function Info({
  club,
  player,
  starter,
  slot,
  pledge,
}: {
  readonly club: Club;
  readonly player: Player;
  readonly starter: boolean;
  readonly slot?: Position | undefined;
  /** Обещано место в составе: ход обещания виден там же, где состав и собирают. */
  readonly pledge?: PledgeStatus | undefined;
}): React.JSX.Element {
  const { t } = useI18n();
  const { first, last } = nameParts(player.name);
  const keys = panelAttributes(player.position);
  const mood = moraleTone(player.morale);
  // На карточке поля — рейтинг в слоте сегодня (форма, мораль, энергия); здесь OVR. Разницу называем.
  const today = effectiveRating(player, slot ?? player.position);
  const diff = today > player.overall ? `+${today - player.overall}` : `−${player.overall - today}`;
  const left: readonly (readonly [string, React.ReactNode, (string | undefined)?])[] = [
    [
      t('team.info.today'),
      today === player.overall ? today : t('team.info.todayDiff', { rating: today, diff }),
      ratingColor(today),
    ],
    [t('team.info.energy'), t('squad.percent', { value: player.fitness }), energyColor(player.fitness)],
    [t('squad.morale'), player.morale, ratingColor(player.morale)],
    [t('squad.form'), t(`squadHub.trend.${player.form > 0 ? 'up' : player.form < 0 ? 'down' : 'flat'}`)],
    [t('squadHub.chemistry'), t('squad.percent', { value: integrationPct(integrationOf(player)) })],
    [t('player.ageLabel'), player.age],
    [
      t('squadHub.statusLabel'),
      player.injuryDaysLeft > 0
        ? t('player.status.injury', { count: player.injuryDaysLeft })
        : player.suspendedMatches > 0
          ? t('player.status.suspended', { count: player.suspendedMatches })
          : t('player.status.fit'),
      unavailable(player) ? 'var(--color-loss)' : undefined,
    ],
    [t('team.info.inSquad'), starter ? t('team.info.starter') : t('team.info.sub')],
    ...(pledge === undefined
      ? []
      : [
          [
            t('team.info.pledge'),
            t('team.info.pledgeValue', { starts: pledge.starts, needed: pledge.needed, rounds: pledge.roundsLeft }),
            pledge.urgent && !starter ? 'var(--color-loss)' : undefined,
          ] as const,
        ]),
  ];
  const right: readonly (readonly [string, React.ReactNode, (string | undefined)?])[] = [
    ...keys.map((key): [string, React.ReactNode, string] => [attributeLabel(key), player.attributes[key], ratingColor(player.attributes[key])]),
    [t('team.info.positions'), [player.position, ...player.altPositions].map(positionLabel).join(', ')],
  ];
  const rows = (list: readonly (readonly [string, React.ReactNode, (string | undefined)?])[]) =>
    list.map(([label, value, color]) => (
      <span key={label} className="prow">
        <span className="mut">{label}</span>
        <b style={color === undefined ? undefined : { color }}>{value}</b>
      </span>
    ));
  return (
    <aside className="panel team-info" aria-label={t('team.info.title')} data-mood={mood}>
      <div className="hub-side__head">
        <Portrait player={player} club={club} size={72} />
        <span className="hub-side__name">
          <span className="hx hub-side__ovr">
            <b className="rchip" style={{ background: ratingColor(player.overall) }}>
              {player.overall}
            </b>{' '}
            {positionLabel(player.position)}
          </span>
          <span className="mut">{first}</span>
          <span className="hx hub-side__last">{last}</span>
        </span>
      </div>
      <h3 className="hub-side__title">{t('team.info.title')}</h3>
      <div className="team-info__cols">
        <div>{rows(left)}</div>
        <div>{rows(right)}</div>
      </div>
      <h3 className="hub-side__title">{t('team.info.traits')}</h3>
      <div className="hub-side__traits">
        {player.traits.length === 0 ? (
          <span className="mut">—</span>
        ) : (
          player.traits.map((trait) => (
            <span key={trait} className="chip">
              {traitLabel(trait)}
            </span>
          ))
        )}
      </div>
    </aside>
  );
}

export function TeamManagementScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const club = clubOf(game);
  const formation = formationById(club.tactics.formation);
  const starters = resolveLineup(club);
  const benchPlayers = resolveBench(club, starters);
  const onPitch = new Set(starters.map((player) => player.id));
  const onBench = new Set(benchPlayers.map((player) => player.id));
  const reserves = club.squad.filter((player) => !onPitch.has(player.id) && !onBench.has(player.id));
  const points = slotPoints(formation.slots);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [from, setFrom] = useState<string | undefined>(undefined);
  const current = club.squad.find((player) => player.id === selected) ?? starters[0];
  const byId = new Map(club.squad.map((player) => [player.id, player]));
  const pledges = new Map(pledgeStatuses(game.season).map((one) => [one.playerId, one]));

  // Первое нажатие берёт игрока, второе — меняет местами с другим.
  const pick = (id: string) => {
    setSelected(id);
    if (from === undefined || from === id) {
      setFrom(from === id ? undefined : id);
      return;
    }
    const slotA = starters.findIndex((player) => player.id === from);
    const slotB = starters.findIndex((player) => player.id === id);
    const target = byId.get(slotA >= 0 ? id : from);
    if (slotA >= 0 && target !== undefined && !unavailable(target)) {
      game.putInSlot(slotA, id);
    } else if (slotB >= 0 && target !== undefined && !unavailable(target)) {
      game.putInSlot(slotB, from);
    }
    setFrom(undefined);
  };
  const stateOf = (id: string): 'sel' | 'from' | undefined => (id === from ? 'from' : id === current?.id ? 'sel' : undefined);

  useScreenActions([
    hintOnly('A', 'team:pick', t('team.pick')),
    padAction('X', 'team:tactics', t('team.editTactics'), () => game.openScreen('tactics')),
    padAction('Y', 'team:auto', t('squad.auto'), game.autoLineup),
  ]);

  return (
    <div className="team">
      <TeamHeader
        game={game}
        tab="teamManagement"
        right={
          <span className="team__facts">
            <span>
              {t('team.formation')} <b>{formation.id}</b>
            </span>
            <span>
              {t('team.strength')} <b data-testid="team-strength">{overallOf(club)}</b>
            </span>
            <span>
              {t('team.chemistry')} <b>{t('squad.percent', { value: lineupIntegrationPct(starters) })}</b>
            </span>
          </span>
        }
      />
      <div className="team__body">
        <div className="team__main">
          <section className="pitch-fc" aria-label={t('squad.pitch', { club: club.name })}>
            <span className="pitch-fc__lines" aria-hidden="true" />
            {starters.map((player, index) => {
              const position = formation.slots[index] as Position;
              const point = points[index] ?? { x: 50, y: 50 };
              return (
                <span key={player.id} className="pitch-fc__spot" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
                  <Plate
                    player={player}
                    club={club}
                    position={position}
                    rating={effectiveRating(player, position)}
                    state={stateOf(player.id)}
                    onPick={() => pick(player.id)}
                  />
                </span>
              );
            })}
          </section>
          <section className="team__bench" aria-label={t('team.bench')}>
            <p className="team__hint mut" role="status">
              {t('team.bench')} ·{' '}
              {from === undefined ? t('team.hint') : t('team.hintFrom', { name: nameParts(byId.get(from)?.name ?? '').last })}
            </p>
            <div className="team__grid">
              {benchPlayers.map((player) => (
                <BenchCard key={player.id} player={player} club={club} state={stateOf(player.id)} onPick={() => pick(player.id)} />
              ))}
            </div>
            {reserves.length > 0 && (
              <>
                <p className="team__hint mut">{t('team.reserves')}</p>
                <div className="team__grid">
                  {reserves.map((player) => (
                    <BenchCard key={player.id} player={player} club={club} state={stateOf(player.id)} onPick={() => pick(player.id)} />
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
        {current !== undefined && (
          <Info
            club={club}
            player={current}
            starter={onPitch.has(current.id)}
            slot={formation.slots[starters.findIndex((one) => one.id === current.id)] as Position | undefined}
            pledge={pledges.get(current.id)}
          />
        )}
      </div>
      <div className="pills team__pills">
        <Pill pad="Y" onClick={game.autoLineup}>
          {t('squad.auto')}
        </Pill>
        <Pill pad="X" alt onClick={() => game.openScreen('tactics')}>
          {t('team.editTactics')}
        </Pill>
      </div>
    </div>
  );
}

export function TacticsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const club = clubOf(game);
  const formation = formationById(club.tactics.formation);
  const starters = resolveLineup(club);
  const points = slotPoints(formation.slots);
  const strength = teamStrength(club);
  const index = FORMATION_IDS.indexOf(formation.id);
  const shift = (step: number) => {
    const next = FORMATION_IDS[(index + step + FORMATION_IDS.length) % FORMATION_IDS.length] as FormationId;
    game.changeFormation(next);
  };
  // Сила каждой схемы — с теми же одиннадцатью, как их расставит смена схемы:
  // список обещает ровно то, что даст выбор.
  const fit = club.squad.filter((player) => !unavailable(player));
  const compare = FORMATION_IDS.map((id) => ({
    id,
    // Меньше одиннадцати здоровых — схемы сравнить не на ком, остаётся текущий состав.
    strength: fit.length >= 11 ? overallOf(withTactics(club, reshapeTactics(club.squad, club.tactics, id))) : overallOf(club),
  }));
  const off = starters.filter((player, slot) => player.position !== formation.slots[slot]);
  const out = club.squad.filter(unavailable);
  const fitness = starters.length === 0 ? 0 : Math.round(starters.reduce((sum, player) => sum + player.fitness, 0) / starters.length);

  useScreenActions([
    { ...padAction('LR', 'tactics:formation', t('team.formation'), () => undefined), keys: '◄ ►' },
    padAction('RS_LEFT', 'tactics:prev', t('team.prevFormation'), () => shift(-1), true, false),
    padAction('RS_RIGHT', 'tactics:next', t('team.nextFormation'), () => shift(1), true, false),
    padAction('Y', 'team:auto', t('squad.auto'), game.autoLineup),
  ]);

  return (
    <div className="team">
      <TeamHeader
        game={game}
        tab="tactics"
        right={
          <span className="team__facts mut">
            {t('team.readiness', { fitness, chemistry: lineupIntegrationPct(starters) })}
          </span>
        }
      />
      <div className="tactics__body">
        <div className="tactics__main">
          <div className="tactics__carousel">
            <button type="button" className="arr" aria-label={t('team.prevFormation')} onClick={() => shift(-1)}>
              <svg viewBox="0 0 14 14" width="16" height="16" aria-hidden="true">
                <path d="M9 2 4 7l5 5" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
            <span className="tactics__name">
              <span className="hx">{formation.id}</span>
              <span className="dim">{t('team.counter', { index: index + 1, count: FORMATION_IDS.length })}</span>
            </span>
            <button type="button" className="arr" aria-label={t('team.nextFormation')} onClick={() => shift(1)}>
              <svg viewBox="0 0 14 14" width="16" height="16" aria-hidden="true">
                <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </div>
          <section className="pitch-fc pitch-fc--tactics" aria-label={t('team.placement', { formation: formation.id })}>
            <span className="pitch-fc__lines" aria-hidden="true" />
            {starters.map((player, slot) => {
              const position = formation.slots[slot] as Position;
              const point = points[slot] ?? { x: 50, y: 50 };
              const rating = effectiveRating(player, position);
              const misplaced = player.position !== position;
              return (
                <span key={player.id} className="pitch-fc__spot" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
                  <span className="tplate" data-off={misplaced || undefined}>
                    <span className="plate__top">
                      <span>{positionLabel(position)}</span>
                      <b style={{ color: ratingColor(rating) }}>{rating}</b>
                    </span>
                    <span className="plate__name">{nameParts(player.name).last}</span>
                    {misplaced && <span className="tplate__warn">{t('team.fromPosition', { position: positionLabel(player.position) })}</span>}
                  </span>
                </span>
              );
            })}
          </section>
          <div className="tactics__lines">
            {(
              [
                ['attack', strength.attack],
                ['midfield', strength.midfield],
                ['defence', strength.defence],
              ] as const
            ).map(([id, value]) => (
              <span key={id} className="panel tactics__line">
                <span className="mut">{t(`prematch.line.${id}`)}</span>
                <b className="hx" style={{ color: ratingColor(value) }}>
                  {value}
                </b>
              </span>
            ))}
          </div>
        </div>
        <div className="tactics__side">
          <section className="panel tactics__panel" aria-label={t('team.schemes')}>
            <h3 className="hub-side__title">{t('team.schemes')}</h3>
            <div className="tactics__list">
              {compare.map((one) => (
                <button
                  key={one.id}
                  type="button"
                  className="tactics__item"
                  aria-current={one.id === formation.id ? 'true' : undefined}
                  onClick={() => game.changeFormation(one.id)}
                >
                  <span>{one.id}</span>
                  <b style={{ color: ratingColor(one.strength) }}>{one.strength}</b>
                </button>
              ))}
            </div>
            <p className="dim tactics__note">{t('team.schemesNote')}</p>
          </section>
          <section className="panel tactics__panel" aria-label={t('team.inScheme')}>
            <h3 className="hub-side__title">{t('team.inScheme')}</h3>
            <span className="prow">
              <span className="mut">{t('team.strength')}</span>
              <b style={{ color: ratingColor(overallOf(club)) }}>{overallOf(club)}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('team.offPosition')}</span>
              <b className={off.length > 0 ? 'warn' : 'acc'}>{off.length > 0 ? t('team.offCount', { count: off.length }) : t('team.none')}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('team.unavailable')}</span>
              <b className={out.length > 0 ? 'bad' : undefined}>
                {out.length > 0 ? out.map((player) => nameParts(player.name).last).join(', ') : t('team.none')}
              </b>
            </span>
            <p className="dim tactics__note">{t('team.offNote')}</p>
            <Pill pad="Y" onClick={game.autoLineup}>
              {t('squad.auto')}
            </Pill>
          </section>
        </div>
      </div>
    </div>
  );
}
