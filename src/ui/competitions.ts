/**
 * Матчи клуба во всех турнирах одним списком: тур дивизиона, плей-офф, кубок
 * страны и кубок лиги. Календарь, плитка следующего матча и хаб подписывают
 * турнир одинаково.
 */
import type { ClubId, CupState, Division, MatchResult, PenaltyScore, SeasonState, World } from '@core/index';
import { allDivisions, clubCup, cupRounds, isPlayoffFixture, managedDivision, PLAYOFF_PLACES } from '@core/index';
import { cupRoundLabel } from './format.ts';

export type CompetitionKind = 'league' | 'playoff' | 'cup' | 'league-cup';

export interface ClubMatch {
  readonly id: string;
  readonly kind: CompetitionKind;
  readonly round: number;
  readonly date: number;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly result?: MatchResult;
  readonly penalties?: PenaltyScore;
  /** Подпись турнира и стадии: «Первый дивизион · тур 3», «Кубок лиги · финал». */
  readonly title: string;
  /** Короткая подпись для клетки календаря. */
  readonly short: string;
}

const CUP_NAMES: Record<CupState['kind'], string> = { cup: 'Кубок', 'league-cup': 'Кубок лиги' };

const CUP_SHORT: Record<CupState['kind'], string> = { cup: 'кубок', 'league-cup': 'к. лиги' };

/** Стадия плей-офф: полуфиналы — первый матч, финал — второй. */
export function playoffStage(round: number): string {
  return round === 1 ? 'полуфинал' : 'финал';
}

function divisionName(world: World, competitionId: string): string {
  const id = competitionId.replace(/\/playoff$/, '');
  return allDivisions(world).find((division) => division.id === id)?.name ?? id;
}

function cupMatches(cup: CupState | undefined, clubId: ClubId): ClubMatch[] {
  if (cup === undefined) {
    return [];
  }
  const rounds = cupRounds(cup.entrants);
  return cup.ties
    .filter((tie) => tie.homeId === clubId || tie.awayId === clubId)
    .map((tie) => {
      const stage = cupRoundLabel(tie.round, rounds);
      return {
        ...tie,
        kind: cup.kind,
        title: `${CUP_NAMES[cup.kind]} · ${stage}`,
        short: CUP_SHORT[cup.kind],
      };
    });
}

/** Все матчи клуба в сезоне по дате. */
export function clubMatches(season: SeasonState, clubId: ClubId): ClubMatch[] {
  const league: ClubMatch[] = season.fixtures
    .filter((fixture) => fixture.homeId === clubId || fixture.awayId === clubId)
    .map((fixture) => {
      const playoff = isPlayoffFixture(fixture);
      const name = divisionName(season.world, fixture.competitionId);
      return {
        ...fixture,
        kind: playoff ? 'playoff' : 'league',
        title: playoff ? `Плей-офф · ${playoffStage(fixture.round)}` : `${name} · тур ${fixture.round}`,
        short: playoff ? 'плей-офф' : '',
      };
    });
  return [...league, ...cupMatches(clubCup(season, 'cup', clubId), clubId), ...cupMatches(clubCup(season, 'league-cup', clubId), clubId)].sort(
    (a, b) => a.date - b.date,
  );
}

/** Ближайший несыгранный матч клуба в любом турнире. */
export function nextClubMatch(season: SeasonState, clubId: ClubId): ClubMatch | undefined {
  return clubMatches(season, clubId).find((match) => match.result === undefined);
}

export type TableZone = 'promote' | 'playoff' | 'relegate' | 'none';

/** Зона места в таблице дивизиона: прямое повышение, плей-офф, вылет. */
export function tableZone(division: Division, position: number): TableZone {
  if (position <= division.promote) {
    return 'promote';
  }
  if (division.playoff && position <= division.promote + PLAYOFF_PLACES) {
    return 'playoff';
  }
  return position > division.clubIds.length - division.relegate ? 'relegate' : 'none';
}

export const ZONE_LABELS: Record<Exclude<TableZone, 'none'>, string> = {
  promote: 'повышение',
  playoff: 'плей-офф',
  relegate: 'вылет',
};

/** Сколько туров дивизиона сыграно целиком. */
export function playedRounds(season: SeasonState, division: Division = managedDivision(season)): number {
  let played = 0;
  for (const fixture of season.fixtures) {
    if (fixture.competitionId === division.id && fixture.result !== undefined) {
      played = Math.max(played, fixture.round);
    }
  }
  return played;
}
