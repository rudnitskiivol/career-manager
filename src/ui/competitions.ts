/**
 * Матчи клуба во всех турнирах одним списком: тур дивизиона, плей-офф, кубок
 * страны, кубок лиги и еврокубки. Календарь, плитка следующего матча и хаб подписывают
 * турнир одинаково.
 */
import type {
  ClubId,
  CupState,
  Division,
  EuropeNames,
  MatchEvent,
  MatchResult,
  PenaltyScore,
  PlayerId,
  PlayerRating,
  SeasonState,
  World,
} from '@core/index';
import { allDivisions, clubCup, cupRounds, isPlayoffFixture, managedDivision, PLAYOFF_PLACES } from '@core/index';
import { cupRoundLabel } from './format.ts';
import { defaultEuroNames, euroMatches, euroShort, euroStageLabel } from './europe.ts';
import { dataName, t } from './i18n/index.ts';

export type CompetitionKind = 'league' | 'playoff' | 'cup' | 'league-cup' | 'euro';

export interface ClubMatch {
  readonly id: string;
  readonly kind: CompetitionKind;
  readonly round: number;
  readonly date: number;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  readonly result?: MatchResult;
  readonly penalties?: PenaltyScore;
  /** Лента, игрок матча и оценки — у сыгранных матчей, где движок их пишет. */
  readonly events?: readonly MatchEvent[];
  readonly playerOfMatch?: PlayerId;
  readonly ratings?: readonly PlayerRating[];
  /** Подпись турнира и стадии: «Первый дивизион · тур 3», «Кубок лиги · финал». */
  readonly title: string;
  /** Короткая подпись для клетки календаря. */
  readonly short: string;
}

/** Стадия плей-офф: полуфиналы — первый матч, финал — второй. */
export function playoffStage(round: number): string {
  return t(round === 1 ? 'competitions.playoff.semi' : 'competitions.playoff.final');
}

function divisionName(world: World, competitionId: string): string {
  const id = competitionId.replace(/\/playoff$/, '');
  const division = allDivisions(world).find((one) => one.id === id);
  return division === undefined ? id : dataName('division', division.id, division.name);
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
        title: t('competitions.title', { competition: t(`competitions.cup.${cup.kind}`), stage }),
        short: t(`competitions.cupShort.${cup.kind}`),
      };
    });
}

/** Все матчи клуба в сезоне по дате; `names` — названия еврокубков мира. */
export function clubMatches(season: SeasonState, clubId: ClubId, names: EuropeNames = defaultEuroNames()): ClubMatch[] {
  const league: ClubMatch[] = season.fixtures
    .filter((fixture) => fixture.homeId === clubId || fixture.awayId === clubId)
    .map((fixture) => {
      const playoff = isPlayoffFixture(fixture);
      const name = divisionName(season.world, fixture.competitionId);
      return {
        ...fixture,
        kind: playoff ? 'playoff' : 'league',
        title: playoff
          ? t('competitions.playoffTitle', { stage: playoffStage(fixture.round) })
          : t('competitions.leagueRound', { division: name, round: fixture.round }),
        short: playoff ? t('competitions.playoffShort') : '',
      };
    });
  const euro: ClubMatch[] = euroMatches(season.europe)
    .filter(({ fixture }) => fixture.homeId === clubId || fixture.awayId === clubId)
    .map(({ kind, cup, fixture }) => ({
      ...fixture,
      kind: 'euro',
      title: t('competitions.title', { competition: names[kind], stage: euroStageLabel(cup, fixture) }),
      short: euroShort(names[kind]),
    }));
  return [
    ...league,
    ...cupMatches(clubCup(season, 'cup', clubId), clubId),
    ...cupMatches(clubCup(season, 'league-cup', clubId), clubId),
    ...euro,
  ].sort((a, b) => a.date - b.date);
}

/** Ближайший несыгранный матч клуба в любом турнире. */
export function nextClubMatch(
  season: SeasonState,
  clubId: ClubId,
  names: EuropeNames = defaultEuroNames(),
): ClubMatch | undefined {
  return clubMatches(season, clubId, names).find((match) => match.result === undefined);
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

export function zoneLabel(zone: Exclude<TableZone, 'none'>): string {
  return t(`competitions.zone.${zone}`);
}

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
