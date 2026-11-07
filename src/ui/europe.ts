/**
 * Еврокубки в интерфейсе: названия турниров из данных мира, подписи стадий и
 * матчей, зоны таблицы этапа лиги. Правила турнира — в ядре, здесь только
 * слова для них.
 */
import type {
  Club,
  ClubId,
  EuroCup,
  EuroKind,
  EuropeNames,
  EuropeState,
  Fixture,
  KnockoutStage,
  LeagueDataset,
  TableRow,
} from '@core/index';
import { EURO_KINDS, euroFormat, leaguePhaseTable, stageOf } from '@core/index';

/** Названия на случай мира без них в данных. */
export const DEFAULT_EURO_NAMES: EuropeNames = { main: 'Главный еврокубок', second: 'Второй еврокубок' };

export function euroNames(dataset: Pick<LeagueDataset, 'europe'> | undefined): EuropeNames {
  return dataset?.europe ?? DEFAULT_EURO_NAMES;
}

export const STAGE_LABELS: Record<KnockoutStage, string> = {
  playoff: 'стыки',
  last16: '1/8 финала',
  quarter: '1/4 финала',
  semi: '1/2 финала',
  final: 'финал',
};

/** Сокращение для клетки календаря: первые буквы слов, «Лига Континента» → «ЛК». */
export function euroShort(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter((word) => word !== '')
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
  return letters.slice(0, 3);
}

export interface EuroMatch {
  readonly kind: EuroKind;
  readonly cup: EuroCup;
  readonly fixture: Fixture;
}

/** Все матчи еврокубков с турниром, к которому они относятся. */
export function euroMatches(europe: EuropeState | undefined): EuroMatch[] {
  if (europe === undefined) {
    return [];
  }
  return EURO_KINDS.flatMap((kind) => {
    const cup = europe[kind];
    return cup === undefined ? [] : cup.fixtures.map((fixture) => ({ kind, cup, fixture }));
  });
}

/** Стадия матча словами: «этап лиги, тур 3», «1/4 финала, ответный матч». */
export function euroStageLabel(cup: EuroCup, fixture: Fixture): string {
  const stage = stageOf(cup, fixture);
  if (stage === undefined) {
    return `этап лиги, тур ${fixture.round}`;
  }
  if (stage === 'final') {
    return 'финал';
  }
  return `${STAGE_LABELS[stage]}, ${fixture.round === 1 ? 'первый матч' : 'ответный матч'}`;
}

/** Первая стадия сетки, куда лучшие этапа лиги выходят напрямую. */
export function bracketStage(cup: EuroCup): KnockoutStage {
  const { bracket } = euroFormat(cup.entrants.length);
  return bracket >= 16 ? 'last16' : bracket === 8 ? 'quarter' : bracket === 4 ? 'semi' : 'final';
}

export type EuroZone = 'direct' | 'playoff' | 'out';

/** Зона места в таблице этапа лиги: сразу в сетку, стыки, выбывание. */
export function euroZone(cup: EuroCup, position: number): EuroZone {
  const format = euroFormat(cup.entrants.length);
  if (position <= format.direct) {
    return 'direct';
  }
  return position <= format.direct + format.playoff ? 'playoff' : 'out';
}

export const EURO_ZONE_LABELS: Record<EuroZone, string> = {
  direct: 'сразу в сетку',
  playoff: 'стыки',
  out: 'выбывание',
};

/** Еврокубок, в котором играет клуб; не попал никуда — undefined. */
export function clubEuroCup(europe: EuropeState | undefined, clubId: ClubId): { readonly kind: EuroKind; readonly cup: EuroCup } | undefined {
  for (const kind of EURO_KINDS) {
    const cup = europe?.[kind];
    if (cup?.entrants.some((entrant) => entrant.clubId === clubId) === true) {
      return { kind, cup };
    }
  }
  return undefined;
}

/** Таблица этапа лиги; у турнира без этапа лиги — пустая. */
export function euroLeagueTable(cup: EuroCup, clubs: readonly Pick<Club, 'id' | 'name'>[]): TableRow[] {
  if (!euroFormat(cup.entrants.length).leaguePhase) {
    return [];
  }
  const names = new Map(clubs.map((club) => [club.id, club.name]));
  return leaguePhaseTable(
    cup.entrants.map((entrant) => ({ id: entrant.clubId, name: names.get(entrant.clubId) ?? entrant.clubId })),
    cup.fixtures.filter((fixture) => fixture.competitionId === cup.id),
  );
}
