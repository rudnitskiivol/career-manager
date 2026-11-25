/**
 * Сезон: итоги текущего, оба кубка, переходы между дивизионами прошлого
 * межсезонья и история карьеры.
 */
import type { Club, CupState, CupTie, Departure, DivisionMove, GrowthEntry, SeasonSummary } from '@core/index';
import {
  allDivisions,
  clubCup,
  cupRounds,
  isSeasonFinished,
  managedDivision,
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
import {
  cupRoundLabel,
  dayMonth,
  departureLabel,
  divisionMoveLabel,
  divisionMoveTone,
  place,
  score,
  signed,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';

export function SeasonScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const byId = new Map(clubs.map((item) => [item.id, item]));
  const table = seasonTable(season);
  const champion = table[0];
  const division = managedDivision(season);
  const divisionNames = new Map(allDivisions(season.world).map((item) => [item.id, item.name]));
  const cups = [clubCup(season, 'cup'), clubCup(season, 'league-cup')].filter(
    (cup): cup is CupState => cup !== undefined && cup.ties.length > 0,
  );
  const finished = isSeasonFinished(season);
  const last = season.history[season.history.length - 1];
  // Ушедшие показываются по последнему межсезонью: в текущем сезоне их ещё нет.
  const departures = last?.departures ?? [];

  const cupColumns = (cup: CupState): readonly Column<CupTie>[] => [
    {
      key: 'round',
      title: 'Раунд',
      text: true,
      render: (tie) => cupRoundLabel(tie.round, cupRounds(cup.entrants)),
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

  const growthColumns: readonly Column<GrowthEntry>[] = [
    { key: 'name', title: 'Игрок', text: true, render: (row) => row.playerName },
    { key: 'age', title: 'Возраст', render: (row) => row.age },
    { key: 'before', title: 'Было', render: (row) => row.before },
    { key: 'after', title: 'Стало', render: (row) => row.after },
    {
      key: 'delta',
      title: 'Изменение',
      render: (row) => (
        <Badge tone={row.after > row.before ? 'win' : row.after < row.before ? 'loss' : 'draw'}>
          {signed(row.after - row.before)}
        </Badge>
      ),
    },
  ];

  const historyColumns: readonly Column<SeasonSummary>[] = [
    { key: 'season', title: 'Сезон', render: (row) => row.seasonNo },
    {
      key: 'champion',
      title: 'Первое место',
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
      render: (row) => row.managedPlace,
    },
    {
      key: 'move',
      title: 'Дивизион',
      text: true,
      render: (row) => {
        const move = row.moves.find((one) => one.clubId === row.managedClubId);
        return move === undefined ? '—' : <Badge tone={divisionMoveTone(move.kind)}>{divisionMoveLabel(move.kind)}</Badge>;
      },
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

  const moveColumns: readonly Column<DivisionMove>[] = [
    { key: 'club', title: 'Клуб', text: true, render: (row) => <ClubName club={byId.get(row.clubId)} /> },
    { key: 'from', title: 'Откуда', text: true, render: (row) => divisionNames.get(row.fromDivisionId) ?? row.fromDivisionId },
    { key: 'to', title: 'Куда', text: true, render: (row) => divisionNames.get(row.toDivisionId) ?? row.toDivisionId },
    {
      key: 'kind',
      title: 'Как',
      text: true,
      render: (row) => <Badge tone={divisionMoveTone(row.kind)}>{divisionMoveLabel(row.kind)}</Badge>,
    },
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
          <Stat big label="Место" value={place(tablePosition(table, clubId), division.clubIds.length)} />
          <Stat
            label={division.tier === 1 ? 'Чемпион' : 'Победитель дивизиона'}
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

      {cups.map((cup) => (
        <Section key={cup.kind} title={cup.kind === 'cup' ? 'Кубок' : 'Кубок лиги'}>
          <DataTable
            caption={cup.kind === 'cup' ? 'Матчи кубка' : 'Матчи кубка лиги'}
            columns={cupColumns(cup)}
            items={visibleTies(cup, clubId)}
            emptyNote="Своих матчей пока нет, остальные пары видны с 1/4 финала"
            rowKey={(tie) => tie.id}
            highlight={(tie) => tie.homeId === clubId || tie.awayId === clubId}
          />
        </Section>
      ))}

      {last !== undefined && last.moves.length > 0 && (
        <Section title={`Переходы между дивизионами после сезона ${last.seasonNo}`}>
          <DataTable
            caption="Переходы между дивизионами"
            columns={moveColumns}
            items={last.moves}
            rowKey={(row) => row.clubId}
            highlight={(row) => row.clubId === last.managedClubId}
          />
        </Section>
      )}

      {last?.growth !== undefined && last.growth.length > 0 && (
        <Section title={`Развитие состава после сезона ${last.seasonNo}`}>
          <DataTable
            caption="Развитие за межсезонье"
            columns={growthColumns}
            items={last.growth}
            rowKey={(row) => row.playerId}
            highlight={(row) => row.after !== row.before}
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

/** Раунд, с которого кубок показывается целиком: 1/4 финала. */
const ROUNDS_SHOWN = 3;

/**
 * Пары кубка новыми сверху: свои — все, чужие — с 1/4 финала. Ранние раунды
 * кубка страны — десятки пар, они заслоняли бы экран.
 */
function visibleTies(cup: CupState, clubId: string): CupTie[] {
  const rounds = cupRounds(cup.entrants);
  return cup.ties
    .filter((tie) => tie.homeId === clubId || tie.awayId === clubId || rounds - tie.round < ROUNDS_SHOWN)
    .reverse();
}
