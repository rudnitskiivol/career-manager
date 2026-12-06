/** Тренировки: акцент клуба, планы развития игроков, травмы и дисквалификации состава. */
import type { Club, Player, TrainingFocusId } from '@core/index';
import { planOf, retrainDaysLeft, retrainNeeded, TRAINING_FOCUS_IDS, XP_PER_POINT } from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Tile } from '../components/index.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { attributeLabel, intensityLabel, positionLabel, trainingFocusLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { t } from '../i18n/index.ts';

function statusOf(player: Player): React.JSX.Element {
  if (player.injuryDaysLeft > 0) {
    return <Badge tone="loss">{t('training.injured', { days: player.injuryDaysLeft })}</Badge>;
  }
  if (player.suspendedMatches > 0) {
    return <Badge tone="loss">{t('training.suspended', { rounds: player.suspendedMatches })}</Badge>;
  }
  return <Badge tone="win">{t('training.available')}</Badge>;
}

export function TrainingScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const unavailable = players.filter(
    (player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0,
  );

  const columns: readonly Column<Player>[] = [
    { key: 'pos', title: t('table.col.position'), render: (player) => positionLabel(player.position) },
    { key: 'name', title: t('table.col.player'), text: true, render: (player) => player.name },
    { key: 'overall', title: t('table.col.ovr'), render: (player) => player.overall },
    { key: 'status', title: t('table.col.status'), text: true, render: (player) => statusOf(player) },
    { key: 'yellow', title: t('training.yellow'), render: (player) => player.yellowCards },
  ];

  const development = game.season.development;
  // Игроки с планом — наверху, остальные по возрасту: расти есть кому в первую очередь молодым.
  const planned = [...club.squad].sort((a, b) => {
    const byPlan = Number(planOf(development, b.id) !== undefined) - Number(planOf(development, a.id) !== undefined);
    return byPlan !== 0 ? byPlan : a.age - b.age;
  });
  const planColumns: readonly Column<Player>[] = [
    { key: 'pos', title: t('table.col.position'), render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (player) => (
        <PlayerLink
          name={player.name}
          nationality={player.nationality}
          onOpen={() => game.openPlayer(player.id)}
        />
      ),
    },
    { key: 'age', title: t('table.col.age'), render: (player) => player.age },
    {
      key: 'ovr',
      title: t('table.col.ovrPot'),
      render: (player) => t('table.col.ovrPotValue', { overall: player.overall, potential: player.potential }),
    },
    {
      key: 'plan',
      title: t('training.plan'),
      text: true,
      render: (player) => {
        const plan = planOf(development, player.id);
        if (plan === undefined) {
          return <Button onClick={() => game.openPlayer(player.id, 'attributes')}>{t('training.assign')}</Button>;
        }
        return (
          <span data-testid="dev-plan-row">
            {t('training.planValue', {
              attribute: attributeLabel(plan.focus),
              intensity: intensityLabel(plan.intensity),
              percent: Math.trunc((plan.xp * 100) / XP_PER_POINT),
            })}
          </span>
        );
      },
    },
    {
      key: 'retrain',
      title: t('training.retrain'),
      text: true,
      render: (player) => {
        const plan = planOf(development, player.id);
        if (plan?.position === undefined) {
          return '—';
        }
        const pct = Math.trunc((plan.retrain * 100) / retrainNeeded(player.position, plan.position));
        return t('training.retrainValue', {
          position: positionLabel(plan.position),
          percent: pct,
          days: retrainDaysLeft(player, plan) ?? 0,
        });
      },
    },
  ];

  return (
    <>
      <ScreenHeader
        title={t('training.title')}
        note={t('training.note', {
          club: club.name,
          focus: trainingFocusLabel(club.trainingFocus),
          count: unavailable.length,
        })}
      />

      <div className="grid">
        <Tile title={t('training.focusTitle')}>
          <label className="field">
            <span className="field__label">{t('training.clubFocus')}</span>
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

      <Section title={t('training.plans')}>
        <p className="screen-header__note">{t('training.plansNote')}</p>
        <DataTable
          caption={t('training.plansCaption', { club: club.name })}
          columns={planColumns}
          items={planned}
          rowKey={(player) => player.id}
          highlight={(player) => planOf(development, player.id) !== undefined}
        />
      </Section>

      <Section title={t('training.condition')}>
        <DataTable
          caption={t('training.conditionCaption', { club: club.name })}
          columns={columns}
          items={players}
          rowKey={(player) => player.id}
          highlight={(player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0}
        />
      </Section>
    </>
  );
}
