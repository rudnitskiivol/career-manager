/**
 * Офис как в FC: «Задачи» — надёжность поста слева, главная и дополнительные
 * задачи с прогрессом справа; «Моя карьера» — карточка тренера, предложения
 * работы и решения совета; «Финансы» — подвкладки Обзор · Операции · Бюджет
 * с плитками прибыли, кольцом доходов и переносом бюджета стрелками.
 */
import { useState } from 'react';
import type { Club, FinanceKind, GoalProgress } from '@core/index';
import {
  divisionOf,
  europeGoalMet,
  financeSummary,
  gateToBudget,
  goalsProgress,
  GOAL_TRUST,
  managedDivision,
  MANAGER_STYLES,
  seasonTable,
  tablePosition,
  TRUST_FIRE,
  TRUST_MAX,
  WAGE_TO_TRANSFER,
} from '@core/index';
import { ClubName, Crest } from '../components/Crest.tsx';
import { Donut } from '../components/Donut.tsx';
import { goalText, progressText } from '../components/GoalsSection.tsx';
import { Pill, ScreenHeader, ValueRow } from '../components/Shell.tsx';
import { clubEuroCup, euroNames, stageLabel } from '../europe.ts';
import {
  avatarGlyph,
  careerEventLabel,
  dayMonth,
  managerName,
  managerStyleLabel,
  money,
  nationalityLabel,
  objectiveText,
  trustText,
  trustTone,
} from '../format.ts';
import { dataName, t, useI18n } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

function cycle<T>(list: readonly T[], value: T, step: number): T {
  const index = list.indexOf(value);
  return list[(index + step + list.length) % list.length] as T;
}

/** Шаг по шкале сумм без перехода через край: после 50 тыс. не должно идти 500. */
function stepWithin<T>(list: readonly T[], value: T, step: number): T {
  const index = list.indexOf(value);
  return list[Math.min(Math.max(index + step, 0), list.length - 1)] as T;
}

/** Сумма со знаком и цветом: доход зелёный, расход красный. */
function Signed({ amount }: { readonly amount: number }): React.JSX.Element {
  // Знак отдельно: money() форматирует сокращения только для положительных сумм.
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return <b className={amount > 0 ? 'acc' : amount < 0 ? 'bad' : undefined}>{`${sign}${money(Math.abs(amount))}`}</b>;
}

function back(game: GameApi): () => void {
  return () => game.openScreen('office');
}

// ------------------------------------------------------------------ Задачи

/** Доля выполнения дополнительной задачи для полосы; у потолка зарплат полосы нет. */
function goalShare(row: GoalProgress): number | undefined {
  if (row.goal.kind === 'wages' || row.goal.kind === 'brand') {
    return undefined;
  }
  return row.required <= 0 ? 100 : Math.min(100, Math.round((row.current * 100) / row.required));
}

export function ObjectivesScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t, ordinal } = useI18n();
  const { season, clubId } = game;
  const career = season.career;
  const division = managedDivision(season);
  const table = seasonTable(season);
  const own = table.find((row) => row.clubId === clubId);
  const started = (own?.played ?? 0) > 0;
  const position = tablePosition(table, clubId);
  const onTrack = position <= career.objective.targetPlace;
  const goals = career.employed ? goalsProgress(season) : [];
  const tone = trustTone(career.trust);
  const euroStage = career.objective.europeStage;
  const euroCup = clubEuroCup(season.europe, clubId);
  const recent = career.events.slice(-5).reverse();

  return (
    <div className="office">
      <ScreenHeader screen="objectives" onSection={back(game)} />
      <div className="office__split">
        <section className="panel office__trust" aria-label={t('office.security')}>
          <span className="mut">{t('office.security')}</span>
          <span className="office__state" data-tone={tone}>
            <span className="office__icon" aria-hidden="true">
              {tone === 'win' ? '✔' : '!'}
            </span>
            <span className="office__stateText">
              <span className="hx">{t(`office.securityLevel.${tone}`)}</span>
              <span className={tone === 'win' ? 'acc' : tone === 'loss' ? 'bad' : 'warn'}>{trustText(career.trust)}</span>
            </span>
          </span>
          <span className="prow">
            <span className="mut">{t('career.trust')}</span>
            <b>{t('office.trustOf', { trust: career.trust, max: TRUST_MAX })}</b>
          </span>
          <span className="office__segments" aria-hidden="true">
            {Array.from({ length: 10 }, (_, index) => (
              <i key={index} data-on={career.trust >= (index + 1) * (TRUST_MAX / 10) ? '' : undefined} />
            ))}
          </span>
          <span className="h">{t('career.decisions')}</span>
          <span className="office__lines">
            {recent.length === 0 ? (
              <span className="mut">{t('career.decisionsEmpty')}</span>
            ) : (
              recent.map((event, index) => (
                <span key={index} className="prow">
                  <span>
                    {t('office.seasonShort', { season: event.seasonNo })} · {careerEventLabel(event.kind)}
                  </span>
                  <b>{event.trust}</b>
                </span>
              ))
            )}
          </span>
          <p className="dim">{t('office.fireNote', { trust: TRUST_FIRE })}</p>
        </section>

        <section className="office__goals">
          <div className="panel office__main">
            <span className="office__mainText">
              <span className="mut office__kicker">{t('office.mainGoal')}</span>
              <span className="hx">{objectiveText(career.objective.targetPlace, division)}</span>
              <span className="mut">{t('office.mainNote')}</span>
            </span>
            <span className="office__mainState">
              <span className="hx">{started ? ordinal(position) : '—'}</span>
              <span className={!started ? 'mut' : onTrack ? 'acc' : 'bad'}>
                {!started ? t('office.notStarted') : onTrack ? t('office.onTrack') : t('office.offTrack')}
              </span>
            </span>
          </div>
          {euroStage !== undefined && euroCup !== undefined && (
            <div className="panel office__main">
              <span className="office__mainText">
                <span className="mut office__kicker">{t('office.euroGoal')}</span>
                <span className="hx">
                  {euroStage === 'playoff'
                    ? t('career.euroPlayoff', { competition: euroNames(game.dataset)[euroCup.kind] })
                    : t('career.euroStage', {
                        competition: euroNames(game.dataset)[euroCup.kind],
                        stage: stageLabel(euroStage),
                      })}
                </span>
              </span>
              <span className={europeGoalMet(season.europe, clubId, euroStage) ? 'acc' : 'mut'}>
                {europeGoalMet(season.europe, clubId, euroStage) ? t('career.done') : t('career.notYet')}
              </span>
            </div>
          )}
          <span className="h">{t('office.extraGoals')}</span>
          {goals.length === 0 ? (
            <p className="empty">{t('career.goals.empty')}</p>
          ) : (
            <ul className="office__goalList" aria-label={t('career.goals.title')}>
              {goals.map((row, index) => {
                const share = goalShare(row);
                return (
                  <li key={index} className="panel office__goal">
                    <span className="office__goalText">
                      <b>{goalText(season, row)}</b>
                      <span className="mut">
                        {t('office.importance', {
                          importance: t(`career.importance.${row.goal.importance}`),
                          trust: GOAL_TRUST[row.goal.importance],
                        })}
                      </span>
                    </span>
                    <span className="office__progress">
                      <span className="prow">
                        <span className="mut">{t('career.goals.progress')}</span>
                        <span>{progressText(season, row)}</span>
                      </span>
                      {share !== undefined && (
                        <span className="bar" aria-hidden="true">
                          <i style={{ width: `${share}%` }} />
                        </span>
                      )}
                    </span>
                    <span className="chip" data-tone={row.met ? undefined : row.failed === true ? 'loss' : 'mut'}>
                      {row.met ? t('office.goalMet') : t(row.failed === true ? 'office.goalFailed' : 'career.goals.notYet')}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="dim">{t('career.goals.note')}</p>
        </section>
      </div>
    </div>
  );
}

// ----------------------------------------------------------- Моя карьера

export function CareerScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const career = season.career;
  const manager = career.manager;
  const division = managedDivision(season);
  const objective = objectiveText(career.objective.targetPlace, division);
  const defaultNote = career.employed ? t('career.seasonGoal', { objective }) : t('career.chooseOffer');
  const own = seasonTable(season).find((row) => row.clubId === clubId);
  const events = career.events.map((event, no) => ({ ...event, no })).reverse();
  const repStars = Math.max(1, Math.min(5, Math.ceil(career.reputation / 20)));

  return (
    <div className="office">
      <ScreenHeader screen="career" onSection={back(game)} />
      <p className="dim office__note" data-testid="career-note" role="status">
        {game.careerNote === '' ? defaultNote : game.careerNote}
      </p>
      <div className="office__split">
        <section className="panel office__manager" aria-label={t('career.manager')}>
          <span className="newc__glyph office__glyph" aria-hidden="true">
            {avatarGlyph(manager.avatar)}
          </span>
          <span className="hx office__name">{managerName(manager.name)}</span>
          <span className="mut">
            {nationalityLabel(manager.nationality)} · {t('newCareer.years', { count: manager.age })}
          </span>
          <span className="office__lines">
            <span className="prow">
              <span className="mut">{t('table.col.club')}</span>
              <b>
                <ClubName club={club} />
              </b>
            </span>
            <span className="prow">
              <span className="mut">{t('career.status')}</span>
              <b>{career.employed ? t('career.employed') : t('career.free')}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('career.reputation')}</span>
              <b className="stars" title={String(career.reputation)}>
                {'★'.repeat(repStars) + '☆'.repeat(5 - repStars)}
              </b>
            </span>
            <span className="prow">
              <span className="mut">{t('career.trust')}</span>
              <b className={trustTone(career.trust) === 'win' ? 'acc' : undefined}>
                {t('office.trustOf', { trust: career.trust, max: TRUST_MAX })} · {trustText(career.trust)}
              </b>
            </span>
            {own !== undefined && (
              <span className="prow">
                <span className="mut">{t('office.record')}</span>
                <b>
                  {t('office.recordValue', { played: own.played, won: own.won, drawn: own.drawn, lost: own.lost })}
                </b>
              </span>
            )}
          </span>
          {/* Стиль меняется по ходу карьеры: выбор сохраняется в состоянии тренера. */}
          <ValueRow
            label={t('career.styleLabel')}
            value={managerStyleLabel(manager.style)}
            onPrev={() => game.changeStyle(cycle(MANAGER_STYLES, manager.style, -1))}
            onNext={() => game.changeStyle(cycle(MANAGER_STYLES, manager.style, 1))}
          />
        </section>

        <section className="office__goals">
          <div className="panel office__offers" aria-label={t('career.offers')}>
            <span className="office__icon" aria-hidden="true">
              ✉
            </span>
            <span className="office__offersBody">
              <span className="h">{t('career.offers')}</span>
              {career.offers.length === 0 ? (
                <span className="mut">{t('career.offersEmpty')}</span>
              ) : (
                career.offers.map((offer) => {
                  const offerClub = clubs.find((item) => item.id === offer.clubId);
                  const offerDivision = divisionOf(season.world, offer.clubId);
                  return (
                    <span key={offer.id} className="office__offer">
                      {offerClub !== undefined && <Crest club={offerClub} size={32} />}
                      <span className="office__offerText">
                        <b>{offerClub?.name ?? '—'}</b>
                        <span className="mut">
                          {dataName('division', offerDivision.id, offerDivision.name)} ·{' '}
                          {objectiveText(offer.targetPlace, offerDivision)}
                        </span>
                      </span>
                      <span className="chip-actions">
                        <button type="button" className="chip" onClick={() => game.takeJob(offer.id)}>
                          {t('career.accept')}
                        </button>
                        <button type="button" className="chip" data-tone="mut" onClick={() => game.declineJob(offer.id)}>
                          {t('career.decline')}
                        </button>
                      </span>
                    </span>
                  );
                })
              )}
            </span>
          </div>
          <div className="panel office__history">
            <span className="h">{t('office.history')}</span>
            {events.length === 0 ? (
              <p className="empty">{t('career.decisionsEmpty')}</p>
            ) : (
              <table className="hub-table">
                <caption className="sr-only">{t('career.decisions')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('career.col.season')}</th>
                    <th scope="col">{t('table.col.club')}</th>
                    <th scope="col">{t('career.col.decision')}</th>
                    <th scope="col">{t('career.col.trust')}</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.no} className="hub-row">
                      <td>{event.seasonNo}</td>
                      <td>
                        <ClubName club={clubs.find((item) => item.id === event.clubId)} short />
                      </td>
                      <td className={event.kind === 'fired' || event.kind === 'warned' ? 'bad' : undefined}>
                        {careerEventLabel(event.kind)}
                      </td>
                      <td>{event.trust}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- Финансы

type FinanceTab = 'overview' | 'log' | 'budget';

const STEPS = [500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000] as const;

function kindLabel(kind: FinanceKind): string {
  return t(`finance.kind.${kind}`);
}

export function FinancesScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season } = game;
  const club = season.world.clubs.find((one) => one.id === season.managedClubId) as Club;
  const summary = financeSummary(season);
  const [tab, setTab] = useState<FinanceTab>('overview');
  const [amount, setAmount] = useState<number>(5_000);
  const perGame = gateToBudget(club, divisionOf(season.world, club.id).tier);
  const income = summary.gate + summary.europe + summary.prize + summary.sales;
  const expenses = -(summary.purchases + summary.release);
  const profit = income - expenses;
  const toWage = () => game.rebalance(amount);
  const toTransfer = () => game.rebalance(-amount);

  useScreenActions(
    tab === 'budget'
      ? [
          padAction('X', 'finance:toTransfer', t('finance.toTransfer'), toTransfer, true, false),
          padAction('Y', 'finance:toWage', t('finance.toWage'), toWage, true, false),
        ]
      : [],
  );

  const flow = [
    { key: 'gate', title: t('finance.row.gate'), value: summary.gate, color: 'var(--color-accent)' },
    { key: 'sales', title: t('finance.row.sales'), value: summary.sales, color: 'var(--color-accent-2)' },
    { key: 'prize', title: t('finance.row.prize'), value: summary.prize, color: 'var(--color-draw)' },
    { key: 'europe', title: t('finance.row.europe'), value: summary.europe, color: '#c05cc4' },
    { key: 'purchases', title: t('finance.row.purchases'), value: summary.purchases, color: 'var(--color-loss)' },
    { key: 'release', title: t('finance.row.release'), value: summary.release, color: 'var(--color-loss)' },
    { key: 'rebalance', title: t('finance.row.rebalance'), value: summary.rebalance, color: 'var(--color-dim)' },
  ];
  const entries = season.finance.entries.map((entry, no) => ({ ...entry, no })).reverse();
  const budgets = (
    <div className="fin__budgets">
      <span className="panel fin__budget">
        <span className="mut">{t('finance.transferBudget')}</span>
        <b className="hx" data-testid="finance-transfer">
          {money(club.budget.transfer)}
        </b>
      </span>
      <span className="panel fin__budget">
        <span className="mut">{t('finance.wageRoom')}</span>
        <b className="hx" data-testid="finance-wage">
          {t('finance.perWeek', { amount: money(club.budget.wage) })}
        </b>
      </span>
      <span className="panel fin__budget">
        <span className="mut">{t('finance.payroll')}</span>
        <b className="hx">{t('finance.perWeek', { amount: money(summary.payroll) })}</b>
      </span>
    </div>
  );

  return (
    <div className="office">
      <ScreenHeader
        screen="finances"
        onSection={back(game)}
        tabs={[
          { id: 'overview', label: t('fin.tab.overview') },
          { id: 'log', label: t('fin.tab.log') },
          { id: 'budget', label: t('fin.tab.budget') },
        ]}
        tab={tab}
        onTab={(id) => setTab(id as FinanceTab)}
      />
      {tab === 'overview' && (
        <>
          <div className="fin__overview">
            <div className="fin__tiles">
              {([
                { key: 'profit', value: profit },
                { key: 'income', value: income },
                { key: 'expenses', value: -expenses },
              ] as const).map((tile) => (
                <span key={tile.key} className="panel fin__tile" data-tone={tile.value > 0 ? 'win' : tile.value < 0 ? 'loss' : undefined}>
                  <span className="fin__tileHead">
                    <span>{t(`fin.tile.${tile.key}`)}</span>
                    <span aria-hidden="true">{tile.value > 0 ? '▲' : tile.value < 0 ? '▼' : ''}</span>
                  </span>
                  <Signed amount={tile.value} />
                  <span className="mut">{t('fin.thisSeason')}</span>
                </span>
              ))}
            </div>
            <section className="panel fin__ring" aria-label={t('fin.byItem')}>
              <Donut size={190} parts={flow.slice(0, 4).map((row) => ({ value: row.value, color: row.color }))}>
                <span className="fin__ringText">
                  <span className="mut">{t('fin.tile.income')}</span>
                  <b className="hx">{money(income)}</b>
                </span>
              </Donut>
              <table className="hub-table fin__legend">
                <caption className="sr-only">{t('finance.flow')}</caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t('finance.item')}</th>
                    <th scope="col">{t('fin.share')}</th>
                    <th scope="col">{t('finance.season')}</th>
                  </tr>
                </thead>
                <tbody>
                  {flow.map((row) => (
                    <tr key={row.key} className="hub-row">
                      <td>
                        <span className="fin__dot" style={{ background: row.color }} aria-hidden="true" />
                        {row.title}
                      </td>
                      <td className="mut">
                        {row.value > 0 && income > 0 ? t('transfers.pct', { pct: Math.round((row.value * 100) / income) }) : ''}
                      </td>
                      <td>
                        <Signed amount={row.value} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
          {budgets}
          <p className="dim">{t('fin.perHomeGame', { amount: money(perGame) })}</p>
        </>
      )}
      {tab === 'log' && (
        <section className="panel fin__log" aria-label={t('fin.tab.log')}>
          {entries.length === 0 ? (
            <p className="empty">{t('finance.recentEmpty')}</p>
          ) : (
            <table className="hub-table">
              <caption className="sr-only">{t('finance.recent')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('finance.date')}</th>
                  <th scope="col">{t('finance.item')}</th>
                  <th scope="col">{t('finance.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.no} className="hub-row">
                    <td className="mut">{dayMonth(entry.day)}</td>
                    <td>{kindLabel(entry.kind)}</td>
                    <td>
                      <Signed amount={entry.amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      {tab === 'budget' && (
        <section className="panel fin__rebalance" aria-label={t('finance.rebalanceTitle')}>
          <span className="h">{t('finance.rebalanceTitle')}</span>
          <p className="mut">{t('fin.rate', { wage: money(1_000), transfer: money(1_000 * WAGE_TO_TRANSFER) })}</p>
          {budgets}
          <ValueRow
            label={t('fin.amount')}
            note={t('fin.amountNote', { transfer: money(amount * WAGE_TO_TRANSFER) })}
            value={t('finance.perWeek', { amount: money(amount) })}
            onPrev={() => setAmount(stepWithin(STEPS, amount as (typeof STEPS)[number], -1))}
            onNext={() => setAmount(stepWithin(STEPS, amount as (typeof STEPS)[number], 1))}
          />
          <div className="pills">
            <Pill pad="X" alt onClick={toTransfer}>
              {t('finance.toTransfer')}
            </Pill>
            <Pill pad="Y" onClick={toWage}>
              {t('finance.toWage')}
            </Pill>
          </div>
          <p className="dim" data-testid="finance-note" role="status">
            {game.financeNote === '' ? t('finance.rebalanceNote') : game.financeNote}
          </p>
        </section>
      )}
    </div>
  );
}
