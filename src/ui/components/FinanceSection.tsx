/**
 * Финансы клуба тренера: бюджеты, фонд зарплат, перенос между бюджетами и
 * движение денег за сезон. Правила — в ядре (`season/finance.ts`).
 */
import { useState } from 'react';
import type { Club, FinanceEntry, FinanceKind } from '@core/index';
import { divisionOf, financeSummary, gateToBudget, WAGE_TO_TRANSFER } from '@core/index';
import { dayMonth, money } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import type { Column } from './index.tsx';
import { Badge, Button, DataTable, Section, Stat, Tile } from './index.tsx';
import { t } from '../i18n/index.ts';

function kindLabel(kind: FinanceKind): string {
  return t(`finance.kind.${kind}`);
}

/** Сколько последних записей журнала видно. */
const RECENT = 12;

function signedMoney(amount: number): React.JSX.Element {
  // Знак отдельно: money() форматирует сокращения только для положительных сумм.
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return <Badge tone={amount > 0 ? 'win' : amount < 0 ? 'loss' : 'draw'}>{`${sign}${money(Math.abs(amount))}`}</Badge>;
}

export function FinanceSection({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season } = game;
  const club = season.world.clubs.find((one) => one.id === season.managedClubId) as Club;
  const summary = financeSummary(season);
  const [amount, setAmount] = useState(5_000);
  const perGame = gateToBudget(club, divisionOf(season.world, club.id).tier);

  const rows: readonly { key: string; title: string; value: number }[] = [
    { key: 'gate', title: t('finance.row.gate'), value: summary.gate },
    { key: 'europe', title: t('finance.row.europe'), value: summary.europe },
    { key: 'prize', title: t('finance.row.prize'), value: summary.prize },
    { key: 'sales', title: t('finance.row.sales'), value: summary.sales },
    { key: 'purchases', title: t('finance.row.purchases'), value: summary.purchases },
    { key: 'rebalance', title: t('finance.row.rebalance'), value: summary.rebalance },
  ];
  const totalColumns: readonly Column<(typeof rows)[number]>[] = [
    { key: 'title', title: t('finance.item'), text: true, render: (row) => row.title },
    { key: 'value', title: t('finance.season'), render: (row) => signedMoney(row.value) },
  ];
  const entryColumns: readonly Column<FinanceEntry & { readonly no: number }>[] = [
    { key: 'day', title: t('finance.date'), text: true, render: (entry) => dayMonth(entry.day) },
    { key: 'kind', title: t('finance.item'), text: true, render: (entry) => kindLabel(entry.kind) },
    { key: 'amount', title: t('finance.amount'), render: (entry) => signedMoney(entry.amount) },
  ];
  const recent = season.finance.entries
    .map((entry, no) => ({ ...entry, no }))
    .slice(-RECENT)
    .reverse();

  return (
    <Section title={t('finance.title')}>
      <div className="grid">
        <Tile title={t('finance.budgets')}>
          <Stat
            label={t('finance.transferBudget')}
            value={<span data-testid="finance-transfer">{money(club.budget.transfer)}</span>}
          />
          <Stat
            label={t('finance.wageRoom')}
            value={<span data-testid="finance-wage">{t('finance.perWeek', { amount: money(club.budget.wage) })}</span>}
          />
          <Stat label={t('finance.payroll')} value={t('finance.perWeek', { amount: money(summary.payroll) })} />
          <Stat label={t('finance.perHomeGame')} value={money(perGame)} />
        </Tile>
        <Tile title={t('finance.rebalanceTitle')}>
          <label className="field">
            <span className="field__label">
              {t('finance.rebalanceLabel', { wage: money(amount), transfer: money(amount * WAGE_TO_TRANSFER) })}
            </span>
            <input
              className="field__control"
              type="number"
              min={500}
              step={500}
              value={amount}
              onChange={(event) => setAmount(Math.max(Math.trunc(Number(event.target.value) || 0), 0))}
            />
          </label>
          <div className="screen-header__actions">
            <Button onClick={() => game.rebalance(amount)}>{t('finance.toWage')}</Button>
            <Button onClick={() => game.rebalance(-amount)}>{t('finance.toTransfer')}</Button>
          </div>
          <p className="screen-header__note" data-testid="finance-note">
            {game.financeNote === '' ? t('finance.rebalanceNote') : game.financeNote}
          </p>
        </Tile>
      </div>
      <DataTable caption={t('finance.flow')} columns={totalColumns} items={rows} rowKey={(row) => row.key} />
      <DataTable
        caption={t('finance.recent')}
        columns={entryColumns}
        items={recent}
        rowKey={(entry) => String(entry.no)}
        emptyNote={t('finance.recentEmpty')}
      />
    </Section>
  );
}
