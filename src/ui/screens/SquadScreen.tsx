/** Состав и тактика: формация, расстановка по слотам, автосостав, готовность. */
import type { Club, FormationId, Player, Position } from '@core/index';
import {
  dressingRoom,
  expiringPlayers,
  isExpiring,
  preContractOf,
  integrationOf,
  lineupIntegrationPct,
  averageRating,
  formationById,
  FORMATION_IDS,
  positionRating,
  resolveBench,
  resolveLineup,
  effectiveRating,
  squadStrength,
  teamStrength,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Stat, Tile } from '../components/index.tsx';
import { integrationPct, integrationTone, moraleTone, money, positionLabel, ratingText, signed } from '../format.ts';
import { slotPoints } from '../pitch.ts';
import type { GameApi } from '../state/game.ts';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ShirtNumber } from '../components/Identity.tsx';

interface Slot {
  readonly index: number;
  readonly position: Position;
  readonly player: Player;
}

export function SquadScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const formation = formationById(club.tactics.formation);
  const starters = resolveLineup(club);
  const lineup = new Set(starters.map((player) => player.id));
  const bench = new Set(resolveBench(club, starters).map((player) => player.id));
  const strength = teamStrength(club);
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const stats = new Map(game.season.playerStats.map((row) => [row.playerId, row]));
  const available = club.squad.filter(
    (player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0,
  );

  const slots: readonly Slot[] = starters.map((player, index) => ({
    index,
    position: formation.slots[index] as Position,
    player,
  }));
  const points = slotPoints(formation.slots);

  const columns: readonly Column<Player>[] = [
    {
      key: 'slot',
      title: 'Роль',
      render: (player) => {
        if (lineup.has(player.id)) {
          return <Badge tone="win">да</Badge>;
        }
        return bench.has(player.id) ? <Badge tone="draw">зап.</Badge> : '';
      },
    },
    { key: 'number', title: '№', render: (player) => <ShirtNumber number={player.number} /> },
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (player) => (
        <PlayerLink
          name={player.name}
          nationality={player.nationality}
          face={{ id: player.id, club }}
          onOpen={() => game.openPlayer(player.id)}
        />
      ),
    },
    {
      key: 'status',
      title: 'Статус',
      text: true,
      render: (player) => {
        if (player.injuryDaysLeft > 0) {
          return <Badge tone="loss">травма</Badge>;
        }
        if (player.suspendedMatches > 0) {
          return <Badge tone="loss">дисквалиф.</Badge>;
        }
        return player.retiring === true ? <Badge tone="draw">завершает карьеру</Badge> : '';
      },
    },
    { key: 'age', title: 'Возраст', render: (player) => player.age },
    { key: 'overall', title: 'OVR', render: (player) => player.overall },
    { key: 'potential', title: 'Потенциал', render: (player) => player.potential },
    { key: 'form', title: 'Форма', render: (player) => signed(player.form) },
    { key: 'fitness', title: 'Готовность', render: (player) => `${player.fitness}%` },
    {
      key: 'chemistry',
      title: 'Сыгр.',
      render: (player) => (
        <Badge tone={integrationTone(integrationOf(player))}>{integrationPct(integrationOf(player))}%</Badge>
      ),
    },
    {
      key: 'morale',
      title: 'Мораль',
      render: (player) => <Badge tone={moraleTone(player.morale)}>{player.morale}</Badge>,
    },
    { key: 'matches', title: 'Матчи', render: (player) => stats.get(player.id)?.matches ?? 0 },
    { key: 'goals', title: 'Голы', render: (player) => stats.get(player.id)?.goals ?? 0 },
    { key: 'assists', title: 'Пас', render: (player) => stats.get(player.id)?.assists ?? 0 },
    {
      key: 'rating',
      title: 'Ср. оценка',
      render: (player) => {
        const row = stats.get(player.id);
        const average = row === undefined ? undefined : averageRating(row);
        return average === undefined ? '—' : ratingText(average);
      },
    },
    { key: 'value', title: 'Стоимость', render: (player) => money(player.value) },
    { key: 'wage', title: 'Зарплата', render: (player) => `${money(player.contract.wage)} / нед.` },
    {
      key: 'contract',
      title: 'Контракт',
      text: true,
      render: (player) => {
        const pre = preContractOf(game.season, player.id);
        if (pre !== undefined) {
          return <Badge tone="loss">уходит летом</Badge>;
        }
        return isExpiring(player, game.season.seasonNo) ? (
          <Badge tone="draw">истекает</Badge>
        ) : (
          `до ${player.contract.untilSeason}`
        );
      },
    },
  ];

  const expiring = expiringPlayers(game.season);
  const expiringColumns: readonly Column<Player>[] = [
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (player) => <PlayerLink name={player.name} nationality={player.nationality} onOpen={() => game.openPlayer(player.id)} />,
    },
    { key: 'age', title: 'Возраст', render: (player) => player.age },
    { key: 'overall', title: 'OVR', render: (player) => player.overall },
    { key: 'wage', title: 'Зарплата', render: (player) => `${money(player.contract.wage)} / нед.` },
    {
      key: 'renew',
      title: 'Действия',
      text: true,
      render: (player) => <Button onClick={() => game.openContract(player.id, 'renew')}>Продлить</Button>,
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Состав"
        note={`${club.name} · игроков ${club.squad.length} · сила состава ${squadStrength(club)} · атмосфера ${dressingRoom(club)}`}
        actions={
          <Button variant="primary" onClick={game.autoLineup}>
            Автосостав
          </Button>
        }
      />

      <div className="grid">
        <Tile title="Тактика">
          <label className="field">
            <span className="field__label">Формация</span>
            <select
              className="field__control"
              value={club.tactics.formation}
              onChange={(event) => game.changeFormation(event.target.value as FormationId)}
            >
              {FORMATION_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <Stat label="Атака" value={strength.attack} />
          <Stat label="Центр" value={strength.midfield} />
          <Stat label="Оборона" value={strength.defence} />
          <Stat
            label="Сыгранность состава"
            value={<span data-testid="squad-chemistry">{lineupIntegrationPct(resolveLineup(club))}%</span>}
          />
        </Tile>
      </div>

      <section className="pitch" aria-label={`Расстановка клуба ${club.name}`}>
        <div className="pitch__lines" aria-hidden="true" />
        {slots.map((slot) => {
          const point = points[slot.index] ?? { x: 50, y: 50 };
          const inSlot = effectiveRating(slot.player, slot.position);
          return (
            <div
              key={slot.index}
              className="pitch__slot"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              data-offposition={slot.player.position !== slot.position}
            >
              <span className="pitch__position">
                <ShirtNumber number={slot.player.number} />
                {positionLabel(slot.position)}
              </span>
              <select
                className="pitch__select"
                aria-label={`Слот ${slot.index + 1}: ${positionLabel(slot.position)}`}
                value={slot.player.id}
                onChange={(event) => game.putInSlot(slot.index, event.target.value)}
              >
                {available.map((player) => (
                  <option key={player.id} value={player.id}>
                    {`${player.name} · ${positionLabel(player.position)} · ${positionRating(player, slot.position)}`}
                  </option>
                ))}
              </select>
              <span className="pitch__meta">
                <b>{inSlot}</b> · {slot.player.fitness}% · {signed(slot.player.form)}
              </span>
            </div>
          );
        })}
      </section>

      <DataTable
        caption={`Состав клуба ${club.name}`}
        columns={columns}
        items={players}
        rowKey={(player) => player.id}
        highlight={(player) => lineup.has(player.id)}
      />
      <Section title="Истекающие контракты">
        <p className="screen-header__note">
          Не продлённые до лета уйдут свободными агентами, а с 1 января другие клубы могут договориться с ними
          бесплатно.
        </p>
        <DataTable
          caption="Истекающие контракты"
          columns={expiringColumns}
          items={expiring}
          rowKey={(player) => player.id}
          emptyNote="Этим летом ни у кого контракт не истекает"
        />
      </Section>
    </>
  );
}
