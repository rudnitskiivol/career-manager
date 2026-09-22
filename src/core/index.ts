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
  FormationId,
  League,
  LeagueId,
  MatchEvent,
  MatchEventKind,
  MatchResult,
  Player,
  PlayerId,
  Position,
  Tactics,
} from './model/types.ts';
export {
  ATTRIBUTE_KEYS,
  FORMATION_IDS,
  MATCH_EVENT_KINDS,
  POSITIONS,
} from './model/types.ts';

export type { Formation, LineWeights } from './tactics/formations.ts';
export {
  DEFAULT_FORMATION,
  formationById,
  FORMATIONS,
  formationWeights,
  SLOTS_PER_LINEUP,
} from './tactics/formations.ts';
export {
  ALT_POSITION_PENALTY,
  effectiveRating,
  FITNESS_PENALTY_MAX,
  OFF_POSITION_PENALTY,
  positionRating,
  ratingWithFitness,
} from './tactics/rating.ts';
export {
  assignToSlot,
  autoTactics,
  BENCH_SIZE,
  resolveBench,
  resolveLineup,
  withTactics,
} from './tactics/lineup.ts';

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
  lineupRatings,
  lineupStrength,
  ratingsStrength,
  selectLineup,
  teamStrength,
} from './match/strength.ts';
export type { ExpectedGoals } from './match/simulate.ts';
export { BASE_XG_AWAY_100, BASE_XG_HOME_100, expectedGoals } from './match/simulate.ts';
export type {
  FixtureReport,
  MatchReport,
  MatchSide,
  PlayerMatchStats,
} from './match/minutes.ts';
export {
  matchSideOf,
  MAX_SUBS,
  MINUTES_PER_MATCH,
  SHOTS_PER_GOAL,
  simulateClubMatch,
  simulateFixtureReports,
  simulateMatchMinutes,
} from './match/minutes.ts';

export { fixturesOfRound, generateSchedule, roundCount } from './league/schedule.ts';
export type { PlayerSeasonStats } from './season/stats.ts';
export { mergePlayerStats, statsOfPlayer, topScorers } from './season/stats.ts';
export {
  applyRoundFitness,
  matchDrain,
  minutesByPlayer,
  nextFitness,
  RECOVERY_BASE,
  RECOVERY_DEFICIT_SHARE,
} from './season/fitness.ts';
export type { SeasonState } from './season/season.ts';
export {
  clubOf,
  createSeason,
  fixturesOfClub,
  isSeasonFinished,
  lastFixtureFor,
  nextFixtureFor,
  playRound,
  playSeason,
  seasonRoundCount,
  seasonTable,
  setClubTactics,
} from './season/season.ts';
export type { SaveData, SaveGame, SaveMigration } from './save/save.ts';
export {
  applyMigrations,
  parseSave,
  SAVE_MIGRATIONS,
  SAVE_VERSION,
  serializeSave,
} from './save/save.ts';
export { canonicalJson } from './save/json.ts';

export type { TableEntrant, TableRow } from './league/table.ts';
export {
  computeTable,
  POINTS_PER_DRAW,
  POINTS_PER_WIN,
  tablePosition,
} from './league/table.ts';
