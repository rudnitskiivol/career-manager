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
import { EURO_ZONE_LABELS, euroLeagueTable, euroZone, STAGE_LABELS } from '../europe.ts';
import type { EuroZone } from '../europe.ts';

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
      title: '#',
      render: (_row, index) => {
        const zone = euroZone(cup, index + 1);
        return (
          <span className="table-zone" data-zone={ZONE_STYLE[zone]} title={EURO_ZONE_LABELS[zone]}>
            {index + 1}
          </span>
        );
      },
    },
    { key: 'club', title: 'Клуб', text: true, render: (row) => <ClubName club={byId.get(row.clubId)} /> },
    { key: 'played', title: 'И', render: (row) => row.played },
    { key: 'won', title: 'В', render: (row) => row.won },
    { key: 'drawn', title: 'Н', render: (row) => row.drawn },
    { key: 'lost', title: 'П', render: (row) => row.lost },
    { key: 'goals', title: 'Мячи', render: (row) => `${row.goalsFor}:${row.goalsAgainst}` },
    { key: 'diff', title: '±', render: (row) => signed(row.goalDifference) },
    { key: 'points', title: 'О', render: (row) => row.points },
  ];

  return (
    <>
      {format.leaguePhase ? (
        <Section title="Этап лиги">
          <DataTable
            caption="Таблица этапа лиги"
            columns={columns}
            items={rows}
            rowKey={(row) => row.clubId}
            highlight={(row) => row.clubId === clubId}
          />
          <ul className="table-zones" aria-label="Зоны таблицы">
            {zones.map((zone) => (
              <li key={zone}>
                <span className="table-zone" data-zone={ZONE_STYLE[zone]} /> {EURO_ZONE_LABELS[zone]}
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <p className="screen-header__note">Участников меньше 16: турнир идёт только на выбывание.</p>
      )}
      <Section title="Плей-офф">
        {stages.length === 0 ? (
          <p className="screen-header__note">Сетка появится после этапа лиги.</p>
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
        : ` (пен. ${home ? `${leg.penalties.home}:${leg.penalties.away}` : `${leg.penalties.away}:${leg.penalties.home}`})`;
    return `${goals}${penalties}`;
  };
  const columns: readonly Column<readonly Fixture[]>[] = [
    { key: 'home', title: 'Клуб', text: true, render: (legs) => <ClubName club={byId.get(legs[0]!.homeId)} short /> },
    { key: 'first', title: single ? 'Счёт' : '1-й матч', render: (legs) => legScore(legs[0], legs[0]!.homeId) },
    ...(single ? [] : [{ key: 'second', title: 'Ответный', render: (legs: readonly Fixture[]) => legScore(legs[1], legs[0]!.homeId) }]),
    { key: 'away', title: 'Клуб', text: true, render: (legs) => <ClubName club={byId.get(legs[0]!.awayId)} short /> },
    ...(single
      ? []
      : [
          {
            key: 'sum',
            title: 'Сумма',
            render: (legs: readonly Fixture[]) =>
              legs.every((leg) => leg.result === undefined)
                ? '—'
                : `${aggregate(legs, legs[0]!.homeId)}:${aggregate(legs, legs[0]!.awayId)}`,
          },
        ]),
    {
      key: 'winner',
      title: 'Прошёл',
      text: true,
      render: (legs) => {
        const winner = tieWinner(legs);
        return winner === undefined ? '—' : <ClubName club={byId.get(winner)} short />;
      },
    },
  ];
  return (
    <>
      <h3 className="section__subtitle">{STAGE_LABELS[stage]}</h3>
      <DataTable
        caption={`Пары: ${STAGE_LABELS[stage]}`}
        columns={columns}
        items={ties}
        rowKey={(legs) => legs[0]!.id}
        highlight={(legs) => legs[0]!.homeId === clubId || legs[0]!.awayId === clubId}
      />
    </>
  );
}

/** Очки в тысячных словами: 5500 → «5,500». */
export function coefficientText(milli: number): string {
  return `${Math.trunc(milli / 1000)},${String(milli % 1000).padStart(3, '0')}`;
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
    { key: 'pos', title: '#', render: (_row, index) => index + 1 },
    { key: 'country', title: 'Страна', text: true, render: (row) => row.country.name },
    {
      key: 'seasons',
      title: 'По сезонам',
      text: true,
      render: (row) => (row.seasons.length === 0 ? '—' : row.seasons.map(coefficientText).join(' · ')),
    },
    { key: 'total', title: 'Сумма', render: (row) => coefficientText(row.total) },
    { key: 'current', title: 'Этот сезон', render: (row) => coefficientText(row.current) },
    { key: 'main', title: names.main, render: (row) => row.places[0] },
    { key: 'second', title: names.second, render: (row) => row.places[1] },
  ];
  return (
    <Section title="Коэффициенты стран">
      <p className="screen-header__note">
        Очки страны за сезон — средние очки её клубов в еврокубках: 2 за победу, 1 за ничью, по 1 за выход в
        каждую стадию сетки и за титул. Путёвки делятся по сумме пяти последних сезонов.
      </p>
      <DataTable
        caption="Коэффициенты стран"
        columns={columns}
        items={rows}
        rowKey={(row) => row.country.id}
        highlight={(row) => row.country.id === own}
      />
    </Section>
  );
}
