/**
 * «Развитие», как план развития FC: подвкладки «Планы развития» и
 * «Состояние» (L1/R1). Слева игроки с планами — акцент, нагрузка, опыт до +1
 * полоской; справа редактор плана выбранного. «Состояние» — травмы,
 * дисквалификации, жёлтые и готовность. Акцент тренировок клуба — в шапке.
 */
import { useState } from 'react';
import type { Club, Player, TrainingFocusId } from '@core/index';
import { planOf, TRAINING_FOCUS_IDS, XP_PER_POINT } from '@core/index';
import { DevPlanTile } from '../components/DevPlanTile.tsx';
import { Portrait } from '../components/Identity.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ScreenHeader } from '../components/Shell.tsx';
import { attributeLabel, intensityLabel, positionLabel, trainingFocusLabel } from '../format.ts';
import { nameParts } from '../names.ts';
import { ratingColor } from '../rating.ts';
import type { GameApi } from '../state/game.ts';
import { useI18n } from '../i18n/index.ts';

type View = 'plans' | 'condition';

function energyColor(fitness: number): string {
  return fitness >= 85 ? 'var(--color-accent)' : fitness >= 70 ? 'var(--color-draw)' : 'var(--color-loss)';
}

export function DevelopmentScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const [view, setView] = useState<View>('plans');
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const development = game.season.development;
  // С планом — наверху, остальные по возрасту: расти есть кому в первую очередь молодым.
  const planned = [...club.squad].sort((a, b) => {
    const byPlan = Number(planOf(development, b.id) !== undefined) - Number(planOf(development, a.id) !== undefined);
    return byPlan !== 0 ? byPlan : a.age - b.age;
  });
  const current = planned.find((player) => player.id === selected) ?? planned[0];
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const unavailable = players.filter((player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0);

  const status = (player: Player) =>
    player.injuryDaysLeft > 0
      ? t('training.injured', { days: player.injuryDaysLeft })
      : player.suspendedMatches > 0
        ? t('training.suspended', { rounds: player.suspendedMatches })
        : t('training.available');

  return (
    <div className="devscreen">
      <ScreenHeader
        screen="development"
        onSection={() => game.openScreen('squad')}
        tabs={[
          { id: 'plans', label: t('training.plans') },
          { id: 'condition', label: t('training.condition') },
        ]}
        tab={view}
        onTab={(id) => setView(id as View)}
        right={
          <label className="devscreen__focus">
            <span className="mut">{t('training.clubFocusShort')}</span>
            <select
              className="devscreen__select"
              aria-label={t('training.clubFocus')}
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
        }
      />
      {view === 'plans' ? (
        <div className="devscreen__body">
          <section className="devscreen__list">
            <table className="hub-table">
              <caption className="sr-only">{t('training.plansCaption', { club: club.name })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('table.col.position')}</th>
                  <th scope="col">{t('table.col.player')}</th>
                  <th scope="col">{t('table.col.ovr')}</th>
                  <th scope="col">{t('training.plan')}</th>
                </tr>
              </thead>
              <tbody>
                {planned.map((player) => {
                  const plan = planOf(development, player.id);
                  const pct = plan === undefined ? 0 : Math.trunc((plan.xp * 100) / XP_PER_POINT);
                  return (
                    <tr
                      key={player.id}
                      className={player.id === current?.id ? 'hub-row is-sel' : 'hub-row'}
                      onClick={() => setSelected(player.id)}
                    >
                      <td className="mut">{positionLabel(player.position)}</td>
                      <td>
                        <PlayerLink name={player.name} short onOpen={() => game.openPlayer(player.id)} />
                      </td>
                      <td>
                        <b style={{ color: ratingColor(player.overall) }}>{player.overall}</b>
                      </td>
                      <td className="devscreen__plan">
                        {plan === undefined ? (
                          <span className="dim">{t('training.noPlan')}</span>
                        ) : (
                          <>
                            <span data-testid="dev-plan-row">
                              {t('training.planValue', {
                                attribute: attributeLabel(plan.focus),
                                intensity: intensityLabel(plan.intensity),
                                percent: pct,
                              })}
                              {plan.position !== undefined &&
                                t('training.retrainShort', { position: positionLabel(plan.position) })}
                            </span>
                            <span className="bar" aria-hidden="true">
                              <i style={{ width: `${pct}%` }} />
                            </span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          {current !== undefined && (
            <aside className="devscreen__side" aria-label={t('training.selected')}>
              <div className="panel devscreen__who">
                <Portrait player={current} club={club} size={64} />
                <span className="hub-side__name">
                  <span className="hx hub-side__ovr">
                    <b className="rchip" style={{ background: ratingColor(current.overall) }}>
                      {current.overall}
                    </b>{' '}
                    {positionLabel(current.position)}
                  </span>
                  <span className="hx hub-side__last">{nameParts(current.name).last}</span>
                  <span className="mut">{t('player.age', { count: current.age })}</span>
                </span>
              </div>
              <DevPlanTile
                key={current.id}
                season={game.season}
                player={current}
                note={game.devNote}
                onAction={game.development}
                keys
              />
            </aside>
          )}
        </div>
      ) : (
        <section className="panel devscreen__condition">
          <p className="mut">{t('training.unavailable', { count: unavailable.length })}</p>
          <table className="hub-table">
            <caption className="sr-only">{t('training.conditionCaption', { club: club.name })}</caption>
            <thead>
              <tr>
                <th scope="col">{t('table.col.position')}</th>
                <th scope="col">{t('table.col.player')}</th>
                <th scope="col">{t('table.col.status')}</th>
                <th scope="col">{t('squad.fitness')}</th>
                <th scope="col">{t('training.yellow')}</th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => {
                const out = player.injuryDaysLeft > 0 || player.suspendedMatches > 0;
                return (
                  <tr key={player.id} className="hub-row" data-unavailable={out ? '' : undefined}>
                    <td className="mut">{positionLabel(player.position)}</td>
                    <td>
                      <PlayerLink name={player.name} short onOpen={() => game.openPlayer(player.id)} />
                    </td>
                    <td className={out ? 'bad' : undefined}>{status(player)}</td>
                    <td>
                      <span className="devscreen__fit">
                        <span className="bar" aria-hidden="true">
                          <i style={{ width: `${player.fitness}%`, background: energyColor(player.fitness) }} />
                        </span>
                        {t('squad.percent', { value: player.fitness })}
                      </span>
                    </td>
                    <td>{player.yellowCards}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
