/**
 * «Таблица» и «Турниры» как Standings в FC. Таблица — страна и дивизион
 * чипами, строки с эмблемой, очками и формой из пяти последних матчей, зоны
 * цветом; подвкладка «Бомбардиры» — свой дивизион (чужие матчи считаются
 * быстро и статистики игроков не дают). Турниры — подвкладками: кубки
 * страны, еврокубки сезона и рейтинг стран.
 */
import { useState } from 'react';
import type { CupState, CupTie, Fixture, PlayerSeasonStats } from '@core/index';
import {
  clubCup,
  countryOf,
  cupRounds,
  divisionFixtures,
  divisionTable,
  europeCups,
  knockoutWinner,
  managedDivision,
  playoffCompetitionId,
  roundCount,
  topScorers,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { DataTable } from '../components/index.tsx';
import { ClubName, Crest } from '../components/Crest.tsx';
import { ChoiceTabs, DivisionTabs } from '../components/DivisionTabs.tsx';
import { CoefficientsView, EuroCupView } from '../components/EuroCup.tsx';
import { ScreenHeader } from '../components/Shell.tsx';
import { playedRounds, playoffStage, tableZone, zoneLabel } from '../competitions.ts';
import { euroNames } from '../europe.ts';
import { cupRoundLabel, dayMonth, outcomeFor, outcomeLabel, playerNameMap, score, signed } from '../format.ts';
import { dataName, t, useI18n } from '../i18n/index.ts';
import type { GameApi } from '../state/game.ts';

const SCORERS_LIMIT = 10;
const FORM_LENGTH = 5;
/** Чужие пары кубка видны с четвертьфинала: раньше их слишком много. */
const ROUNDS_SHOWN = 3;

type StandingsTab = 'table' | 'scorers';

function penaltiesText(item: Pick<Fixture, 'penalties'>): string {
  return item.penalties === undefined
    ? ''
    : t('table.penalties', { home: String(item.penalties.home), away: String(item.penalties.away) });
}

export function StandingsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const ownCountry = countryOf(season.world, clubId);
  const own = managedDivision(season);
  const [tab, setTab] = useState<StandingsTab>('table');
  const [countryId, setCountryId] = useState(ownCountry.id);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  // Клуб мог сменить дивизион или страну в межсезонье: тогда выбор возвращается к своим.
  const country = season.world.countries.find((item) => item.id === countryId) ?? ownCountry;
  const divisions = country.divisions;
  const division =
    divisions.find((item) => item.id === chosen) ?? (country.id === ownCountry.id ? own : (divisions[0] ?? own));
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const rows = divisionTable(season.world, season.fixtures, division);
  const played = divisionFixtures(season.fixtures, division)
    .filter((fixture) => fixture.result !== undefined)
    .sort((a, b) => b.date - a.date);
  const formOf = (id: string) =>
    played
      .filter((fixture) => fixture.homeId === id || fixture.awayId === id)
      .slice(0, FORM_LENGTH)
      .reverse()
      .map((fixture) => outcomeFor(fixture, id));
  const zones = (['promote', 'playoff', 'relegate'] as const).filter((zone) =>
    rows.some((_row, index) => tableZone(division, index + 1) === zone),
  );
  const playoffId = playoffCompetitionId(division.id);
  const playoff = season.fixtures.filter((fixture) => fixture.competitionId === playoffId);
  const ownClubs = new Set(own.clubIds);
  const players = playerNameMap(season.world.clubs);
  const scorers = topScorers(
    season.playerStats.filter((row) => ownClubs.has(row.clubId)),
    SCORERS_LIMIT,
  );

  const playoffColumns: readonly Column<Fixture>[] = [
    { key: 'stage', title: t('table.stage'), text: true, render: (item) => playoffStage(item.round) },
    { key: 'home', title: t('table.col.home'), text: true, render: (item) => <ClubName club={clubs.get(item.homeId)} short /> },
    { key: 'score', title: t('table.col.score'), render: (item) => `${score(item.result)}${penaltiesText(item)}` },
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
    { key: 'player', title: t('table.col.player'), text: true, render: (row) => players.get(row.playerId) ?? row.playerId },
    { key: 'club', title: t('table.col.club'), text: true, render: (row) => <ClubName club={clubs.get(row.clubId)} short /> },
    { key: 'matches', title: t('table.col.played'), render: (row) => row.matches },
    { key: 'goals', title: t('table.goals'), render: (row) => row.goals },
    { key: 'assists', title: t('table.assists'), render: (row) => row.assists },
    { key: 'shots', title: t('table.shots'), render: (row) => row.shots },
  ];

  return (
    <div className="office">
      <ScreenHeader
        screen="standings"
        onSection={() => game.openScreen('office')}
        tabs={[
          { id: 'table', label: t('table.tab.table') },
          { id: 'scorers', label: t('table.scorers') },
        ]}
        tab={tab}
        onTab={(id) => setTab(id as StandingsTab)}
        right={
          <span className="mut">
            {t('table.note', {
              division: dataName('division', division.id, division.name),
              played: playedRounds(season, division),
              total: roundCount(division.clubIds.length),
            })}
          </span>
        }
      />
      {tab === 'scorers' ? (
        <section className="panel office__history">
          <DataTable
            caption={t('table.scorersCaption')}
            columns={scorerColumns}
            items={scorers}
            rowKey={(row) => row.playerId}
            highlight={(row) => row.clubId === clubId}
            emptyNote={t('table.noGoals')}
          />
        </section>
      ) : (
        <>
          <div className="std__pick">
            {season.world.countries.length > 1 && (
              <ChoiceTabs
                label={t('common.countries')}
                items={season.world.countries}
                value={country.id}
                onChange={(id) => {
                  setCountryId(id);
                  setChosen(undefined);
                }}
                kind="country"
              />
            )}
            <DivisionTabs divisions={divisions} value={division.id} onChange={setChosen} />
          </div>
          <section className="panel std">
            <table className="hub-table std__table">
              <caption className="sr-only">{t('table.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('table.col.pos')}</th>
                  <th scope="col">{t('table.col.club')}</th>
                  <th scope="col">{t('table.col.played')}</th>
                  <th scope="col">{t('table.col.won')}</th>
                  <th scope="col">{t('table.col.drawn')}</th>
                  <th scope="col">{t('table.col.lost')}</th>
                  <th scope="col">{t('table.col.goals')}</th>
                  <th scope="col">{t('table.col.diff')}</th>
                  <th scope="col">{t('table.col.points')}</th>
                  <th scope="col" className="std__formHead">
                    {t('table.col.form')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const zone = tableZone(division, index + 1);
                  const club = clubs.get(row.clubId);
                  return (
                    <tr key={row.clubId} className={row.clubId === clubId ? 'hub-row is-sel' : 'hub-row'}>
                      <td>
                        <span className="table-zone" data-zone={zone} title={zone === 'none' ? undefined : zoneLabel(zone)}>
                          {index + 1}
                        </span>
                      </td>
                      <td>
                        <span className="std__club">
                          {club !== undefined && <Crest club={club} size={22} />}
                          <b>{club?.name ?? row.clubId}</b>
                        </span>
                      </td>
                      <td>{row.played}</td>
                      <td>{row.won}</td>
                      <td>{row.drawn}</td>
                      <td>{row.lost}</td>
                      <td>
                        {row.goalsFor}:{row.goalsAgainst}
                      </td>
                      <td>{signed(row.goalDifference)}</td>
                      <td>
                        <b>{row.points}</b>
                      </td>
                      <td>
                        <span className="std__form">
                          {formOf(row.clubId).map((outcome, at) => (
                            <i key={at} data-outcome={outcome} title={outcomeLabel(outcome)}>
                              {outcomeLabel(outcome).slice(0, 1).toUpperCase()}
                            </i>
                          ))}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {zones.length > 0 && (
              <ul className="table-zones" aria-label={t('table.zones')}>
                {zones.map((zone) => (
                  <li key={zone}>
                    <span className="table-zone" data-zone={zone} /> {zoneLabel(zone)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {playoff.length > 0 && (
            <section className="panel office__history" aria-label={t('table.playoff')}>
              <span className="h">{t('table.playoff')}</span>
              <DataTable
                caption={t('table.playoffCaption')}
                columns={playoffColumns}
                items={playoff}
                rowKey={(item) => item.id}
                highlight={(item) => item.homeId === clubId || item.awayId === clubId}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}

const COEFFICIENTS = 'coefficients';

function visibleTies(cup: CupState, clubId: string): CupTie[] {
  const rounds = cupRounds(cup.entrants);
  return cup.ties
    .filter((tie) => tie.homeId === clubId || tie.awayId === clubId || rounds - tie.round < ROUNDS_SHOWN)
    .reverse();
}

export function TournamentsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const names = euroNames(game.dataset);
  const clubs = new Map(season.world.clubs.map((club) => [club.id, club]));
  const cups = [clubCup(season, 'cup'), clubCup(season, 'league-cup')].filter(
    (cup): cup is CupState => cup !== undefined && cup.ties.length > 0,
  );
  const euro = europeCups(season.europe);
  const tabs = [
    ...cups.map((cup) => ({ id: cup.kind, label: cup.kind === 'cup' ? t('season.cup') : t('season.leagueCup') })),
    ...euro.map((cup) => ({ id: cup.id, label: cup.id === season.europe?.main?.id ? names.main : names.second })),
    ...(season.europe === undefined ? [] : [{ id: COEFFICIENTS, label: t('table.ranking') }]),
  ];
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const tab = tabs.find((item) => item.id === chosen)?.id ?? tabs[0]?.id ?? '';
  const cup = cups.find((item) => item.kind === tab);
  const euroCup = euro.find((item) => item.id === tab);

  const cupColumns = (one: CupState): readonly Column<CupTie>[] => [
    { key: 'round', title: t('season.round'), text: true, render: (tie) => cupRoundLabel(tie.round, cupRounds(one.entrants)) },
    { key: 'date', title: t('season.date'), text: true, render: (tie) => dayMonth(tie.date) },
    { key: 'home', title: t('table.col.home'), text: true, render: (tie) => <ClubName club={clubs.get(tie.homeId)} short /> },
    { key: 'score', title: t('table.col.score'), render: (tie) => `${score(tie.result)}${penaltiesText(tie)}` },
    { key: 'away', title: t('table.col.away'), text: true, render: (tie) => <ClubName club={clubs.get(tie.awayId)} short /> },
  ];

  return (
    <div className="office">
      <ScreenHeader
        screen="tournaments"
        onSection={() => game.openScreen('office')}
        tabs={tabs}
        tab={tab}
        onTab={setChosen}
        right={
          euroCup !== undefined ? (
            <span className="mut">
              {t('table.euroNote', {
                name: euroCup.id === season.europe?.main?.id ? names.main : names.second,
                count: euroCup.entrants.length,
              })}
            </span>
          ) : tab === COEFFICIENTS ? (
            <span className="mut">{t('table.rankingNote', { season: season.seasonNo })}</span>
          ) : undefined
        }
      />
      {tabs.length === 0 && <p className="empty">{t('season.cupEmpty')}</p>}
      {cup !== undefined && (
        <section className="panel office__history" aria-label={tabs.find((item) => item.id === tab)?.label}>
          <DataTable
            caption={cup.kind === 'cup' ? t('season.cupMatches') : t('season.leagueCupMatches')}
            columns={cupColumns(cup)}
            items={visibleTies(cup, clubId)}
            emptyNote={t('season.cupEmpty')}
            rowKey={(tie) => tie.id}
            highlight={(tie) => tie.homeId === clubId || tie.awayId === clubId}
          />
        </section>
      )}
      {euroCup !== undefined && <EuroCupView cup={euroCup} clubs={season.world.clubs} clubId={clubId} />}
      {tab === COEFFICIENTS && season.europe !== undefined && (
        <CoefficientsView world={season.world} europe={season.europe} names={names} clubId={clubId} />
      )}
    </div>
  );
}
