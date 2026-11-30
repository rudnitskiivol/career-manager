/**
 * Еврокубок в разделе «Таблица»: таблица этапа лиги с зонами и сетка
 * плей-офф по стадиям; отдельно — рейтинг стран по коэффициентам.
 */
import type { Club, ClubId, Country, EuroCup, EuropeNames, EuropeState, Fixture, KnockoutStage, TableRow, World } from '@core/index';
import {
  aggregate,
  coefficientTotal,
  countryOf,
  countryRanking,
  euroFormat,
  europeCups,
  KNOCKOUT_STAGES,
  nextCoefficients,
  stageTies,
  tieWinner,
} from '@core/index';
import type { Column } from './index.tsx';
import { DataTable, Section } from './index.tsx';
import { signed } from '../format.ts';
import { ClubName } from './Crest.tsx';
import { euroZoneLabel, euroLeagueTable, euroZone, stageLabel } from '../europe.ts';
import type { EuroZone } from '../europe.ts';
import { dataName, i18n, t } from '../i18n/index.ts';

/** Зоны этапа лиги рисуются цветами зон дивизиона: наверх, стыки, вниз. */
const ZONE_STYLE: Record<EuroZone, string> = { direct: 'promote', playoff: 'playoff', out: 'relegate' };

export interface EuroCupViewProps {
  readonly cup: EuroCup;
  readonly clubs: readonly Club[];
  readonly clubId: ClubId;
}

export function EuroCupView({ cup, clubs, clubId }: EuroCupViewProps): React.JSX.Element {
  const byId = new Map(clubs.map((club) => [club.id, club]));
  const format = euroFormat(cup.entrants.length);
  const rows = euroLeagueTable(cup, clubs);
  const stages = KNOCKOUT_STAGES.filter((stage) => stageTies(cup, stage).length > 0);
  const zones = (['direct', 'playoff', 'out'] as const).filter((zone) =>
    rows.some((_row, index) => euroZone(cup, index + 1) === zone),
  );

  const columns: readonly Column<TableRow>[] = [
    {
      key: 'pos',
      title: t('table.col.pos'),
      render: (_row, index) => {
        const zone = euroZone(cup, index + 1);
        return (
          <span className="table-zone" data-zone={ZONE_STYLE[zone]} title={euroZoneLabel(zone)}>
            {index + 1}
          </span>
        );
      },
    },
    { key: 'club', title: t('table.col.club'), text: true, render: (row) => <ClubName club={byId.get(row.clubId)} /> },
    { key: 'played', title: t('table.col.played'), render: (row) => row.played },
    { key: 'won', title: t('table.col.won'), render: (row) => row.won },
    { key: 'drawn', title: t('table.col.drawn'), render: (row) => row.drawn },
    { key: 'lost', title: t('table.col.lost'), render: (row) => row.lost },
    { key: 'goals', title: t('table.col.goals'), render: (row) => `${row.goalsFor}:${row.goalsAgainst}` },
    { key: 'diff', title: t('table.col.diff'), render: (row) => signed(row.goalDifference) },
    { key: 'points', title: t('table.col.points'), render: (row) => row.points },
  ];

  return (
    <>
      {format.leaguePhase ? (
        <Section title={t('europe.leaguePhase')}>
          <DataTable
            caption={t('europe.leagueTable')}
            columns={columns}
            items={rows}
            rowKey={(row) => row.clubId}
            highlight={(row) => row.clubId === clubId}
          />
          <ul className="table-zones" aria-label={t('table.zones')}>
            {zones.map((zone) => (
              <li key={zone}>
                <span className="table-zone" data-zone={ZONE_STYLE[zone]} /> {euroZoneLabel(zone)}
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <p className="screen-header__note">{t('europe.knockoutOnly')}</p>
      )}
      <Section title={t('europe.playoff')}>
        {stages.length === 0 ? (
          <p className="screen-header__note">{t('europe.bracketLater')}</p>
        ) : (
          stages.map((stage) => (
            <StageTable key={stage} cup={cup} stage={stage} byId={byId} clubId={clubId} />
          ))
        )}
      </Section>
    </>
  );
}

function StageTable({
  cup,
  stage,
  byId,
  clubId,
}: {
  readonly cup: EuroCup;
  readonly stage: KnockoutStage;
  readonly byId: ReadonlyMap<ClubId, Club>;
  readonly clubId: ClubId;
}): React.JSX.Element {
  const ties = stageTies(cup, stage);
  const single = stage === 'final';
  // Оба матча — со стороны клуба из левой колонки: в ответном он в гостях.
  const legScore = (leg: Fixture | undefined, leftId: ClubId) => {
    if (leg === undefined || leg.result === undefined) {
      return '—';
    }
    const home = leg.homeId === leftId;
    const goals = home
      ? `${leg.result.homeGoals}:${leg.result.awayGoals}`
      : `${leg.result.awayGoals}:${leg.result.homeGoals}`;
    const penalties =
      leg.penalties === undefined
        ? ''
        : t('europe.penalties', {
            home: String(home ? leg.penalties.home : leg.penalties.away),
            away: String(home ? leg.penalties.away : leg.penalties.home),
          });
    return `${goals}${penalties}`;
  };
  const columns: readonly Column<readonly Fixture[]>[] = [
    { key: 'home', title: t('table.col.club'), text: true, render: (legs) => <ClubName club={byId.get(legs[0]!.homeId)} short /> },
    { key: 'first', title: single ? t('europe.score') : t('europe.firstLeg'), render: (legs) => legScore(legs[0], legs[0]!.homeId) },
    ...(single
      ? []
      : [{ key: 'second', title: t('europe.secondLeg'), render: (legs: readonly Fixture[]) => legScore(legs[1], legs[0]!.homeId) }]),
    { key: 'away', title: t('table.col.club'), text: true, render: (legs) => <ClubName club={byId.get(legs[0]!.awayId)} short /> },
    ...(single
      ? []
      : [
          {
            key: 'sum',
            title: t('europe.aggregate'),
            render: (legs: readonly Fixture[]) =>
              legs.every((leg) => leg.result === undefined)
                ? '—'
                : `${aggregate(legs, legs[0]!.homeId)}:${aggregate(legs, legs[0]!.awayId)}`,
          },
        ]),
    {
      key: 'winner',
      title: t('europe.through'),
      text: true,
      render: (legs) => {
        const winner = tieWinner(legs);
        return winner === undefined ? '—' : <ClubName club={byId.get(winner)} short />;
      },
    },
  ];
  return (
    <>
      <h3 className="section__subtitle">{stageLabel(stage)}</h3>
      <DataTable
        caption={t('europe.ties', { stage: stageLabel(stage) })}
        columns={columns}
        items={ties}
        rowKey={(legs) => legs[0]!.id}
        highlight={(legs) => legs[0]!.homeId === clubId || legs[0]!.awayId === clubId}
      />
    </>
  );
}

/** Очки в тысячных словами: 5500 → «5,500» с десятичным знаком языка. */
export function coefficientText(milli: number): string {
  return i18n().decimal(milli / 1000, 3);
}

interface CoefficientRow {
  readonly country: Country;
  readonly seasons: readonly number[];
  readonly total: number;
  readonly current: number;
  readonly places: readonly [number, number];
}

export interface CoefficientsViewProps {
  readonly world: World;
  readonly europe: EuropeState;
  readonly names: EuropeNames;
  readonly clubId: ClubId;
}

/**
 * Рейтинг стран: очки пяти прошлых сезонов (по ним розданы путёвки этого
 * сезона) и очки, что страна набирает сейчас — они войдут в следующий.
 */
export function CoefficientsView({ world, europe, names, clubId }: CoefficientsViewProps): React.JSX.Element {
  const live = new Map(
    nextCoefficients(world, europe.coefficients, europeCups(europe)).map((one) => [one.countryId, one.seasons.at(-1) ?? 0]),
  );
  const history = new Map(europe.coefficients.map((one) => [one.countryId, one]));
  const places = (country: Country, cup: EuroCup | undefined) =>
    cup?.entrants.filter((entrant) => entrant.countryId === country.id).length ?? 0;
  const rows: CoefficientRow[] = countryRanking(world, europe.coefficients).map((country) => ({
    country,
    seasons: history.get(country.id)?.seasons ?? [],
    total: coefficientTotal(history.get(country.id)),
    current: live.get(country.id) ?? 0,
    places: [places(country, europe.main), places(country, europe.second)],
  }));
  const own = countryOf(world, clubId).id;
  const columns: readonly Column<CoefficientRow>[] = [
    { key: 'pos', title: t('table.col.pos'), render: (_row, index) => index + 1 },
    {
      key: 'country',
      title: t('europe.country'),
      text: true,
      render: (row) => dataName('country', row.country.id, row.country.name),
    },
    {
      key: 'seasons',
      title: t('europe.bySeason'),
      text: true,
      render: (row) => (row.seasons.length === 0 ? '—' : row.seasons.map(coefficientText).join(' · ')),
    },
    { key: 'total', title: t('europe.total'), render: (row) => coefficientText(row.total) },
    { key: 'current', title: t('europe.current'), render: (row) => coefficientText(row.current) },
    { key: 'main', title: names.main, render: (row) => row.places[0] },
    { key: 'second', title: names.second, render: (row) => row.places[1] },
  ];
  return (
    <Section title={t('europe.coefficients')}>
      <p className="screen-header__note">{t('europe.coefficientsNote')}</p>
      <DataTable
        caption={t('europe.coefficients')}
        columns={columns}
        items={rows}
        rowKey={(row) => row.country.id}
        highlight={(row) => row.country.id === own}
      />
    </Section>
  );
}
