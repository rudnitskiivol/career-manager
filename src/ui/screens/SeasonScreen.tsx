/** Сезон: итоги текущего, переход в межсезонье и история карьеры. */
import type { Club, CupTie, Departure, SeasonSummary } from '@core/index';
import {
  cupRounds,
  isSeasonFinished,
  seasonRoundCount,
  seasonTable,
  tablePosition,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import {
  Badge,
  Button,
  DataTable,
  ScreenHeader,
  Section,
  Stat,
  Tile,
} from '../components/index.tsx';
import { cupRoundLabel, dayMonth, departureLabel, place, score } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';

export function SeasonScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.league.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const byId = new Map(clubs.map((item) => [item.id, item]));
  const table = seasonTable(season);
  const champion = table[0];
  const finished = isSeasonFinished(season);
  const last = season.history[season.history.length - 1];
  // Ушедшие показываются по последнему межсезонью: в текущем сезоне их ещё нет.
  const departures = last?.departures ?? [];

  const cupColumns: readonly Column<CupTie>[] = [
    {
      key: 'round',
      title: 'Раунд',
      text: true,
      render: (tie) => cupRoundLabel(tie.round, cupRounds(clubs.length)),
    },
    { key: 'date', title: 'Дата', text: true, render: (tie) => dayMonth(tie.date) },
    { key: 'home', title: 'Хозяева', text: true, render: (tie) => <ClubName club={byId.get(tie.homeId)} short /> },
    {
      key: 'score',
      title: 'Счёт',
      render: (tie) =>
        `${score(tie.result)}${tie.penalties === undefined ? '' : ` (пен. ${tie.penalties.home}:${tie.penalties.away})`}`,
    },
    { key: 'away', title: 'Гости', text: true, render: (tie) => <ClubName club={byId.get(tie.awayId)} short /> },
  ];

  const historyColumns: readonly Column<SeasonSummary>[] = [
    { key: 'season', title: 'Сезон', render: (row) => row.seasonNo },
    {
      key: 'champion',
      title: 'Чемпион',
      text: true,
      render: (row) => <ClubName club={byId.get(row.championClubId)} short />,
    },
    { key: 'points', title: 'Очки', render: (row) => row.championPoints },
    {
      key: 'cup',
      title: 'Кубок',
      text: true,
      render: (row) =>
        row.cupWinnerId === undefined ? '—' : <ClubName club={byId.get(row.cupWinnerId)} short />,
    },
    {
      key: 'place',
      title: 'Наше место',
      render: (row) => place(row.managedPlace, clubs.length),
    },
    {
      key: 'scorer',
      title: 'Бомбардир',
      text: true,
      render: (row) =>
        row.topScorer === undefined ? '—' : `${row.topScorer.playerName} (${row.topScorer.value})`,
    },
    {
      key: 'best',
      title: 'Лучший игрок',
      text: true,
      render: (row) =>
        row.bestPlayer === undefined ? '—' : `${row.bestPlayer.playerName} (${row.bestPlayer.value})`,
    },
    { key: 'left', title: 'Ушли', render: (row) => row.departures.length },
    { key: 'came', title: 'Пришли', render: (row) => row.recruits },
  ];

  const departureColumns: readonly Column<Departure>[] = [
    { key: 'name', title: 'Игрок', text: true, render: (row) => row.playerName },
    { key: 'club', title: 'Клуб', text: true, render: (row) => <ClubName club={byId.get(row.clubId)} short /> },
    { key: 'age', title: 'Возраст', render: (row) => row.age },
    {
      key: 'reason',
      title: 'Причина',
      text: true,
      render: (row) => (
        <Badge tone={row.reason === 'retired' ? 'draw' : 'neutral'}>
          {departureLabel(row.reason)}
        </Badge>
      ),
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Сезон"
        note={`${club.name} · сезон ${season.seasonNo} · ${finished ? 'завершён' : `тур ${season.nextRound} из ${seasonRoundCount(season)}`}`}
        actions={
          <Button
            variant="primary"
            onClick={game.newSeason}
            disabled={!finished || !season.career.employed}
          >
            Начать новый сезон
          </Button>
        }
      />

      <p className="screen-header__note" data-testid="season-note">
        {finished
          ? 'Межсезонье: игроки развиваются, истёкшие контракты закрываются, приходит молодёжь'
          : 'Межсезонье наступает после последнего тура'}
      </p>

      <div className="grid">
        <Tile title="Текущий сезон">
          <Stat big label="Место" value={place(tablePosition(table, clubId), clubs.length)} />
          <Stat
            label="Чемпион"
            value={
              champion === undefined || !finished ? '—' : <ClubName club={byId.get(champion.clubId)} />
            }
          />
          <Stat label="Сыграно туров" value={season.nextRound - 1} />
        </Tile>

        <Tile title="Карьера">
          <Stat big label="Сезонов позади" value={season.history.length} />
          <Stat
            label="Титулы клуба"
            value={season.history.filter((row) => row.championClubId === clubId).length}
          />
          <Stat label="Ушли в прошлое межсезонье" value={departures.length} />
          <Stat label="Пришли из академий" value={last?.recruits ?? 0} />
        </Tile>
      </div>

      {season.cup.ties.length > 0 && (
        <Section title="Кубок">
          <DataTable
            caption="Матчи кубка"
            columns={cupColumns}
            items={[...season.cup.ties].reverse()}
            rowKey={(tie) => tie.id}
            highlight={(tie) => tie.homeId === clubId || tie.awayId === clubId}
          />
        </Section>
      )}

      <Section title="История карьеры">
        <DataTable
          caption="Итоги сезонов"
          columns={historyColumns}
          items={[...season.history].reverse()}
          rowKey={(row) => String(row.seasonNo)}
          emptyNote="Первый сезон ещё не завершён"
        />
      </Section>

      <Section title="Ушедшие игроки">
        <DataTable
          caption="Ушедшие игроки лиги"
          columns={departureColumns}
          items={departures}
          rowKey={(row) => row.playerId}
          emptyNote="Из лиги ещё никто не уходил"
        />
      </Section>
    </>
  );
}
