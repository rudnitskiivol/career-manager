/**
 * Дополнительные задачи совета с прогрессом: кубок, молодёжь, финансы,
 * бренд. Прогресс считает ядро (`season/goals.ts`), здесь только подписи.
 */
import type { GoalImportance, GoalProgress, SeasonState } from '@core/index';
import { clubCup, cupRounds, GOAL_TRUST, GOAL_YOUTH_AGE, goalsProgress } from '@core/index';
import { cupRoundLabel, money } from '../format.ts';
import type { Column } from './index.tsx';
import { Badge, DataTable, Section } from './index.tsx';
import { Flag, useFlag } from './Identity.tsx';
import { i18n, t } from '../i18n/index.ts';

function importanceLabel(importance: GoalImportance): string {
  return t(`career.importance.${importance}`);
}

function Nation({ nationality }: { readonly nationality: string }): React.JSX.Element {
  const flag = useFlag(nationality);
  return (
    <span className="player-name">
      <Flag nationality={nationality} />
      <span>{flag.name}</span>
    </span>
  );
}

function goalText(season: SeasonState, row: GoalProgress): React.ReactNode {
  const { goal } = row;
  switch (goal.kind) {
    case 'cup': {
      const cup = clubCup(season, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      return t('career.goal.cup', { stage: cupRoundLabel(row.required, rounds) });
    }
    case 'youth':
      return t('career.goal.youth', { target: goal.target, age: GOAL_YOUTH_AGE });
    case 'sales':
      return t('career.goal.sales', { amount: money(goal.target) });
    case 'wages':
      return t('career.goal.wages', { amount: money(goal.target) });
    case 'brand':
      return <span>{i18n().rich('career.goal.brand', { nation: <Nation nationality={goal.nation ?? ''} /> })}</span>;
  }
}

function progressText(season: SeasonState, row: GoalProgress): string {
  switch (row.goal.kind) {
    case 'cup': {
      const cup = clubCup(season, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      return row.current === 0
        ? t('career.progress.notPlayed')
        : t('career.progress.cup', { stage: cupRoundLabel(row.current, rounds) });
    }
    case 'youth':
      return t('career.progress.of', { current: row.current, required: row.required });
    case 'sales':
      return t('career.progress.of', { current: money(row.current), required: money(row.required) });
    case 'wages':
      return t('career.progress.weekly', { amount: money(row.current) });
    case 'brand':
      return row.current === 0
        ? t('career.progress.noneInSquad')
        : t('career.progress.inSquad', { count: row.current });
  }
}

export function GoalsSection({ season }: { readonly season: SeasonState }): React.JSX.Element {
  const rows = goalsProgress(season);
  const columns: readonly Column<GoalProgress & { readonly no: number }>[] = [
    {
      key: 'importance',
      title: t('career.goals.importance'),
      text: true,
      render: (row) => (
        <Badge tone={row.goal.importance === 'high' ? 'loss' : 'draw'}>
          {t('career.goals.importanceValue', {
            importance: importanceLabel(row.goal.importance),
            trust: GOAL_TRUST[row.goal.importance],
          })}
        </Badge>
      ),
    },
    { key: 'goal', title: t('career.goals.goal'), text: true, render: (row) => goalText(season, row) },
    { key: 'progress', title: t('career.goals.progress'), text: true, render: (row) => progressText(season, row) },
    {
      key: 'met',
      title: t('career.goals.met'),
      text: true,
      render: (row) => (
        <Badge tone={row.met ? 'win' : 'neutral'}>{row.met ? t('career.goals.yes') : t('career.goals.notYet')}</Badge>
      ),
    },
  ];
  return (
    <Section title={t('career.goals.title')}>
      <p className="screen-header__note">{t('career.goals.note')}</p>
      <DataTable
        caption={t('career.goals.title')}
        columns={columns}
        items={rows.map((row, no) => ({ ...row, no }))}
        rowKey={(row) => String(row.no)}
        emptyNote={t('career.goals.empty')}
      />
    </Section>
  );
}
