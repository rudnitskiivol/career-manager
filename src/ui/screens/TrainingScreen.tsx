/** Тренировки: акцент клуба, планы развития игроков, травмы и дисквалификации состава. */
import type { Club, Player, TrainingFocusId } from '@core/index';
import { planOf, retrainDaysLeft, retrainNeeded, TRAINING_FOCUS_IDS, XP_PER_POINT } from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Tile } from '../components/index.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ATTRIBUTE_LABELS, INTENSITY_LABELS, positionLabel, trainingFocusLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';

function statusOf(player: Player): React.JSX.Element {
  if (player.injuryDaysLeft > 0) {
    return <Badge tone="loss">травма, {player.injuryDaysLeft} дн.</Badge>;
  }
  if (player.suspendedMatches > 0) {
    return <Badge tone="loss">дисквалиф., {player.suspendedMatches} тур.</Badge>;
  }
  return <Badge tone="win">доступен</Badge>;
}

export function TrainingScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const unavailable = players.filter(
    (player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0,
  );

  const columns: readonly Column<Player>[] = [
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    { key: 'name', title: 'Игрок', text: true, render: (player) => player.name },
    { key: 'overall', title: 'OVR', render: (player) => player.overall },
    { key: 'status', title: 'Статус', text: true, render: (player) => statusOf(player) },
    { key: 'yellow', title: 'Жёлтые', render: (player) => player.yellowCards },
  ];

  const development = game.season.development;
  // Игроки с планом — наверху, остальные по возрасту: расти есть кому в первую очередь молодым.
  const planned = [...club.squad].sort((a, b) => {
    const byPlan = Number(planOf(development, b.id) !== undefined) - Number(planOf(development, a.id) !== undefined);
    return byPlan !== 0 ? byPlan : a.age - b.age;
  });
  const planColumns: readonly Column<Player>[] = [
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (player) => (
        <PlayerLink
          name={player.name}
          nationality={player.nationality}
          onOpen={() => game.openPlayer(player.id)}
        />
      ),
    },
    { key: 'age', title: 'Возраст', render: (player) => player.age },
    { key: 'ovr', title: 'OVR / POT', render: (player) => `${player.overall} / ${player.potential}` },
    {
      key: 'plan',
      title: 'План',
      text: true,
      render: (player) => {
        const plan = planOf(development, player.id);
        if (plan === undefined) {
          return <Button onClick={() => game.openPlayer(player.id)}>Назначить</Button>;
        }
        return (
          <span data-testid="dev-plan-row">
            {ATTRIBUTE_LABELS[plan.focus]} · {INTENSITY_LABELS[plan.intensity]} ·{' '}
            {Math.trunc((plan.xp * 100) / XP_PER_POINT)}%
          </span>
        );
      },
    },
    {
      key: 'retrain',
      title: 'Переучивание',
      text: true,
      render: (player) => {
        const plan = planOf(development, player.id);
        if (plan?.position === undefined) {
          return '—';
        }
        const pct = Math.trunc((plan.retrain * 100) / retrainNeeded(player.position, plan.position));
        return `${positionLabel(plan.position)} · ${pct}% · ещё ${retrainDaysLeft(player, plan) ?? 0} дн.`;
      },
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Тренировки"
        note={`${club.name} · акцент: ${trainingFocusLabel(club.trainingFocus)} · недоступно игроков: ${unavailable.length}`}
      />

      <div className="grid">
        <Tile title="Акцент тренировок">
          <label className="field">
            <span className="field__label">Фокус клуба</span>
            <select
              className="field__control"
              value={club.trainingFocus}
              onChange={(event) => game.setTrainingFocus(event.target.value as TrainingFocusId)}
            >
              {TRAINING_FOCUS_IDS.map((id) => (
                <option key={id} value={id}>
                  {trainingFocusLabel(id)}
                </option>
              ))}
            </select>
          </label>
        </Tile>
      </div>

      <Section title="Планы развития">
        <p className="screen-header__note">
          Акцентный атрибут растёт по ходу сезона — тем быстрее, чем моложе игрок и выше нагрузка. План
          назначается в карточке игрока.
        </p>
        <DataTable
          caption={`Планы развития клуба ${club.name}`}
          columns={planColumns}
          items={planned}
          rowKey={(player) => player.id}
          highlight={(player) => planOf(development, player.id) !== undefined}
        />
      </Section>

      <Section title="Состояние состава">
        <DataTable
          caption={`Травмы и дисциплина клуба ${club.name}`}
          columns={columns}
          items={players}
          rowKey={(player) => player.id}
          highlight={(player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0}
        />
      </Section>
    </>
  );
}
