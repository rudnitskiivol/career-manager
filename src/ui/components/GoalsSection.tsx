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

const IMPORTANCE: Record<GoalImportance, string> = { high: 'высокая', medium: 'средняя' };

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
      return `Кубок страны: дойти до стадии «${cupRoundLabel(row.required, rounds)}»`;
    }
    case 'youth':
      return `Молодёжь: ${goal.target} матчей игроков до ${GOAL_YOUTH_AGE} лет`;
    case 'sales':
      return `Финансы: продать игроков на ${money(goal.target)}`;
    case 'wages':
      return `Финансы: фонд зарплат не выше ${money(goal.target)} в неделю`;
    case 'brand':
      return (
        <span>
          Бренд: игрок нации <Nation nationality={goal.nation ?? ''} /> в составе
        </span>
      );
  }
}

function progressText(season: SeasonState, row: GoalProgress): string {
  switch (row.goal.kind) {
    case 'cup': {
      const cup = clubCup(season, 'cup');
      const rounds = cup === undefined ? 0 : cupRounds(cup.entrants);
      return row.current === 0 ? 'ещё не играл' : `сейчас: ${cupRoundLabel(row.current, rounds)}`;
    }
    case 'youth':
      return `${row.current} из ${row.required}`;
    case 'sales':
      return `${money(row.current)} из ${money(row.required)}`;
    case 'wages':
      return `${money(row.current)} в неделю`;
    case 'brand':
      return row.current === 0 ? 'нет в составе' : `в составе: ${row.current}`;
  }
}

export function GoalsSection({ season }: { readonly season: SeasonState }): React.JSX.Element {
  const rows = goalsProgress(season);
  const columns: readonly Column<GoalProgress & { readonly no: number }>[] = [
    {
      key: 'importance',
      title: 'Важность',
      text: true,
      render: (row) => (
        <Badge tone={row.goal.importance === 'high' ? 'loss' : 'draw'}>
          {IMPORTANCE[row.goal.importance]} · ±{GOAL_TRUST[row.goal.importance]}
        </Badge>
      ),
    },
    { key: 'goal', title: 'Задача', text: true, render: (row) => goalText(season, row) },
    { key: 'progress', title: 'Прогресс', text: true, render: (row) => progressText(season, row) },
    {
      key: 'met',
      title: 'Выполняется',
      text: true,
      render: (row) => <Badge tone={row.met ? 'win' : 'neutral'}>{row.met ? 'да' : 'пока нет'}</Badge>,
    },
  ];
  return (
    <Section title="Задачи совета">
      <p className="screen-header__note">
        Кроме места в таблице совет оценит по итогам сезона эти задачи: выполненная прибавит доверия, проваленная отнимет.
      </p>
      <DataTable
        caption="Задачи совета"
        columns={columns}
        items={rows.map((row, no) => ({ ...row, no }))}
        rowKey={(row) => String(row.no)}
        emptyNote="Совет пока не ставил дополнительных задач"
      />
    </Section>
  );
}
