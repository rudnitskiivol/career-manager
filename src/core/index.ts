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

export { fixturesOfRound, generateSchedule, roundCount } from './league/schedule.ts';
export type { TableEntrant, TableRow } from './league/table.ts';
export {
  computeTable,
  POINTS_PER_DRAW,
  POINTS_PER_WIN,
  tablePosition,
} from './league/table.ts';
