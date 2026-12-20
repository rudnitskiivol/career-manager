/**
 * Итоги сезона: место и чемпион текущего, переходы между дивизионами
 * прошлого межсезонья, развитие игроков и история карьеры. Кубки — в «Турнирах».
 */
import type { Club, Departure, DivisionMove, GrowthEntry, SeasonSummary } from '@core/index';
import {
  allDivisions,
  isSeasonFinished,
  managedDivision,
  seasonRoundCount,
  seasonTable,
  tablePosition,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, DataTable, Section, Stat, Tile } from '../components/index.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { padAction } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import {
  departureLabel,
  divisionMoveLabel,
  divisionMoveTone,
  place,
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
  const finished = isSeasonFinished(season);
  const last = season.history[season.history.length - 1];
  // Ушедшие показываются по последнему межсезонью: в текущем сезоне их ещё нет.
  const departures = last?.departures ?? [];
  // Итоги задач совета по сезонам — из той же истории карьеры, что вердикты и письма.
  const verdicts = season.career.events
    .map((event) => event.kind)
    .filter((kind) => kind === 'objective-met' || kind === 'objective-failed');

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
    // Ушедшие — из своего клуба: число по всему миру ничего не говорит о карьере.
    {
      key: 'left',
      title: t('season.leftClub'),
      render: (row) => row.departures.filter((one) => one.clubId === row.managedClubId).length,
    },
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

  const canStart = finished && season.career.employed;
  useScreenActions([padAction('Y', 'season:new', t('season.start'), game.newSeason, canStart, false)]);

  return (
    <div className="office">
      <ScreenHeader
        screen="summary"
        onSection={() => game.openScreen('office')}
        right={
          <span className="mut">
            {finished
              ? t('season.note.finished', { club: club.name, season: season.seasonNo })
              : t('season.note.round', {
                  club: club.name,
                  season: season.seasonNo,
                  round: season.nextRound,
                  rounds: seasonRoundCount(season),
                })}
          </span>
        }
      />
      <div className="pills">
        <Pill pad="Y" onClick={game.newSeason} disabled={!canStart}>
          {t('season.start')}
        </Pill>
      </div>

      <p className="screen-header__note" data-testid="season-note">
        {finished ? t('season.offseason') : t('season.offseasonLater')}
      </p>

      <div className="grid">
        <Tile title={t('season.current')}>
          <Stat
            big
            label={t('season.place')}
            // До первого тура места нет: таблица из нулей — это алфавит, а не положение.
            value={season.nextRound === 1 ? '—' : place(tablePosition(table, clubId), division.clubIds.length)}
          />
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
          <Stat
            label={t('season.objectivesMet')}
            value={t('season.objectivesMetValue', { met: verdicts.filter((kind) => kind === 'objective-met').length, total: verdicts.length })}
          />
          <Stat
            label={t('season.departedClub')}
            value={departures.filter((one) => one.clubId === last?.managedClubId).length}
          />
        </Tile>
      </div>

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
          emptyNote={finished ? t('season.historyFirst') : t('season.historyEmpty')}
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
    </div>
  );
}

