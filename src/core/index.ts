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
  MatchResult,
  Player,
  PlayerId,
  Position,
} from './model/types.ts';
export { ATTRIBUTE_KEYS, POSITIONS } from './model/types.ts';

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
export {
  BASE_XG_AWAY_100,
  BASE_XG_HOME_100,
  expectedGoals,
  simulateFixtures,
  simulateMatch,
  simulateMatchFromStrength,
} from './match/simulate.ts';

export { fixturesOfRound, generateSchedule, roundCount } from './league/schedule.ts';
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
