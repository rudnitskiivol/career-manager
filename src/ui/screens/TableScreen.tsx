/** Таблица лиги: одна строка на клуб, выбранный клуб подсвечен, ниже бомбардиры. */
import type { PlayerSeasonStats, TableRow } from '@core/index';
import { managedDivision, seasonRoundCount, seasonTable, topScorers } from '@core/index';
import type { Column } from '../components/index.tsx';
import { DataTable, ScreenHeader, Section } from '../components/index.tsx';
import { playerNameMap, signed } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';

const SCORERS_LIMIT = 10;

export function TableScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const players = playerNameMap(season.world.clubs);
  const rows = seasonTable(season);
  const scorers = topScorers(season.playerStats, SCORERS_LIMIT);

  const columns: readonly Column<TableRow>[] = [
    { key: 'pos', title: '#', render: (_row, index) => index + 1 },
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (row) => <ClubName club={clubs.get(row.clubId)} />,
    },
    { key: 'played', title: 'И', render: (row) => row.played },
    { key: 'won', title: 'В', render: (row) => row.won },
    { key: 'drawn', title: 'Н', render: (row) => row.drawn },
    { key: 'lost', title: 'П', render: (row) => row.lost },
    { key: 'goals', title: 'Мячи', render: (row) => `${row.goalsFor}:${row.goalsAgainst}` },
    { key: 'diff', title: '±', render: (row) => signed(row.goalDifference) },
    { key: 'points', title: 'О', render: (row) => row.points },
  ];

  const scorerColumns: readonly Column<PlayerSeasonStats>[] = [
    { key: 'pos', title: '#', render: (_row, index) => index + 1 },
    {
      key: 'player',
      title: 'Игрок',
      text: true,
      render: (row) => players.get(row.playerId) ?? row.playerId,
    },
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (row) => <ClubName club={clubs.get(row.clubId)} short />,
    },
    { key: 'matches', title: 'И', render: (row) => row.matches },
    { key: 'goals', title: 'Голы', render: (row) => row.goals },
    { key: 'assists', title: 'Пас', render: (row) => row.assists },
    { key: 'shots', title: 'Удары', render: (row) => row.shots },
  ];

  return (
    <>
      <ScreenHeader
        title="Таблица"
        note={`${managedDivision(season).name} · сыграно туров: ${season.nextRound - 1} из ${seasonRoundCount(season)}`}
      />
      <DataTable
        caption="Таблица лиги"
        columns={columns}
        items={rows}
        rowKey={(row) => row.clubId}
        highlight={(row) => row.clubId === clubId}
      />
      <Section title="Бомбардиры">
        <DataTable
          caption="Лучшие бомбардиры лиги"
          columns={scorerColumns}
          items={scorers}
          rowKey={(row) => row.playerId}
          highlight={(row) => row.clubId === clubId}
          emptyNote="Голов пока нет"
        />
      </Section>
    </>
  );
}
