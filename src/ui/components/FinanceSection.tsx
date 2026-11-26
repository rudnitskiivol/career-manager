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

const KIND_LABELS: Record<FinanceKind, string> = {
  gate: 'выручка матча',
  europe: 'еврокубки',
  prize: 'призовые за место',
  rebalance: 'перенос бюджета',
};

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
    { key: 'gate', title: 'Выручка матчей', value: summary.gate },
    { key: 'europe', title: 'Еврокубки', value: summary.europe },
    { key: 'prize', title: 'Призовые за прошлый сезон', value: summary.prize },
    { key: 'sales', title: 'Продажи игроков', value: summary.sales },
    { key: 'purchases', title: 'Покупки и подъёмные', value: summary.purchases },
    { key: 'rebalance', title: 'Переносы бюджета', value: summary.rebalance },
  ];
  const totalColumns: readonly Column<(typeof rows)[number]>[] = [
    { key: 'title', title: 'Статья', text: true, render: (row) => row.title },
    { key: 'value', title: 'За сезон', render: (row) => signedMoney(row.value) },
  ];
  const entryColumns: readonly Column<FinanceEntry & { readonly no: number }>[] = [
    { key: 'day', title: 'Дата', text: true, render: (entry) => dayMonth(entry.day) },
    { key: 'kind', title: 'Статья', text: true, render: (entry) => KIND_LABELS[entry.kind] },
    { key: 'amount', title: 'Сумма', render: (entry) => signedMoney(entry.amount) },
  ];
  const recent = season.finance.entries
    .map((entry, no) => ({ ...entry, no }))
    .slice(-RECENT)
    .reverse();

  return (
    <Section title="Финансы">
      <div className="grid">
        <Tile title="Бюджеты">
          <Stat label="Трансферный бюджет" value={<span data-testid="finance-transfer">{money(club.budget.transfer)}</span>} />
          <Stat label="Свободная ведомость" value={<span data-testid="finance-wage">{`${money(club.budget.wage)} / нед.`}</span>} />
          <Stat label="Фонд зарплат" value={`${money(summary.payroll)} / нед.`} />
          <Stat label="В бюджет с домашнего матча" value={money(perGame)} />
        </Tile>
        <Tile title="Перенос бюджета">
          <label className="field">
            <span className="field__label">Недельная ведомость: {money(amount)} = {money(amount * WAGE_TO_TRANSFER)} трансферного бюджета</span>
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
            <Button onClick={() => game.rebalance(amount)}>В ведомость</Button>
            <Button onClick={() => game.rebalance(-amount)}>В трансферы</Button>
          </div>
          <p className="screen-header__note" data-testid="finance-note">
            {game.financeNote === '' ? 'Перенос действует до конца сезона: летом совет пересчитывает оба бюджета' : game.financeNote}
          </p>
        </Tile>
      </div>
      <DataTable caption="Движение денег за сезон" columns={totalColumns} items={rows} rowKey={(row) => row.key} />
      <DataTable
        caption="Последние записи"
        columns={entryColumns}
        items={recent}
        rowKey={(entry) => String(entry.no)}
        emptyNote="Денег в этом сезоне ещё не приходило"
      />
    </Section>
  );
}
