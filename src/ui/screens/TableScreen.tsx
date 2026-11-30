/**
 * Таблицы: турнир (страна, еврокубок или рейтинг стран), в стране — дивизион
 * с зонами повышения, плей-офф и вылета, выбранный клуб подсвечен. Ниже —
 * плей-офф дивизиона, если он уже начался, и бомбардиры своего дивизиона:
 * чужие матчи считаются быстро и статистики игроков не дают.
 */
import { useState } from 'react';
import type { Fixture, PlayerSeasonStats, TableRow } from '@core/index';
import {
  countryOf,
  divisionTable,
  europeCups,
  knockoutWinner,
  managedDivision,
  playoffCompetitionId,
  roundCount,
  topScorers,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { DataTable, ScreenHeader, Section } from '../components/index.tsx';
import { playerNameMap, score, signed } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';
import { ChoiceTabs, DivisionTabs } from '../components/DivisionTabs.tsx';
import { CoefficientsView, EuroCupView } from '../components/EuroCup.tsx';
import { euroNames } from '../europe.ts';
import { playedRounds, playoffStage, tableZone, zoneLabel } from '../competitions.ts';
import { dataName, t } from '../i18n/index.ts';

const SCORERS_LIMIT = 10;

const COEFFICIENTS = 'coefficients';

export function TableScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const names = euroNames(game.dataset);
  const ownCountry = countryOf(season.world, clubId);
  const cups = europeCups(season.europe);
  // Турниры: страны мира, еврокубки сезона и рейтинг стран, если еврокубки есть.
  const tournaments = [
    ...(season.world.countries.length > 1
      ? season.world.countries.map((one) => ({ id: one.id, name: dataName('country', one.id, one.name) }))
      : []),
    ...cups.map((cup) => ({ id: cup.id, name: cup.id === season.europe?.main?.id ? names.main : names.second })),
    ...(season.europe === undefined ? [] : [{ id: COEFFICIENTS, name: t('table.ranking') }]),
  ];
  const [tournament, setTournament] = useState(ownCountry.id);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const chooseTournament = (id: string) => {
    setTournament(id);
    setChosen(undefined);
  };
  const euroCup = cups.find((cup) => cup.id === tournament);
  const tabs = <ChoiceTabs label={t('table.tournaments')} items={tournaments} value={tournament} onChange={chooseTournament} />;
  if (euroCup !== undefined) {
    const name = euroCup.id === season.europe?.main?.id ? names.main : names.second;
    return (
      <>
        <ScreenHeader title={t('table.title')} note={t('table.euroNote', { name, count: euroCup.entrants.length })} />
        {tabs}
        <EuroCupView cup={euroCup} clubs={season.world.clubs} clubId={clubId} />
      </>
    );
  }
  if (tournament === COEFFICIENTS && season.europe !== undefined) {
    return (
      <>
        <ScreenHeader title={t('table.title')} note={t('table.rankingNote', { season: season.seasonNo })} />
        {tabs}
        <CoefficientsView world={season.world} europe={season.europe} names={names} clubId={clubId} />
      </>
    );
  }
  const own = managedDivision(season);
  // Клуб мог сменить дивизион или страну в межсезонье: тогда выбор возвращается к своим.
  const country = season.world.countries.find((item) => item.id === tournament) ?? ownCountry;
  const divisions = country.divisions;
  const division =
    divisions.find((item) => item.id === chosen) ?? (country.id === ownCountry.id ? own : (divisions[0] ?? own));
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const players = playerNameMap(season.world.clubs);
  const rows = divisionTable(season.world, season.fixtures, division);
  const ownClubs = new Set(own.clubIds);
  const scorers = topScorers(
    season.playerStats.filter((row) => ownClubs.has(row.clubId)),
    SCORERS_LIMIT,
  );
  const playoffId = playoffCompetitionId(division.id);
  const playoff = season.fixtures.filter((fixture) => fixture.competitionId === playoffId);
  const zones = (['promote', 'playoff', 'relegate'] as const).filter((zone) =>
    rows.some((_row, index) => tableZone(division, index + 1) === zone),
  );

  const columns: readonly Column<TableRow>[] = [
    {
      key: 'pos',
      title: t('table.col.pos'),
      render: (_row, index) => {
        const zone = tableZone(division, index + 1);
        return (
          <span className="table-zone" data-zone={zone} title={zone === 'none' ? undefined : zoneLabel(zone)}>
            {index + 1}
          </span>
        );
      },
    },
    {
      key: 'club',
      title: t('table.col.club'),
      text: true,
      render: (row) => <ClubName club={clubs.get(row.clubId)} />,
    },
    { key: 'played', title: t('table.col.played'), render: (row) => row.played },
    { key: 'won', title: t('table.col.won'), render: (row) => row.won },
    { key: 'drawn', title: t('table.col.drawn'), render: (row) => row.drawn },
    { key: 'lost', title: t('table.col.lost'), render: (row) => row.lost },
    { key: 'goals', title: t('table.col.goals'), render: (row) => `${row.goalsFor}:${row.goalsAgainst}` },
    { key: 'diff', title: t('table.col.diff'), render: (row) => signed(row.goalDifference) },
    { key: 'points', title: t('table.col.points'), render: (row) => row.points },
  ];

  const playoffColumns: readonly Column<Fixture>[] = [
    { key: 'stage', title: t('table.stage'), text: true, render: (item) => playoffStage(item.round) },
    { key: 'home', title: t('table.col.home'), text: true, render: (item) => <ClubName club={clubs.get(item.homeId)} short /> },
    {
      key: 'score',
      title: t('table.col.score'),
      render: (item) =>
        `${score(item.result)}${
          item.penalties === undefined
            ? ''
            : t('table.penalties', { home: String(item.penalties.home), away: String(item.penalties.away) })
        }`,
    },
    { key: 'away', title: t('table.col.away'), text: true, render: (item) => <ClubName club={clubs.get(item.awayId)} short /> },
    {
      key: 'winner',
      title: t('table.through'),
      text: true,
      render: (item) => {
        const winner = knockoutWinner(item);
        return winner === undefined ? '—' : <ClubName club={clubs.get(winner)} short />;
      },
    },
  ];

  const scorerColumns: readonly Column<PlayerSeasonStats>[] = [
    { key: 'pos', title: t('table.col.pos'), render: (_row, index) => index + 1 },
    {
      key: 'player',
      title: t('table.col.player'),
      text: true,
      render: (row) => players.get(row.playerId) ?? row.playerId,
    },
    {
      key: 'club',
      title: t('table.col.club'),
      text: true,
      render: (row) => <ClubName club={clubs.get(row.clubId)} short />,
    },
    { key: 'matches', title: t('table.col.played'), render: (row) => row.matches },
    { key: 'goals', title: t('table.goals'), render: (row) => row.goals },
    { key: 'assists', title: t('table.assists'), render: (row) => row.assists },
    { key: 'shots', title: t('table.shots'), render: (row) => row.shots },
  ];

  return (
    <>
      <ScreenHeader
        title={t('table.title')}
        note={t('table.note', {
          division: dataName('division', division.id, division.name),
          played: playedRounds(season, division),
          total: roundCount(division.clubIds.length),
        })}
      />
      {tabs}
      <DivisionTabs divisions={divisions} value={division.id} onChange={setChosen} />
      <DataTable
        caption={t('table.caption')}
        columns={columns}
        items={rows}
        rowKey={(row) => row.clubId}
        highlight={(row) => row.clubId === clubId}
      />
      {zones.length > 0 && (
        <ul className="table-zones" aria-label={t('table.zones')}>
          {zones.map((zone) => (
            <li key={zone}>
              <span className="table-zone" data-zone={zone} /> {zoneLabel(zone)}
            </li>
          ))}
        </ul>
      )}
      {playoff.length > 0 && (
        <Section title={t('table.playoff')}>
          <DataTable
            caption={t('table.playoffCaption')}
            columns={playoffColumns}
            items={playoff}
            rowKey={(item) => item.id}
            highlight={(item) => item.homeId === clubId || item.awayId === clubId}
          />
        </Section>
      )}
      {division.id === own.id && (
        <Section title={t('table.scorers')}>
          <DataTable
            caption={t('table.scorersCaption')}
            columns={scorerColumns}
            items={scorers}
            rowKey={(row) => row.playerId}
            highlight={(row) => row.clubId === clubId}
            emptyNote={t('table.noGoals')}
          />
        </Section>
      )}
    </>
  );
}
