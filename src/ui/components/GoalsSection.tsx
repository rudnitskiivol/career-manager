/**
 * Подписи дополнительных задач совета и их прогресса: кубок, молодёжь,
 * финансы, бренд. Прогресс считает ядро (`season/goals.ts`).
 */
import type { GoalProgress, SeasonState } from '@core/index';
import { clubCup, cupRounds, GOAL_YOUTH_AGE } from '@core/index';
import { cupRoundLabel, money } from '../format.ts';
import { Flag, useFlag } from './Identity.tsx';
import { i18n, t } from '../i18n/index.ts';

function Nation({ nationality }: { readonly nationality: string }): React.JSX.Element {
  const flag = useFlag(nationality);
  return (
    <span className="player-name">
      <Flag nationality={nationality} />
      <span>{flag.name}</span>
    </span>
  );
}

export function goalText(season: SeasonState, row: GoalProgress): React.ReactNode {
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

export function progressText(season: SeasonState, row: GoalProgress): string {
  switch (row.goal.kind) {
    case 'cup': {
      const cup = clubCup(season, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      return row.current === 0
        ? t('career.progress.notPlayed')
        : t(row.failed === true ? 'career.progress.cupOut' : 'career.progress.cup', { stage: cupRoundLabel(row.current, rounds) });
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
