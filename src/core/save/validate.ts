/**
 * Проверка структуры сохранения. Файл приходит из внешнего мира, поэтому каждое
 * поле проверяется: иначе битый сейв упадёт где-то в середине симуляции,
 * а не при загрузке. Ошибка указывает путь до поля.
 */
import type { ErrorParams, SaveErrorCode } from '../errors.ts';
import { CodedError } from '../errors.ts';
import type { BoardGoal, GoalImportance, GoalKind } from '../career/goals.ts';
import { GOAL_IMPORTANCE, GOAL_KINDS } from '../career/goals.ts';
import type { ScoutingState } from '../scouting/scouting.ts';
import type { DevelopmentState, DevIntensity } from '../development/development.ts';
import { DEV_INTENSITIES } from '../development/development.ts';
import type { ContractsState } from '../season/renewal.ts';
import type { FinanceKind } from '../season/finance.ts';
import { FINANCE_KINDS } from '../season/finance.ts';
import type { Talk, TalkStage } from '../transfer/talks.ts';
import { TALK_STAGES } from '../transfer/talks.ts';
import type { Contract, SquadRole } from '../model/types.ts';
import { SQUAD_ROLES } from '../model/types.ts';
import type { DealTerms } from '../transfer/types.ts';
import type { AcademyState, Prospect, ScoutMission, YouthScout } from '../academy/academy.ts';
import { PROSPECT_STATUSES, SCOUT_GROUPS } from '../academy/academy.ts';
import type {
  AttributeKey,
  Attributes,
  Club,
  Country,
  Division,
  Fixture,
  MatchEvent,
  MatchResult,
  MatchStats,
  Player,
  PenaltyScore,
  PlayerRating,
  Position,
  Tactics,
  TrainingFocusId,
  World,
} from '../model/types.ts';
import {
  ATTRIBUTE_KEYS,
  FORMATION_IDS,
  MATCH_EVENT_KINDS,
  POSITIONS,
  TRAINING_FOCUS_IDS,
} from '../model/types.ts';
import type { SeasonState } from '../season/season.ts';
import type { LiveMove, LiveMoveKind, LiveSnapshot } from '../season/live.ts';
import { LIVE_MOVE_KINDS } from '../season/live.ts';
import type { PlayerSeasonStats } from '../season/stats.ts';
import type { Letter, LetterMatch, MailKind, MailResolution, MailState } from '../season/mail.ts';
import { MAIL_KINDS, MAIL_RESOLUTIONS } from '../season/mail.ts';
import type { Pledge, PlayerRequest } from '../season/pledges.ts';
import type { PressAnswer, PressConference, PressQuestion, PressTopic } from '../season/press.ts';
import { PRESS_ANSWERS, PRESS_TOPICS } from '../season/press.ts';
import type { CupKind, CupState, CupTie } from '../season/cup.ts';
import type { EuroCup, KnockoutStage } from '../europe/knockout.ts';
import { KNOCKOUT_STAGES } from '../europe/knockout.ts';
import type { EuropeState } from '../europe/season.ts';
import { CUP_KINDS } from '../season/cup.ts';
import type { Trait } from '../model/traits.ts';
import { MAX_TRAITS, TRAITS } from '../model/traits.ts';
import { numbersValid } from '../model/numbers.ts';
import type { TransferWindow } from '../transfer/window.ts';
import { TRANSFER_WINDOWS } from '../transfer/window.ts';
import type {
  OfferHaggle,
  TransferDeal,
  TransferKind,
  TransferOffer,
  TransferState,
} from '../transfer/types.ts';
import { TRANSFER_KINDS } from '../transfer/types.ts';
import type {
  AwardEntry,
  Departure,
  DepartureReason,
  DivisionMove,
  DivisionMoveKind,
  PlayoffMatch,
  PlayoffStage,
  SeasonSummary,
} from '../offseason/summary.ts';
import { DEPARTURE_REASONS, DIVISION_MOVE_KINDS, PLAYOFF_STAGES } from '../offseason/summary.ts';
import type {
  CareerEvent,
  CareerEventKind,
  CareerObjective,
  CareerState,
  JobOffer,
} from '../career/types.ts';
import { CAREER_EVENT_KINDS } from '../career/types.ts';
import type { Manager, ManagerAvatar, ManagerNationality, ManagerStyle } from '../career/manager.ts';
import { MANAGER_AVATARS, MANAGER_NATIONALITIES, MANAGER_STYLES } from '../career/manager.ts';

type Rec = Record<string, unknown>;

function fail(path: string, code: SaveErrorCode, expected: string, params: ErrorParams = {}): never {
  throw new CodedError(code, { path, ...params }, `Сохранение повреждено: ${path} — ожидается ${expected}`);
}

/** Повреждение, которое не сводится к типу поля. */
function corrupt(code: SaveErrorCode, params: ErrorParams, detail: string): never {
  throw new CodedError(code, params, `Сохранение повреждено: ${detail}`);
}

export function readObject(value: unknown, path: string): Rec {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'save.object', 'объект');
  }
  return value as Rec;
}

function readArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    fail(path, 'save.array', 'массив');
  }
  return value;
}

export function readString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    fail(path, 'save.string', 'непустая строка');
  }
  return value;
}

export function readInt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    fail(path, 'save.int', 'целое число');
  }
  return value;
}

function readBool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    fail(path, 'save.bool', 'true или false');
  }
  return value;
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    fail(path, 'save.one-of', `одно из: ${allowed.join(', ')}`, { allowed: allowed.join(', ') });
  }
  return value as T;
}

function readIds(value: unknown, path: string): string[] {
  return readArray(value, path).map((item, index) => readString(item, `${path}[${index}]`));
}

function readAttributes(value: unknown, path: string): Attributes {
  const source = readObject(value, path);
  const result: Record<string, number> = {};
  for (const key of ATTRIBUTE_KEYS) {
    result[key] = readInt(source[key], `${path}.${key}`);
  }
  return result as unknown as Attributes;
}

/** Черты игрока: известные, без повторов, не больше трёх, по порядку списка. */
function readTraits(value: unknown, path: string): Trait[] {
  const traits = readArray(value, path).map((item, index) => readEnum<Trait>(item, TRAITS, `${path}[${index}]`));
  if (traits.length > MAX_TRAITS || new Set(traits).size !== traits.length) {
    fail(path, 'save.traits', `до ${MAX_TRAITS} разных черт`, { max: MAX_TRAITS });
  }
  return TRAITS.filter((trait) => traits.includes(trait));
}

function readContract(value: unknown, path: string): Contract {
  const source = readObject(value, path);
  return {
    wage: readInt(source.wage, `${path}.wage`),
    untilSeason: readInt(source.untilSeason, `${path}.untilSeason`),
    ...(source.role === undefined ? {} : { role: readEnum<SquadRole>(source.role, SQUAD_ROLES, `${path}.role`) }),
    ...(source.releaseClause === undefined
      ? {}
      : { releaseClause: readInt(source.releaseClause, `${path}.releaseClause`) }),
  };
}

function readPlayer(value: unknown, path: string): Player {
  const source = readObject(value, path);
  const loan = source.loan;
  const integration = source.integration === undefined ? undefined : readInt(source.integration, `${path}.integration`);
  if (integration !== undefined && (integration < 0 || integration > 1000)) {
    corrupt('save.integration', { path: `${path}.integration` }, `${path}.integration вне 0–1000`);
  }
  if (source.retiring !== undefined && source.retiring !== true) {
    corrupt('save.retiring', { path: `${path}.retiring` }, `${path}.retiring может быть только true`);
  }
  return {
    ...(source.retiring === true ? { retiring: true as const } : {}),
    ...(integration === undefined ? {} : { integration }),
    ...(loan === undefined
      ? {}
      : {
          loan: {
            fromClubId: readString(
              readObject(loan, `${path}.loan`).fromClubId,
              `${path}.loan.fromClubId`,
            ),
          },
        }),
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    nationality: readString(source.nationality, `${path}.nationality`),
    traits: readTraits(source.traits, `${path}.traits`),
    number: readInt(source.number, `${path}.number`),
    age: readInt(source.age, `${path}.age`),
    position: readEnum<Position>(source.position, POSITIONS, `${path}.position`),
    altPositions: readArray(source.altPositions, `${path}.altPositions`).map((item, index) =>
      readEnum<Position>(item, POSITIONS, `${path}.altPositions[${index}]`),
    ),
    attributes: readAttributes(source.attributes, `${path}.attributes`),
    overall: readInt(source.overall, `${path}.overall`),
    potential: readInt(source.potential, `${path}.potential`),
    form: readInt(source.form, `${path}.form`),
    fitness: readInt(source.fitness, `${path}.fitness`),
    morale: readInt(source.morale, `${path}.morale`),
    contract: readContract(source.contract, `${path}.contract`),
    ...(source.sellOn === undefined
      ? {}
      : {
          sellOn: {
            clubId: readString(readObject(source.sellOn, `${path}.sellOn`).clubId, `${path}.sellOn.clubId`),
            pct: readInt(readObject(source.sellOn, `${path}.sellOn`).pct, `${path}.sellOn.pct`),
          },
        }),
    value: readInt(source.value, `${path}.value`),
    injuryDaysLeft: readInt(source.injuryDaysLeft, `${path}.injuryDaysLeft`),
    yellowCards: readInt(source.yellowCards, `${path}.yellowCards`),
    suspendedMatches: readInt(source.suspendedMatches, `${path}.suspendedMatches`),
  };
}

function readTactics(value: unknown, path: string): Tactics {
  const source = readObject(value, path);
  return {
    formation: readEnum(source.formation, FORMATION_IDS, `${path}.formation`),
    lineup: readIds(source.lineup, `${path}.lineup`),
    bench: readIds(source.bench, `${path}.bench`),
  };
}

function readClub(value: unknown, path: string): Club {
  const source = readObject(value, path);
  const budget = readObject(source.budget, `${path}.budget`);
  const squad = readArray(source.squad, `${path}.squad`).map((item, index) => readPlayer(item, `${path}.squad[${index}]`));
  if (!numbersValid({ squad })) {
    fail(`${path}.squad`, 'save.numbers', 'номера игроков 1–99 без повторов');
  }
  return {
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    shortName: readString(source.shortName, `${path}.shortName`),
    reputation: readInt(source.reputation, `${path}.reputation`),
    budget: {
      transfer: readInt(budget.transfer, `${path}.budget.transfer`),
      wage: readInt(budget.wage, `${path}.budget.wage`),
    },
    stadiumCapacity: readInt(source.stadiumCapacity, `${path}.stadiumCapacity`),
    squad,
    tactics: readTactics(source.tactics, `${path}.tactics`),
    trainingFocus: readEnum<TrainingFocusId>(
      source.trainingFocus,
      TRAINING_FOCUS_IDS,
      `${path}.trainingFocus`,
    ),
  };
}

function readDivision(value: unknown, path: string): Division {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    tier: readInt(source.tier, `${path}.tier`),
    clubIds: readArray(source.clubIds, `${path}.clubIds`).map((item, index) =>
      readString(item, `${path}.clubIds[${index}]`),
    ),
    promote: readInt(source.promote, `${path}.promote`),
    relegate: readInt(source.relegate, `${path}.relegate`),
    playoff: readBool(source.playoff, `${path}.playoff`),
  };
}

function readCountry(value: unknown, path: string): Country {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    ...(source.nation === undefined ? {} : { nation: readString(source.nation, `${path}.nation`) }),
    divisions: readArray(source.divisions, `${path}.divisions`).map((item, index) =>
      readDivision(item, `${path}.divisions[${index}]`),
    ),
  };
}

/** Мир сейва; каждый клуб обязан играть ровно в одном дивизионе. */
function readWorld(value: unknown, path: string): World {
  const source = readObject(value, path);
  const world: World = {
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    clubs: readArray(source.clubs, `${path}.clubs`).map((item, index) =>
      readClub(item, `${path}.clubs[${index}]`),
    ),
    countries: readArray(source.countries, `${path}.countries`).map((item, index) =>
      readCountry(item, `${path}.countries[${index}]`),
    ),
    ...(source.languages === undefined
      ? {}
      : {
          languages: readArray(source.languages, `${path}.languages`).map((item, index) => {
            const at = `${path}.languages[${index}]`;
            const one = readObject(item, at);
            return {
              nation: readString(one.nation, `${at}.nation`),
              language: readString(one.language, `${at}.language`),
              ...(one.family === undefined ? {} : { family: readString(one.family, `${at}.family`) }),
            };
          }),
        }),
  };
  const known = new Set(world.clubs.map((club) => club.id));
  const placed = world.countries.flatMap((country) =>
    country.divisions.flatMap((division) => division.clubIds),
  );
  const unknown = placed.find((id) => !known.has(id));
  if (unknown !== undefined) {
    corrupt('save.unknown-club', { club: unknown }, `дивизион ссылается на неизвестный клуб ${unknown}`);
  }
  if (new Set(placed).size !== placed.length || placed.length !== known.size) {
    corrupt('save.club-division', {}, 'клуб должен играть ровно в одном дивизионе');
  }
  return world;
}

function readResult(value: unknown, path: string): MatchResult {
  const source = readObject(value, path);
  return {
    homeGoals: readInt(source.homeGoals, `${path}.homeGoals`),
    awayGoals: readInt(source.awayGoals, `${path}.awayGoals`),
  };
}

function readEvent(value: unknown, path: string): MatchEvent {
  const source = readObject(value, path);
  const assistId = source.assistId;
  const replacedId = source.replacedId;
  const daysOut = source.daysOut;
  return {
    minute: readInt(source.minute, `${path}.minute`),
    kind: readEnum(source.kind, MATCH_EVENT_KINDS, `${path}.kind`),
    clubId: readString(source.clubId, `${path}.clubId`),
    playerId: readString(source.playerId, `${path}.playerId`),
    ...(assistId === undefined ? {} : { assistId: readString(assistId, `${path}.assistId`) }),
    ...(replacedId === undefined
      ? {}
      : { replacedId: readString(replacedId, `${path}.replacedId`) }),
    ...(daysOut === undefined ? {} : { daysOut: readInt(daysOut, `${path}.daysOut`) }),
    homeGoals: readInt(source.homeGoals, `${path}.homeGoals`),
    awayGoals: readInt(source.awayGoals, `${path}.awayGoals`),
  };
}

function readRating(value: unknown, path: string): PlayerRating {
  const source = readObject(value, path);
  return {
    playerId: readString(source.playerId, `${path}.playerId`),
    clubId: readString(source.clubId, `${path}.clubId`),
    minutes: readInt(source.minutes, `${path}.minutes`),
    goals: readInt(source.goals, `${path}.goals`),
    assists: readInt(source.assists, `${path}.assists`),
    rating: readInt(source.rating, `${path}.rating`),
  };
}

function readFixture(value: unknown, path: string): Fixture {
  const source = readObject(value, path);
  const result = source.result;
  const events = source.events;
  const best = source.playerOfMatch;
  const ratings = source.ratings;
  return {
    id: readString(source.id, `${path}.id`),
    competitionId: readString(source.competitionId, `${path}.competitionId`),
    round: readInt(source.round, `${path}.round`),
    ...(source.penalties === undefined ? {} : { penalties: readPenalties(source.penalties, `${path}.penalties`) }),
    date: readInt(source.date, `${path}.date`),
    ...(source.neutral === undefined || !readBool(source.neutral, `${path}.neutral`) ? {} : { neutral: true as const }),
    homeId: readString(source.homeId, `${path}.homeId`),
    awayId: readString(source.awayId, `${path}.awayId`),
    ...(result === undefined ? {} : { result: readResult(result, `${path}.result`) }),
    ...(events === undefined
      ? {}
      : {
          events: readArray(events, `${path}.events`).map((item, index) =>
            readEvent(item, `${path}.events[${index}]`),
          ),
        }),
    ...(best === undefined ? {} : { playerOfMatch: readString(best, `${path}.playerOfMatch`) }),
    ...(ratings === undefined
      ? {}
      : {
          ratings: readArray(ratings, `${path}.ratings`).map((item, index) =>
            readRating(item, `${path}.ratings[${index}]`),
          ),
        }),
    ...(source.stats === undefined ? {} : { stats: readMatchStats(source.stats, `${path}.stats`) }),
  };
}

function readMatchStats(value: unknown, path: string): MatchStats {
  const source = readObject(value, path);
  return {
    homeShots: readInt(source.homeShots, `${path}.homeShots`),
    awayShots: readInt(source.awayShots, `${path}.awayShots`),
    homeOnTarget: readInt(source.homeOnTarget, `${path}.homeOnTarget`),
    awayOnTarget: readInt(source.awayOnTarget, `${path}.awayOnTarget`),
    homePossession: readInt(source.homePossession, `${path}.homePossession`),
  };
}

function readStats(value: unknown, path: string): PlayerSeasonStats {
  const source = readObject(value, path);
  return {
    playerId: readString(source.playerId, `${path}.playerId`),
    clubId: readString(source.clubId, `${path}.clubId`),
    matches: readInt(source.matches, `${path}.matches`),
    minutes: readInt(source.minutes, `${path}.minutes`),
    shots: readInt(source.shots, `${path}.shots`),
    goals: readInt(source.goals, `${path}.goals`),
    assists: readInt(source.assists, `${path}.assists`),
    ratingTotal: readInt(source.ratingTotal, `${path}.ratingTotal`),
    ratedMatches: readInt(source.ratedMatches, `${path}.ratedMatches`),
  };
}

function readOffer(value: unknown, path: string): TransferOffer {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    kind: readEnum<TransferKind>(source.kind, TRANSFER_KINDS, `${path}.kind`),
    playerId: readString(source.playerId, `${path}.playerId`),
    fromClubId: readString(source.fromClubId, `${path}.fromClubId`),
    toClubId: readString(source.toClubId, `${path}.toClubId`),
    fee: readInt(source.fee, `${path}.fee`),
    wage: readInt(source.wage, `${path}.wage`),
    day: readInt(source.day, `${path}.day`),
    ...(source.haggle === undefined ? {} : { haggle: readHaggle(source.haggle, `${path}.haggle`) }),
  };
}

function readHaggle(value: unknown, path: string): OfferHaggle {
  const source = readObject(value, path);
  return { opening: readInt(source.opening, `${path}.opening`), rounds: readInt(source.rounds, `${path}.rounds`) };
}

function readDeal(value: unknown, path: string): TransferDeal {
  const source = readObject(value, path);
  return {
    day: readInt(source.day, `${path}.day`),
    kind: readEnum<TransferKind>(source.kind, TRANSFER_KINDS, `${path}.kind`),
    playerId: readString(source.playerId, `${path}.playerId`),
    playerName: readString(source.playerName, `${path}.playerName`),
    fromClubId: readString(source.fromClubId, `${path}.fromClubId`),
    toClubId: readString(source.toClubId, `${path}.toClubId`),
    fee: readInt(source.fee, `${path}.fee`),
    wage: readInt(source.wage, `${path}.wage`),
    ...(source.terms === undefined ? {} : { terms: readTerms(source.terms, `${path}.terms`) }),
  };
}

function readTerms(value: unknown, path: string): DealTerms {
  const source = readObject(value, path);
  return {
    untilSeason: readInt(source.untilSeason, `${path}.untilSeason`),
    role: readEnum<SquadRole>(source.role, SQUAD_ROLES, `${path}.role`),
    ...(source.releaseClause === undefined
      ? {}
      : { releaseClause: readInt(source.releaseClause, `${path}.releaseClause`) }),
    sellOnPct: readInt(source.sellOnPct, `${path}.sellOnPct`),
    bonus: readInt(source.bonus, `${path}.bonus`),
  };
}

function readTalk(value: unknown, path: string): Talk {
  const source = readObject(value, path);
  const optional = (key: 'counterFee' | 'counterSellOnPct' | 'agreedFee' | 'blockedUntil' | 'demand') =>
    source[key] === undefined ? {} : { [key]: readInt(source[key], `${path}.${key}`) };
  return {
    id: readString(source.id, `${path}.id`),
    kind: readEnum<TransferKind>(source.kind, TRANSFER_KINDS, `${path}.kind`),
    playerId: readString(source.playerId, `${path}.playerId`),
    fromClubId: readString(source.fromClubId, `${path}.fromClubId`),
    stage: readEnum<TalkStage>(source.stage, TALK_STAGES, `${path}.stage`),
    rounds: readInt(source.rounds, `${path}.rounds`),
    sellOnPct: readInt(source.sellOnPct, `${path}.sellOnPct`),
    ...optional('counterFee'),
    ...optional('counterSellOnPct'),
    ...optional('agreedFee'),
    ...optional('blockedUntil'),
    ...optional('demand'),
  };
}

function readTransferState(value: unknown, path: string): TransferState {
  const source = readObject(value, path);
  const ids = (key: 'blocked' | 'saleList' | 'loanList') =>
    readArray(source[key], `${path}.${key}`).map((item, index) => readString(item, `${path}.${key}[${index}]`));
  return {
    incoming: readArray(source.incoming, `${path}.incoming`).map((item, index) =>
      readOffer(item, `${path}.incoming[${index}]`),
    ),
    deals: readArray(source.deals, `${path}.deals`).map((item, index) =>
      readDeal(item, `${path}.deals[${index}]`),
    ),
    nextOfferNo: readInt(source.nextOfferNo, `${path}.nextOfferNo`),
    talks: readArray(source.talks, `${path}.talks`).map((item, index) => readTalk(item, `${path}.talks[${index}]`)),
    blocked: ids('blocked'),
    saleList: ids('saleList'),
    loanList: ids('loanList'),
  };
}

function readLetter(value: unknown, path: string): Letter {
  const source = readObject(value, path);
  const optional = <T>(key: string, read: (item: unknown, at: string) => T): Partial<Record<string, T>> =>
    source[key] === undefined ? {} : { [key]: read(source[key], `${path}.${key}`) };
  return {
    id: readString(source.id, `${path}.id`),
    day: readInt(source.day, `${path}.day`),
    kind: readEnum<MailKind>(source.kind, MAIL_KINDS, `${path}.kind`),
    read: readBool(source.read, `${path}.read`),
    ...optional('clubId', readString),
    ...optional('playerId', readString),
    ...optional('playerName', readString),
    ...optional('offerId', readString),
    ...optional('fixtureId', readString),
    ...optional('value', readInt),
    ...optional('careerEvent', (item, at) =>
      readEnum<CareerEventKind>(item, CAREER_EVENT_KINDS, at),
    ),
    ...optional('departure', (item, at) =>
      readEnum<DepartureReason>(item, DEPARTURE_REASONS, at),
    ),
    ...optional('window', (item, at) => readEnum<TransferWindow>(item, TRANSFER_WINDOWS, at)),
    ...optional('position', (item, at) => readEnum<Position>(item, POSITIONS, at)),
    ...(source.loan === true ? { loan: true as const } : {}),
    ...optional('dueDay', readInt),
    ...optional('resolution', (item, at) =>
      readEnum<MailResolution>(item, MAIL_RESOLUTIONS, at),
    ),
    ...optional('match', readLetterMatch),
  };
}

function readLetterMatch(value: unknown, path: string): LetterMatch {
  const source = readObject(value, path);
  return {
    homeId: readString(source.homeId, `${path}.homeId`),
    awayId: readString(source.awayId, `${path}.awayId`),
    round: readInt(source.round, `${path}.round`),
    ...(source.result === undefined ? {} : { result: readResult(source.result, `${path}.result`) }),
    ...(source.penalties === undefined ? {} : { penalties: readPenalties(source.penalties, `${path}.penalties`) }),
    ...(source.final === undefined || !readBool(source.final, `${path}.final`) ? {} : { final: true }),
  };
}

function readRequest(value: unknown, path: string): PlayerRequest {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    playerId: readString(source.playerId, `${path}.playerId`),
    day: readInt(source.day, `${path}.day`),
  };
}

function readPledge(value: unknown, path: string): Pledge {
  const source = readObject(value, path);
  return {
    playerId: readString(source.playerId, `${path}.playerId`),
    deadlineRound: readInt(source.deadlineRound, `${path}.deadlineRound`),
    starts: readInt(source.starts, `${path}.starts`),
  };
}

function readConference(value: unknown, path: string): PressConference {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    fixtureId: readString(source.fixtureId, `${path}.fixtureId`),
    questions: readArray(source.questions, `${path}.questions`).map((item, index) =>
      readPressQuestion(item, `${path}.questions[${index}]`),
    ),
    answers: readArray(source.answers, `${path}.answers`).map((item, index) =>
      readEnum<PressAnswer>(item, PRESS_ANSWERS, `${path}.answers[${index}]`),
    ),
  };
}

function readPressQuestion(value: unknown, path: string): PressQuestion {
  const source = readObject(value, path);
  return {
    topic: readEnum<PressTopic>(source.topic, PRESS_TOPICS, `${path}.topic`),
    ...(source.playerId === undefined ? {} : { playerId: readString(source.playerId, `${path}.playerId`) }),
    ...(source.playerName === undefined ? {} : { playerName: readString(source.playerName, `${path}.playerName`) }),
    ...(source.clubId === undefined ? {} : { clubId: readString(source.clubId, `${path}.clubId`) }),
    ...(source.value === undefined ? {} : { value: readInt(source.value, `${path}.value`) }),
  };
}

function readMail(value: unknown, path: string): MailState {
  const source = readObject(value, path);
  return {
    letters: readArray(source.letters, `${path}.letters`).map((item, index) =>
      readLetter(item, `${path}.letters[${index}]`),
    ),
    nextNo: readInt(source.nextNo, `${path}.nextNo`),
  };
}

function readAward(value: unknown, path: string): AwardEntry {
  const source = readObject(value, path);
  return {
    playerId: readString(source.playerId, `${path}.playerId`),
    playerName: readString(source.playerName, `${path}.playerName`),
    clubId: readString(source.clubId, `${path}.clubId`),
    value: readInt(source.value, `${path}.value`),
  };
}

function readDeparture(value: unknown, path: string): Departure {
  const source = readObject(value, path);
  return {
    playerId: readString(source.playerId, `${path}.playerId`),
    playerName: readString(source.playerName, `${path}.playerName`),
    clubId: readString(source.clubId, `${path}.clubId`),
    age: readInt(source.age, `${path}.age`),
    reason: readEnum<DepartureReason>(source.reason, DEPARTURE_REASONS, `${path}.reason`),
  };
}

function readMove(value: unknown, path: string): DivisionMove {
  const source = readObject(value, path);
  return {
    clubId: readString(source.clubId, `${path}.clubId`),
    fromDivisionId: readString(source.fromDivisionId, `${path}.fromDivisionId`),
    toDivisionId: readString(source.toDivisionId, `${path}.toDivisionId`),
    kind: readEnum<DivisionMoveKind>(source.kind, DIVISION_MOVE_KINDS, `${path}.kind`),
  };
}

function readPlayoff(value: unknown, path: string): PlayoffMatch {
  const source = readObject(value, path);
  const penalties = source.penalties;
  return {
    divisionId: readString(source.divisionId, `${path}.divisionId`),
    stage: readEnum<PlayoffStage>(source.stage, PLAYOFF_STAGES, `${path}.stage`),
    homeId: readString(source.homeId, `${path}.homeId`),
    awayId: readString(source.awayId, `${path}.awayId`),
    result: readResult(source.result, `${path}.result`),
    ...(penalties === undefined
      ? {}
      : {
          penalties: {
            home: readInt(readObject(penalties, `${path}.penalties`).home, `${path}.penalties.home`),
            away: readInt(readObject(penalties, `${path}.penalties`).away, `${path}.penalties.away`),
          },
        }),
    winnerId: readString(source.winnerId, `${path}.winnerId`),
  };
}

function readSummary(value: unknown, path: string): SeasonSummary {
  const source = readObject(value, path);
  const topScorer = source.topScorer;
  const bestPlayer = source.bestPlayer;
  return {
    seasonNo: readInt(source.seasonNo, `${path}.seasonNo`),
    championClubId: readString(source.championClubId, `${path}.championClubId`),
    championPoints: readInt(source.championPoints, `${path}.championPoints`),
    managedClubId: readString(source.managedClubId, `${path}.managedClubId`),
    managedPlace: readInt(source.managedPlace, `${path}.managedPlace`),
    ...(topScorer === undefined
      ? {}
      : { topScorer: readAward(topScorer, `${path}.topScorer`) }),
    ...(bestPlayer === undefined
      ? {}
      : { bestPlayer: readAward(bestPlayer, `${path}.bestPlayer`) }),
    departures: readArray(source.departures, `${path}.departures`).map((item, index) =>
      readDeparture(item, `${path}.departures[${index}]`),
    ),
    reputationUp: readIds(source.reputationUp, `${path}.reputationUp`),
    reputationDown: readIds(source.reputationDown, `${path}.reputationDown`),
    recruits: readInt(source.recruits, `${path}.recruits`),
    ...(source.cupWinnerId === undefined
      ? {}
      : { cupWinnerId: readString(source.cupWinnerId, `${path}.cupWinnerId`) }),
    moves: readArray(source.moves, `${path}.moves`).map((item, index) =>
      readMove(item, `${path}.moves[${index}]`),
    ),
    playoffs: readArray(source.playoffs, `${path}.playoffs`).map((item, index) =>
      readPlayoff(item, `${path}.playoffs[${index}]`),
    ),
    ...(source.goals === undefined
      ? {}
      : {
          goals: readArray(source.goals, `${path}.goals`).map((item, index) => {
            const at = `${path}.goals[${index}]`;
            const one = readObject(item, at);
            return { goal: readGoal(one.goal, `${at}.goal`), met: readBool(one.met, `${at}.met`) };
          }),
        }),
    ...(source.growth === undefined
      ? {}
      : {
          growth: readArray(source.growth, `${path}.growth`).map((item, index) => {
            const at = `${path}.growth[${index}]`;
            const one = readObject(item, at);
            return {
              playerId: readString(one.playerId, `${at}.playerId`),
              playerName: readString(one.playerName, `${at}.playerName`),
              age: readInt(one.age, `${at}.age`),
              before: readInt(one.before, `${at}.before`),
              after: readInt(one.after, `${at}.after`),
            };
          }),
        }),
  };
}

function readCupTie(value: unknown, path: string): CupTie {
  const source = readObject(value, path);
  const result = source.result;
  const penalties = source.penalties;
  const winnerId = source.winnerId;
  return {
    id: readString(source.id, `${path}.id`),
    round: readInt(source.round, `${path}.round`),
    date: readInt(source.date, `${path}.date`),
    homeId: readString(source.homeId, `${path}.homeId`),
    awayId: readString(source.awayId, `${path}.awayId`),
    ...(result === undefined ? {} : { result: readResult(result, `${path}.result`) }),
    ...(penalties === undefined
      ? {}
      : {
          penalties: {
            home: readInt(readObject(penalties, `${path}.penalties`).home, `${path}.penalties.home`),
            away: readInt(readObject(penalties, `${path}.penalties`).away, `${path}.penalties.away`),
          },
        }),
    ...(winnerId === undefined ? {} : { winnerId: readString(winnerId, `${path}.winnerId`) }),
  };
}

function readPenalties(value: unknown, path: string): PenaltyScore {
  const source = readObject(value, path);
  return {
    home: readInt(source.home, `${path}.home`),
    away: readInt(source.away, `${path}.away`),
  };
}

function readCup(value: unknown, path: string): CupState {
  const source = readObject(value, path);
  const winnerId = source.winnerId;
  return {
    kind: readEnum<CupKind>(source.kind, CUP_KINDS, `${path}.kind`),
    countryId: readString(source.countryId, `${path}.countryId`),
    entrants: readInt(source.entrants, `${path}.entrants`),
    ties: readArray(source.ties, `${path}.ties`).map((item, index) =>
      readCupTie(item, `${path}.ties[${index}]`),
    ),
    byes: readIds(source.byes, `${path}.byes`),
    ...(winnerId === undefined ? {} : { winnerId: readString(winnerId, `${path}.winnerId`) }),
  };
}

function readObjective(value: unknown, path: string): CareerObjective {
  const source = readObject(value, path);
  return {
    seasonNo: readInt(source.seasonNo, `${path}.seasonNo`),
    clubId: readString(source.clubId, `${path}.clubId`),
    targetPlace: readInt(source.targetPlace, `${path}.targetPlace`),
    ...(source.europeStage === undefined
      ? {}
      : { europeStage: readEnum<KnockoutStage>(source.europeStage, KNOCKOUT_STAGES, `${path}.europeStage`) }),
    ...(source.goals === undefined
      ? {}
      : { goals: readArray(source.goals, `${path}.goals`).map((item, index) => readGoal(item, `${path}.goals[${index}]`)) }),
  };
}

function readGoal(value: unknown, path: string): BoardGoal {
  const source = readObject(value, path);
  return {
    kind: readEnum<GoalKind>(source.kind, GOAL_KINDS, `${path}.kind`),
    importance: readEnum<GoalImportance>(source.importance, GOAL_IMPORTANCE, `${path}.importance`),
    target: readInt(source.target, `${path}.target`),
    ...(source.nation === undefined ? {} : { nation: readString(source.nation, `${path}.nation`) }),
  };
}

function readCareerEvent(value: unknown, path: string): CareerEvent {
  const source = readObject(value, path);
  return {
    seasonNo: readInt(source.seasonNo, `${path}.seasonNo`),
    kind: readEnum<CareerEventKind>(source.kind, CAREER_EVENT_KINDS, `${path}.kind`),
    clubId: readString(source.clubId, `${path}.clubId`),
    trust: readInt(source.trust, `${path}.trust`),
  };
}

function readJobOffer(value: unknown, path: string): JobOffer {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    clubId: readString(source.clubId, `${path}.clubId`),
    seasonNo: readInt(source.seasonNo, `${path}.seasonNo`),
    targetPlace: readInt(source.targetPlace, `${path}.targetPlace`),
  };
}

function readManager(value: unknown, path: string): Manager {
  const source = readObject(value, path);
  return {
    name: readString(source.name, `${path}.name`),
    nationality: readEnum<ManagerNationality>(
      source.nationality,
      MANAGER_NATIONALITIES,
      `${path}.nationality`,
    ),
    avatar: readEnum<ManagerAvatar>(source.avatar, MANAGER_AVATARS, `${path}.avatar`),
    age: readInt(source.age, `${path}.age`),
    style: readEnum<ManagerStyle>(source.style, MANAGER_STYLES, `${path}.style`),
  };
}

function readCareerState(value: unknown, path: string): CareerState {
  const source = readObject(value, path);
  return {
    manager: readManager(source.manager, `${path}.manager`),
    employed: readBool(source.employed, `${path}.employed`),
    trust: readInt(source.trust, `${path}.trust`),
    reputation: readInt(source.reputation, `${path}.reputation`),
    objective: readObjective(source.objective, `${path}.objective`),
    events: readArray(source.events, `${path}.events`).map((item, index) =>
      readCareerEvent(item, `${path}.events[${index}]`),
    ),
    offers: readArray(source.offers, `${path}.offers`).map((item, index) =>
      readJobOffer(item, `${path}.offers[${index}]`),
    ),
    nextJobNo: readInt(source.nextJobNo, `${path}.nextJobNo`),
  };
}

function readLiveMove(value: unknown, path: string): LiveMove {
  const source = readObject(value, path);
  const kind = readEnum<LiveMoveKind>(source.kind, LIVE_MOVE_KINDS, `${path}.kind`);
  const minute = readInt(source.minute, `${path}.minute`);
  if (kind === 'formation') {
    return {
      kind,
      minute,
      formationId: readEnum(source.formationId, FORMATION_IDS, `${path}.formationId`),
    };
  }
  if (kind === 'assistant') {
    return { kind, minute };
  }
  return {
    kind,
    minute,
    slot: readInt(source.slot, `${path}.slot`),
    benchIndex: readInt(source.benchIndex, `${path}.benchIndex`),
  };
}

/** Недоигранный матч из сейва: сам матч восстанавливается переигрыванием. */
export function readLiveSnapshot(value: unknown, path: string): LiveSnapshot {
  const source = readObject(value, path);
  return {
    fixtureId: readString(source.fixtureId, `${path}.fixtureId`),
    minute: readInt(source.minute, `${path}.minute`),
    moves: readArray(source.moves, `${path}.moves`).map((item, index) =>
      readLiveMove(item, `${path}.moves[${index}]`),
    ),
  };
}

function readMission(value: unknown, path: string): ScoutMission {
  const source = readObject(value, path);
  return {
    nation: readString(source.nation, `${path}.nation`),
    group: readEnum(source.group, SCOUT_GROUPS, `${path}.group`),
    startDay: readInt(source.startDay, `${path}.startDay`),
    endDay: readInt(source.endDay, `${path}.endDay`),
  };
}

function readScout(value: unknown, path: string): YouthScout {
  const source = readObject(value, path);
  return {
    id: readString(source.id, `${path}.id`),
    name: readString(source.name, `${path}.name`),
    nationality: readString(source.nationality, `${path}.nationality`),
    experience: readInt(source.experience, `${path}.experience`),
    judgement: readInt(source.judgement, `${path}.judgement`),
    ...(source.mission === undefined ? {} : { mission: readMission(source.mission, `${path}.mission`) }),
  };
}

function readProspect(value: unknown, path: string): Prospect {
  const source = readObject(value, path);
  const prospect: Prospect = {
    player: readPlayer(source.player, `${path}.player`),
    status: readEnum(source.status, PROSPECT_STATUSES, `${path}.status`),
    scoutId: readString(source.scoutId, `${path}.scoutId`),
    reportDay: readInt(source.reportDay, `${path}.reportDay`),
    potentialLow: readInt(source.potentialLow, `${path}.potentialLow`),
    potentialHigh: readInt(source.potentialHigh, `${path}.potentialHigh`),
  };
  if (prospect.potentialLow > prospect.potentialHigh) {
    corrupt('save.potential', { path }, `${path} — диапазон потенциала перевёрнут`);
  }
  return prospect;
}

function readScouting(value: unknown, path: string): ScoutingState {
  const source = readObject(value, path);
  return {
    scouts: readArray(source.scouts, `${path}.scouts`).map((item, index) => {
      const scout = readObject(item, `${path}.scouts[${index}]`);
      const at = `${path}.scouts[${index}]`;
      return {
        id: readString(scout.id, `${at}.id`),
        name: readString(scout.name, `${at}.name`),
        nationality: readString(scout.nationality, `${at}.nationality`),
        level: readInt(scout.level, `${at}.level`),
        ...(scout.playerId === undefined ? {} : { playerId: readString(scout.playerId, `${at}.playerId`) }),
      };
    }),
    knowledge: readArray(source.knowledge, `${path}.knowledge`).map((item, index) => {
      const one = readObject(item, `${path}.knowledge[${index}]`);
      return {
        playerId: readString(one.playerId, `${path}.knowledge[${index}].playerId`),
        pct: readInt(one.pct, `${path}.knowledge[${index}].pct`),
      };
    }),
    nextNo: readInt(source.nextNo, `${path}.nextNo`),
  };
}

function readDevelopment(value: unknown, path: string): DevelopmentState {
  const source = readObject(value, path);
  return {
    plans: readArray(source.plans, `${path}.plans`).map((item, index) => {
      const at = `${path}.plans[${index}]`;
      const plan = readObject(item, at);
      return {
        playerId: readString(plan.playerId, `${at}.playerId`),
        focus: readEnum<AttributeKey>(plan.focus, ATTRIBUTE_KEYS, `${at}.focus`),
        intensity: readEnum<DevIntensity>(plan.intensity, DEV_INTENSITIES, `${at}.intensity`),
        xp: readInt(plan.xp, `${at}.xp`),
        ...(plan.position === undefined ? {} : { position: readEnum<Position>(plan.position, POSITIONS, `${at}.position`) }),
        retrain: readInt(plan.retrain, `${at}.retrain`),
      };
    }),
  };
}

function readContracts(value: unknown, path: string): ContractsState {
  const source = readObject(value, path);
  return {
    talks: readArray(source.talks, `${path}.talks`).map((item, index) => {
      const at = `${path}.talks[${index}]`;
      const talk = readObject(item, at);
      return {
        playerId: readString(talk.playerId, `${at}.playerId`),
        rounds: readInt(talk.rounds, `${at}.rounds`),
        ...(talk.blockedUntil === undefined ? {} : { blockedUntil: readInt(talk.blockedUntil, `${at}.blockedUntil`) }),
      };
    }),
    pre: readArray(source.pre, `${path}.pre`).map((item, index) => {
      const at = `${path}.pre[${index}]`;
      const pre = readObject(item, at);
      return {
        playerId: readString(pre.playerId, `${at}.playerId`),
        playerName: readString(pre.playerName, `${at}.playerName`),
        fromClubId: readString(pre.fromClubId, `${at}.fromClubId`),
        toClubId: readString(pre.toClubId, `${at}.toClubId`),
        day: readInt(pre.day, `${at}.day`),
        wage: readInt(pre.wage, `${at}.wage`),
        role: readEnum<SquadRole>(pre.role, SQUAD_ROLES, `${at}.role`),
        untilSeason: readInt(pre.untilSeason, `${at}.untilSeason`),
        ...(pre.releaseClause === undefined ? {} : { releaseClause: readInt(pre.releaseClause, `${at}.releaseClause`) }),
      };
    }),
  };
}

function readAcademy(value: unknown, path: string): AcademyState {
  const source = readObject(value, path);
  return {
    scouts: readArray(source.scouts, `${path}.scouts`).map((item, index) => readScout(item, `${path}.scouts[${index}]`)),
    prospects: readArray(source.prospects, `${path}.prospects`).map((item, index) =>
      readProspect(item, `${path}.prospects[${index}]`),
    ),
    nextNo: readInt(source.nextNo, `${path}.nextNo`),
  };
}

/** Состояние сезона из разобранного JSON. */
export function readSeasonState(value: unknown, path: string): SeasonState {
  const source = readObject(value, path);
  const world = readWorld(source.world, `${path}.world`);
  const cups = readArray(source.cups, `${path}.cups`).map((item, index) => readCup(item, `${path}.cups[${index}]`));
  const countryIds = new Set(world.countries.map((country) => country.id));
  const stray = cups.find((cup) => !countryIds.has(cup.countryId));
  if (stray !== undefined) {
    corrupt('save.unknown-country', { country: stray.countryId }, `кубок ссылается на неизвестную страну ${stray.countryId}`);
  }
  return {
    world,
    fixtures: readArray(source.fixtures, `${path}.fixtures`).map((item, index) =>
      readFixture(item, `${path}.fixtures[${index}]`),
    ),
    nextRound: readInt(source.nextRound, `${path}.nextRound`),
    date: readInt(source.date, `${path}.date`),
    rngState: readInt(source.rngState, `${path}.rngState`),
    playerStats: readArray(source.playerStats, `${path}.playerStats`).map((item, index) =>
      readStats(item, `${path}.playerStats[${index}]`),
    ),
    managedClubId: readString(source.managedClubId, `${path}.managedClubId`),
    transfer: readTransferState(source.transfer, `${path}.transfer`),
    seasonNo: readInt(source.seasonNo, `${path}.seasonNo`),
    history: readArray(source.history, `${path}.history`).map((item, index) =>
      readSummary(item, `${path}.history[${index}]`),
    ),
    career: readCareerState(source.career, `${path}.career`),
    mail: readMail(source.mail, `${path}.mail`),
    requests: readArray(source.requests, `${path}.requests`).map((item, index) =>
      readRequest(item, `${path}.requests[${index}]`),
    ),
    pledges: readArray(source.pledges, `${path}.pledges`).map((item, index) =>
      readPledge(item, `${path}.pledges[${index}]`),
    ),
    conferences: readArray(source.conferences, `${path}.conferences`).map((item, index) =>
      readConference(item, `${path}.conferences[${index}]`),
    ),
    cups,
    ...(source.europe === undefined ? {} : { europe: readEurope(source.europe, `${path}.europe`, world) }),
    academy: readAcademy(source.academy, `${path}.academy`),
    shortlist: readIds(source.shortlist, `${path}.shortlist`),
    scouting: readScouting(source.scouting, `${path}.scouting`),
    development: readDevelopment(source.development, `${path}.development`),
    contracts: readContracts(source.contracts, `${path}.contracts`),
    freeAgents: readArray(source.freeAgents, `${path}.freeAgents`).map((item, index) => {
      const at = `${path}.freeAgents[${index}]`;
      const agent = readObject(item, at);
      return { player: readPlayer(agent.player, `${at}.player`), since: readInt(agent.since, `${at}.since`) };
    }),
    finance: {
      entries: readArray(readObject(source.finance, `${path}.finance`).entries, `${path}.finance.entries`).map((item, index) => {
        const at = `${path}.finance.entries[${index}]`;
        const entry = readObject(item, at);
        return {
          day: readInt(entry.day, `${at}.day`),
          kind: readEnum<FinanceKind>(entry.kind, FINANCE_KINDS, `${at}.kind`),
          amount: readInt(entry.amount, `${at}.amount`),
        };
      }),
    },
  };
}

function readDays(value: unknown, path: string): number[] {
  return readArray(value, path).map((item, index) => readInt(item, `${path}[${index}]`));
}

function readEuroCup(value: unknown, path: string, world: World): EuroCup {
  const source = readObject(value, path);
  const dates = readObject(source.dates, `${path}.dates`);
  const knockout = readObject(dates.knockout, `${path}.dates.knockout`);
  const known = new Set(world.clubs.map((club) => club.id));
  const countries = new Set(world.countries.map((country) => country.id));
  const entrants = readArray(source.entrants, `${path}.entrants`).map((item, index) => {
    const entrant = readObject(item, `${path}.entrants[${index}]`);
    const clubId = readString(entrant.clubId, `${path}.entrants[${index}].clubId`);
    const countryId = readString(entrant.countryId, `${path}.entrants[${index}].countryId`);
    if (!known.has(clubId) || !countries.has(countryId)) {
      corrupt('save.euro-club', { club: clubId }, `участник еврокубка ${clubId} вне мира`);
    }
    return { clubId, countryId };
  });
  const seeds = source.seeds;
  const winnerId = source.winnerId;
  return {
    id: readString(source.id, `${path}.id`),
    entrants,
    dates: {
      league: readDays(dates.league, `${path}.dates.league`),
      knockout: Object.fromEntries(
        KNOCKOUT_STAGES.map((stage) => [stage, readDays(knockout[stage], `${path}.dates.knockout.${stage}`)]),
      ) as Record<KnockoutStage, number[]>,
    },
    fixtures: readArray(source.fixtures, `${path}.fixtures`).map((item, index) =>
      readFixture(item, `${path}.fixtures[${index}]`),
    ),
    ...(seeds === undefined ? {} : { seeds: readIds(seeds, `${path}.seeds`) }),
    ...(winnerId === undefined ? {} : { winnerId: readString(winnerId, `${path}.winnerId`) }),
  };
}

function readEurope(value: unknown, path: string, world: World): EuropeState {
  const source = readObject(value, path);
  return {
    ...(source.main === undefined ? {} : { main: readEuroCup(source.main, `${path}.main`, world) }),
    ...(source.second === undefined ? {} : { second: readEuroCup(source.second, `${path}.second`, world) }),
    coefficients: readArray(source.coefficients, `${path}.coefficients`).map((item, index) => {
      const one = readObject(item, `${path}.coefficients[${index}]`);
      return {
        countryId: readString(one.countryId, `${path}.coefficients[${index}].countryId`),
        seasons: readDays(one.seasons, `${path}.coefficients[${index}].seasons`),
      };
    }),
  };
}
