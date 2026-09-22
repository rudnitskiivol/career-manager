/** Таблица лиги: одна строка на клуб, выбранный клуб подсвечен. */
import type { TableRow } from '@core/index';
import { seasonRoundCount, seasonTable } from '@core/index';
import type { Column } from '../components/index.tsx';
import { DataTable, ScreenHeader } from '../components/index.tsx';
import { signed } from '../format.ts';
import type { GameApi } from '../state/game.ts';

export function TableScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const names = new Map(season.league.clubs.map((club) => [club.id, club.name]));
  const rows = seasonTable(season);

  const columns: readonly Column<TableRow>[] = [
    { key: 'pos', title: '#', render: (_row, index) => index + 1 },
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (row) => names.get(row.clubId) ?? row.clubId,
    },
    { key: 'played', title: 'И', render: (row) => row.played },
    { key: 'won', title: 'В', render: (row) => row.won },
    { key: 'drawn', title: 'Н', render: (row) => row.drawn },
    { key: 'lost', title: 'П', render: (row) => row.lost },
    { key: 'goals', title: 'Мячи', render: (row) => `${row.goalsFor}:${row.goalsAgainst}` },
    { key: 'diff', title: '±', render: (row) => signed(row.goalDifference) },
    { key: 'points', title: 'О', render: (row) => row.points },
  ];

  return (
    <>
      <ScreenHeader
        title="Таблица"
        note={`${season.league.name} · сыграно туров: ${season.nextRound - 1} из ${seasonRoundCount(season)}`}
      />
      <DataTable
        caption="Таблица лиги"
        columns={columns}
        items={rows}
        rowKey={(row) => row.clubId}
        highlight={(row) => row.clubId === clubId}
      />
    </>
  );
}
