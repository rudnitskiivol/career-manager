export type { Rng } from './random/rng.ts';
export { createRng, pick, seedFromString, shuffle } from './random/rng.ts';

export type { ClubSeed, LeagueDataset } from './data/dataset.ts';
export { parseLeagueDataset } from './data/dataset.ts';

export type {
  AttributeKey,
  Attributes,
  Budget,
  Club,
  ClubId,
  Contract,
  Fixture,
  FixtureId,
  League,
  LeagueId,
  MatchEvent,
  MatchEventKind,
  MatchResult,
  Player,
  PlayerId,
  Position,
} from './model/types.ts';
export { ATTRIBUTE_KEYS, MATCH_EVENT_KINDS, POSITIONS } from './model/types.ts';

export { bestPositions, clampInt, computeOverall, POSITION_WEIGHTS } from './model/rating.ts';
export {
  generateLeague,
  marketValue,
  SQUAD_QUOTAS,
  SQUAD_SIZE,
  squadStrength,
  weeklyWage,
} from './model/generate.ts';

export { MAX_LAMBDA_100, MAX_POISSON_VALUE, samplePoisson } from './random/poisson.ts';

export type { TeamStrength } from './match/strength.ts';
export {
  LINEUP_POSITIONS,
  lineupStrength,
  selectLineup,
  teamStrength,
} from './match/strength.ts';
export type { ExpectedGoals } from './match/simulate.ts';
export { BASE_XG_AWAY_100, BASE_XG_HOME_100, expectedGoals } from './match/simulate.ts';
export type { FixtureReport, MatchReport, PlayerMatchStats } from './match/minutes.ts';
export {
  MINUTES_PER_MATCH,
  SHOTS_PER_GOAL,
  simulateClubMatch,
  simulateFixtureReports,
  simulateMatchMinutes,
} from './match/minutes.ts';

export { fixturesOfRound, generateSchedule, roundCount } from './league/schedule.ts';
export type { PlayerSeasonStats } from './season/stats.ts';
export { mergePlayerStats, statsOfPlayer, topScorers } from './season/stats.ts';
export type { SeasonState } from './season/season.ts';
export {
  createSeason,
  fixturesOfClub,
  isSeasonFinished,
  lastFixtureFor,
  nextFixtureFor,
  playRound,
  playSeason,
  seasonRoundCount,
  seasonTable,
} from './season/season.ts';
export type { TableEntrant, TableRow } from './league/table.ts';
export {
  computeTable,
  POINTS_PER_DRAW,
  POINTS_PER_WIN,
  tablePosition,
} from './league/table.ts';
