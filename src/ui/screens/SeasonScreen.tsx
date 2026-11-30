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
import { dataName, t } from '../i18n/index.ts';

export function SeasonScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const byId = new Map(clubs.map((item) => [item.id, item]));
  const table = seasonTable(season);
  const champion = table[0];
  const division = managedDivision(season);
  const divisionNames = new Map(
    allDivisions(season.world).map((item) => [item.id, dataName('division', item.id, item.name)]),
  );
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
      title: t('season.round'),
      text: true,
      render: (tie) => cupRoundLabel(tie.round, cupRounds(cup.entrants)),
    },
    { key: 'date', title: t('season.date'), text: true, render: (tie) => dayMonth(tie.date) },
    { key: 'home', title: t('table.col.home'), text: true, render: (tie) => <ClubName club={byId.get(tie.homeId)} short /> },
    {
      key: 'score',
      title: t('table.col.score'),
      render: (tie) =>
        `${score(tie.result)}${
          tie.penalties === undefined
            ? ''
            : t('table.penalties', { home: String(tie.penalties.home), away: String(tie.penalties.away) })
        }`,
    },
    { key: 'away', title: t('table.col.away'), text: true, render: (tie) => <ClubName club={byId.get(tie.awayId)} short /> },
  ];

  const growthColumns: readonly Column<GrowthEntry>[] = [
    { key: 'name', title: t('table.col.player'), text: true, render: (row) => row.playerName },
    { key: 'age', title: t('table.col.age'), render: (row) => row.age },
    { key: 'before', title: t('season.before'), render: (row) => row.before },
    { key: 'after', title: t('season.after'), render: (row) => row.after },
    {
      key: 'delta',
      title: t('season.delta'),
      render: (row) => (
        <Badge tone={row.after > row.before ? 'win' : row.after < row.before ? 'loss' : 'draw'}>
          {signed(row.after - row.before)}
        </Badge>
      ),
    },
  ];

  const historyColumns: readonly Column<SeasonSummary>[] = [
    { key: 'season', title: t('season.season'), render: (row) => row.seasonNo },
    {
      key: 'champion',
      title: t('season.first'),
      text: true,
      render: (row) => <ClubName club={byId.get(row.championClubId)} short />,
    },
    { key: 'points', title: t('season.points'), render: (row) => row.championPoints },
    {
      key: 'cup',
      title: t('season.cup'),
      text: true,
      render: (row) =>
        row.cupWinnerId === undefined ? '—' : <ClubName club={byId.get(row.cupWinnerId)} short />,
    },
    {
      key: 'place',
      title: t('season.ourPlace'),
      render: (row) => row.managedPlace,
    },
    {
      key: 'move',
      title: t('season.division'),
      text: true,
      render: (row) => {
        const move = row.moves.find((one) => one.clubId === row.managedClubId);
        return move === undefined ? '—' : <Badge tone={divisionMoveTone(move.kind)}>{divisionMoveLabel(move.kind)}</Badge>;
      },
    },
    {
      key: 'scorer',
      title: t('season.scorer'),
      text: true,
      render: (row) =>
        row.topScorer === undefined
          ? '—'
          : t('season.playerValue', { player: row.topScorer.playerName, value: row.topScorer.value }),
    },
    {
      key: 'best',
      title: t('season.best'),
      text: true,
      render: (row) =>
        row.bestPlayer === undefined
          ? '—'
          : t('season.playerValue', { player: row.bestPlayer.playerName, value: row.bestPlayer.value }),
    },
    { key: 'left', title: t('season.left'), render: (row) => row.departures.length },
    { key: 'came', title: t('season.came'), render: (row) => row.recruits },
  ];

  const moveColumns: readonly Column<DivisionMove>[] = [
    { key: 'club', title: t('table.col.club'), text: true, render: (row) => <ClubName club={byId.get(row.clubId)} /> },
    {
      key: 'from',
      title: t('season.from'),
      text: true,
      render: (row) => divisionNames.get(row.fromDivisionId) ?? row.fromDivisionId,
    },
    { key: 'to', title: t('season.to'), text: true, render: (row) => divisionNames.get(row.toDivisionId) ?? row.toDivisionId },
    {
      key: 'kind',
      title: t('season.how'),
      text: true,
      render: (row) => <Badge tone={divisionMoveTone(row.kind)}>{divisionMoveLabel(row.kind)}</Badge>,
    },
  ];

  const departureColumns: readonly Column<Departure>[] = [
    { key: 'name', title: t('table.col.player'), text: true, render: (row) => row.playerName },
    { key: 'club', title: t('table.col.club'), text: true, render: (row) => <ClubName club={byId.get(row.clubId)} short /> },
    { key: 'age', title: t('table.col.age'), render: (row) => row.age },
    {
      key: 'reason',
      title: t('season.reason'),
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
        title={t('season.title')}
        note={
          finished
            ? t('season.note.finished', { club: club.name, season: season.seasonNo })
            : t('season.note.round', {
                club: club.name,
                season: season.seasonNo,
                round: season.nextRound,
                rounds: seasonRoundCount(season),
              })
        }
        actions={
          <Button
            variant="primary"
            onClick={game.newSeason}
            disabled={!finished || !season.career.employed}
          >
            {t('season.start')}
          </Button>
        }
      />

      <p className="screen-header__note" data-testid="season-note">
        {finished ? t('season.offseason') : t('season.offseasonLater')}
      </p>

      <div className="grid">
        <Tile title={t('season.current')}>
          <Stat big label={t('season.place')} value={place(tablePosition(table, clubId), division.clubIds.length)} />
          <Stat
            label={division.tier === 1 ? t('season.champion') : t('season.divisionWinner')}
            value={
              champion === undefined || !finished ? '—' : <ClubName club={byId.get(champion.clubId)} />
            }
          />
          <Stat label={t('season.played')} value={season.nextRound - 1} />
        </Tile>

        <Tile title={t('season.career')}>
          <Stat big label={t('season.seasons')} value={season.history.length} />
          <Stat
            label={t('season.titles')}
            value={season.history.filter((row) => row.championClubId === clubId).length}
          />
          <Stat label={t('season.departed')} value={departures.length} />
          <Stat label={t('season.recruits')} value={last?.recruits ?? 0} />
        </Tile>
      </div>

      {cups.map((cup) => (
        <Section key={cup.kind} title={cup.kind === 'cup' ? t('season.cup') : t('season.leagueCup')}>
          <DataTable
            caption={cup.kind === 'cup' ? t('season.cupMatches') : t('season.leagueCupMatches')}
            columns={cupColumns(cup)}
            items={visibleTies(cup, clubId)}
            emptyNote={t('season.cupEmpty')}
            rowKey={(tie) => tie.id}
            highlight={(tie) => tie.homeId === clubId || tie.awayId === clubId}
          />
        </Section>
      ))}

      {last !== undefined && last.moves.length > 0 && (
        <Section title={t('season.moves', { season: last.seasonNo })}>
          <DataTable
            caption={t('season.movesCaption')}
            columns={moveColumns}
            items={last.moves}
            rowKey={(row) => row.clubId}
            highlight={(row) => row.clubId === last.managedClubId}
          />
        </Section>
      )}

      {last?.growth !== undefined && last.growth.length > 0 && (
        <Section title={t('season.growth', { season: last.seasonNo })}>
          <DataTable
            caption={t('season.growthCaption')}
            columns={growthColumns}
            items={last.growth}
            rowKey={(row) => row.playerId}
            highlight={(row) => row.after !== row.before}
          />
        </Section>
      )}

      <Section title={t('season.history')}>
        <DataTable
          caption={t('season.historyCaption')}
          columns={historyColumns}
          items={[...season.history].reverse()}
          rowKey={(row) => String(row.seasonNo)}
          emptyNote={t('season.historyEmpty')}
        />
      </Section>

      <Section title={t('season.departures')}>
        <DataTable
          caption={t('season.departuresCaption')}
          columns={departureColumns}
          items={departures}
          rowKey={(row) => row.playerId}
          emptyNote={t('season.departuresEmpty')}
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
