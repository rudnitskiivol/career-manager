/** Состав: только чтение. Перестановки и тактика появятся в итерации 6. */
import type { Club, Player } from '@core/index';
import { selectLineup, squadStrength } from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, DataTable, ScreenHeader } from '../components/index.tsx';
import { money, positionLabel, signed } from '../format.ts';
import type { GameApi } from '../state/game.ts';

export function SquadScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.league.clubs.find((item) => item.id === game.clubId) as Club;
  const lineup = new Set(selectLineup(club).map((player) => player.id));
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const stats = new Map(game.season.playerStats.map((row) => [row.playerId, row]));

  const columns: readonly Column<Player>[] = [
    {
      key: 'slot',
      title: 'Основа',
      render: (player) => (lineup.has(player.id) ? <Badge tone="win">да</Badge> : ''),
    },
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    { key: 'name', title: 'Игрок', text: true, render: (player) => player.name },
    { key: 'age', title: 'Возраст', render: (player) => player.age },
    { key: 'overall', title: 'OVR', render: (player) => player.overall },
    { key: 'potential', title: 'Потенциал', render: (player) => player.potential },
    { key: 'form', title: 'Форма', render: (player) => signed(player.form) },
    { key: 'fitness', title: 'Готовность', render: (player) => `${player.fitness}%` },
    { key: 'matches', title: 'Матчи', render: (player) => stats.get(player.id)?.matches ?? 0 },
    { key: 'goals', title: 'Голы', render: (player) => stats.get(player.id)?.goals ?? 0 },
    { key: 'assists', title: 'Пас', render: (player) => stats.get(player.id)?.assists ?? 0 },
    { key: 'value', title: 'Стоимость', render: (player) => money(player.value) },
    { key: 'wage', title: 'Зарплата', render: (player) => `${money(player.contract.wage)} / нед.` },
  ];

  return (
    <>
      <ScreenHeader
        title="Состав"
        note={`${club.name} · игроков ${club.squad.length} · сила состава ${squadStrength(club)}`}
      />
      <DataTable
        caption={`Состав клуба ${club.name}`}
        columns={columns}
        items={players}
        rowKey={(player) => player.id}
        highlight={(player) => lineup.has(player.id)}
      />
    </>
  );
}
