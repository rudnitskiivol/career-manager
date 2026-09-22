/** Тренировки: акцент клуба, а также травмы и дисквалификации состава. */
import type { Club, Player, TrainingFocusId } from '@core/index';
import { TRAINING_FOCUS_IDS } from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, DataTable, ScreenHeader, Section, Tile } from '../components/index.tsx';
import { positionLabel, trainingFocusLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';

function statusOf(player: Player): React.JSX.Element {
  if (player.injuryDaysLeft > 0) {
    return <Badge tone="loss">травма, {player.injuryDaysLeft} дн.</Badge>;
  }
  if (player.suspendedMatches > 0) {
    return <Badge tone="loss">дисквалиф., {player.suspendedMatches} тур.</Badge>;
  }
  return <Badge tone="win">доступен</Badge>;
}

export function TrainingScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.league.clubs.find((item) => item.id === game.clubId) as Club;
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const unavailable = players.filter(
    (player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0,
  );

  const columns: readonly Column<Player>[] = [
    { key: 'pos', title: 'Поз.', render: (player) => positionLabel(player.position) },
    { key: 'name', title: 'Игрок', text: true, render: (player) => player.name },
    { key: 'overall', title: 'OVR', render: (player) => player.overall },
    { key: 'status', title: 'Статус', text: true, render: (player) => statusOf(player) },
    { key: 'yellow', title: 'Жёлтые', render: (player) => player.yellowCards },
  ];

  return (
    <>
      <ScreenHeader
        title="Тренировки"
        note={`${club.name} · акцент: ${trainingFocusLabel(club.trainingFocus)} · недоступно игроков: ${unavailable.length}`}
      />

      <div className="grid">
        <Tile title="Акцент тренировок">
          <label className="field">
            <span className="field__label">Фокус клуба</span>
            <select
              className="field__control"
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
        </Tile>
      </div>

      <Section title="Состояние состава">
        <DataTable
          caption={`Травмы и дисциплина клуба ${club.name}`}
          columns={columns}
          items={players}
          rowKey={(player) => player.id}
          highlight={(player) => player.injuryDaysLeft > 0 || player.suspendedMatches > 0}
        />
      </Section>
    </>
  );
}
