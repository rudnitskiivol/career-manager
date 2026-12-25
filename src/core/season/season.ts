/**
 * Состояние сезона: календарь, номер следующего тура и состояние PRNG.
 * Функции чистые: каждый шаг возвращает новое состояние, вход не меняется.
 * Состояние PRNG хранится числом, поэтому сезон продолжается после загрузки сейва.
 */
import { preContractDay } from './renewal.ts';
import type {
  Club,
  ClubId,
  Division,
  Fixture,
  FixtureId,
  League,
  PlayerId,
  Tactics,
  TrainingFocusId,
  World,
} from '../model/types.ts';
import { withNumber } from '../model/numbers.ts';
import { allDivisions, checkWorld, countryOf, divisionClubs, divisionOf, worldOfLeague } from '../world/world.ts';
import { divisionTransferBudget } from '../model/generate.ts';
import type { Rng } from '../random/rng.ts';
import { createRng } from '../random/rng.ts';
import { withTactics } from '../tactics/lineup.ts';
import { fixturesOfRound, roundCount } from '../league/schedule.ts';
import type { TableRow } from '../league/table.ts';
import { computeTable, tablePosition } from '../league/table.ts';
import type { CareerState } from '../career/types.ts';
import type { Manager, ManagerStyle } from '../career/manager.ts';
import { applyStyleToClub } from '../career/manager.ts';
import { startCareer } from '../career/job.ts';
import { matchOutcome, roundTrustDelta, seasonBaseTrust, withTrust } from '../career/trust.ts';
import type { MatchReport } from '../match/minutes.ts';
import { simulateFixtureReports } from '../match/minutes.ts';
import { simulateQuickFixtures } from '../match/quick.ts';
import { matchRatings, playerOfMatch, positionsOf } from '../match/ratings.ts';
import { matchStats, reportStory } from '../match/story.ts';
import type { PlayerSeasonStats } from './stats.ts';
import { mergePlayerStats } from './stats.ts';
import { applyMatchFitness } from './fitness.ts';
import { applyMatchIntegration } from '../chemistry/chemistry.ts';
import { applyMatchHealth } from './discipline.ts';
import { applyMatchForm } from './form.ts';
import { applyMatchMorale } from './morale.ts';
import type { TransferState } from '../transfer/types.ts';
import { EMPTY_TRANSFER_STATE } from '../transfer/types.ts';
import type { SeasonSummary } from '../offseason/summary.ts';
import { seasonStartDay } from '../time/date.ts';
import type { MailState } from './mail.ts';
import type { Pledge, PlayerRequest } from './pledges.ts';
import type { PressConference } from './press.ts';
import type { CupKind, CupState } from './cup.ts';
import { scheduleSeason } from './calendar.ts';
import type { EuropeState } from '../europe/season.ts';
import type { AcademyState } from '../academy/academy.ts';
import { EMPTY_ACADEMY } from '../academy/academy.ts';
import type { ScoutingState } from '../scouting/scouting.ts';
import { EMPTY_SCOUTING } from '../scouting/scouting.ts';
import type { DevelopmentState } from '../development/development.ts';
import { EMPTY_DEVELOPMENT } from '../development/development.ts';
import type { ContractsState } from './renewal.ts';
import { EMPTY_CONTRACTS } from './renewal.ts';
import type { FreeAgent } from './freeAgents.ts';
import type { FinanceState } from './finance.ts';
import { earnedEntry, EMPTY_FINANCE, gateEarnings, withEntries } from './finance.ts';
import type { Earnings } from '../europe/rewards.ts';
import { europeEntryEarnings, europeFinished, startEurope } from '../europe/season.ts';
import type { CountryCoefficient } from '../europe/places.ts';
import { payEarnings, withEuropeGoal } from '../europe/rewards.ts';
import { keeperOf, shootout } from './cup.ts';
import { isPlayoffFixture, newPlayoffFixtures, playoffCompetitionId, playoffLetters } from './playoffs.ts';
import { settlePledges, sidelinedPlayers } from './pledges.ts';
import { careerLetters, EMPTY_MAIL, matchDayLetters, objectiveLetter, sendMail } from './mail.ts';

export interface SeasonState {
  /** Страны, дивизионы и все клубы карьеры. */
  readonly world: World;
  readonly fixtures: readonly Fixture[];
  /** Номер тура, который будет сыгран следующим; больше числа туров — сезон окончен. */
  readonly nextRound: number;
  /** Текущий игровой день, см. `time/date.ts`. */
  readonly date: number;
  readonly rngState: number;
  /** Статистика игроков по сыгранным матчам. */
  readonly playerStats: readonly PlayerSeasonStats[];
  /** Клуб под управлением игрока: по его составу приходят входящие предложения. */
  readonly managedClubId: ClubId;
  readonly transfer: TransferState;
  /** Номер текущего сезона карьеры, начиная с 1. */
  readonly seasonNo: number;
  /** Итоги завершённых сезонов в порядке от первого к последнему. */
  readonly history: readonly SeasonSummary[];
  /** Совет и карьера тренера: задача, доверие, предложения работы. */
  readonly career: CareerState;
  /** Почта тренера за всю карьеру. */
  readonly mail: MailState;
  /** Просьбы игроков о месте в составе, ждущие ответа. */
  readonly requests: readonly PlayerRequest[];
  /** Действующие обещания тренера. */
  readonly pledges: readonly Pledge[];
  /** Пресс-конференции, ждущие ответа тренера. */
  readonly conferences: readonly PressConference[];
  /**
   * Кубки сезона по странам: у каждой кубок страны и, если в ней хотя бы два
   * дивизиона, кубок лиги. Сетка, сыгранные пары, победитель.
   */
  readonly cups: readonly CupState[];
  /** Еврокубки и коэффициенты стран; в мире из одной страны их нет. */
  readonly europe?: EuropeState;
  /** Молодёжная академия и скауты клуба тренера. */
  readonly academy: AcademyState;
  /** Шортлист тренера: игроки на заметке, в порядке добавления. */
  readonly shortlist: readonly PlayerId[];
  /** Скаутская сеть: скауты рынка и знание о чужих игроках. */
  readonly scouting: ScoutingState;
  /** Планы развития игроков клуба тренера. */
  readonly development: DevelopmentState;
  /** Продления своих игроков и предконтракты до межсезонья. */
  readonly contracts: ContractsState;
  /** Свободные агенты: игроки без контракта, сильнейшие первыми. */
  readonly freeAgents: readonly FreeAgent[];
  /** Движение денег клуба тренера за сезон. */
  readonly finance: FinanceState;
}

/**
 * Клуб под рукой тренера; пустая строка — тренер уволен, и его бывший клуб
 * живёт как клуб ИИ: продлевает, покупает и продаёт сам.
 */
export function controlledClubId(state: SeasonState): ClubId {
  return state.career.employed ? state.managedClubId : '';
}

/** Кубок вида `kind` в стране клуба; кубка лиги у страны из одного дивизиона нет. */
export function clubCup(state: SeasonState, kind: CupKind, clubId: ClubId = state.managedClubId): CupState | undefined {
  const countryId = countryOf(state.world, clubId).id;
  return state.cups.find((cup) => cup.kind === kind && cup.countryId === countryId);
}

/**
 * Календарь от seed; результатов ещё нет. Переданный тренер задаёт клубу
 * стартовую формацию и акцент тренировок по своему стилю; без тренера клуб
 * остаётся с тактикой генератора.
 */
export function createSeason(
  source: League | World,
  seed: number,
  managedClubId?: ClubId,
  seasonNo = 1,
  manager?: Partial<Manager>,
  coefficients: readonly CountryCoefficient[] = [],
): SeasonState {
  const base = withDivisionBudgets('countries' in source ? source : worldOfLeague(source));
  checkWorld(base);
  const rng = createRng(seed);
  const first = base.clubs[0];
  if (first === undefined) {
    throw new Error('В лиге нет клубов');
  }
  const { fixtures, cups } = scheduleSeason(base, rng, seasonNo);
  const europe = startEurope(base, seasonNo, rng, coefficients);
  const clubId = managedClubId ?? first.id;
  const career = startCareer(base, clubId, seasonNo, manager);
  const world: World =
    manager === undefined
      ? base
      : {
          ...base,
          clubs: base.clubs.map((club) =>
            club.id === clubId ? applyStyleToClub(club, career.manager.style) : club,
          ),
        };
  const season: SeasonState = {
    world: payEarnings(world, europeEntryEarnings(europe)),
    fixtures,
    nextRound: 1,
    date: seasonStartDay(seasonNo),
    rngState: rng.getState(),
    playerStats: [],
    managedClubId: clubId,
    transfer: EMPTY_TRANSFER_STATE,
    seasonNo,
    history: [],
    career: withEuropeGoal(career, europe),
    mail: EMPTY_MAIL,
    requests: [],
    pledges: [],
    conferences: [],
    cups,
    ...(europe === undefined ? {} : { europe }),
    academy: EMPTY_ACADEMY,
    shortlist: [],
    scouting: EMPTY_SCOUTING,
    development: EMPTY_DEVELOPMENT,
    contracts: EMPTY_CONTRACTS,
    freeAgents: [],
    finance: EMPTY_FINANCE,
  };
  return {
    ...season,
    mail: sendMail(EMPTY_MAIL, [
      ...careerLetters(season, 0, season.date),
      objectiveLetter(season),
    ]),
  };
}

/** Дивизион клуба игрока. */
export function managedDivision(state: SeasonState): Division {
  return divisionOf(state.world, state.managedClubId);
}

/** Матчи дивизиона в порядке календаря. */
export function divisionFixtures(
  fixtures: readonly Fixture[],
  division: Division,
): readonly Fixture[] {
  return fixtures.filter((fixture) => fixture.competitionId === division.id);
}

/** Таблица дивизиона по сыгранным матчам. */
export function divisionTable(world: World, fixtures: readonly Fixture[], division: Division): TableRow[] {
  return computeTable(divisionClubs(world, division), divisionFixtures(fixtures, division));
}

/**
 * Трансферные бюджеты клубов ниже высшего дивизиона урезаны по уровню. У
 * высшего доля 100%, поэтому мир из одного дивизиона не меняется.
 */
export function withDivisionBudgets(world: World): World {
  const tiers = new Map(
    allDivisions(world).flatMap((division) => division.clubIds.map((id) => [id, division.tier] as const)),
  );
  return {
    ...world,
    clubs: world.clubs.map((club) => {
      const tier = tiers.get(club.id) ?? 1;
      return tier === 1
        ? club
        : { ...club, budget: { ...club.budget, transfer: divisionTransferBudget(club.reputation, tier) } };
    }),
  };
}

/** Число туров в сезоне дивизиона клуба игрока. */
export function seasonRoundCount(state: SeasonState): number {
  return roundCount(managedDivision(state).clubIds.length);
}

/** Дивизион клуба игрока доиграл все туры. */
export function ownRoundsDone(state: SeasonState): boolean {
  return state.nextRound > seasonRoundCount(state);
}

/**
 * Сезон сыгран целиком: доиграны все дивизионы, кубки и еврокубки. Турниры
 * заканчивают в разные дни, а межсезонье общее для всего мира.
 */
export function isSeasonFinished(state: SeasonState): boolean {
  return (
    ownRoundsDone(state) &&
    state.fixtures.every((fixture) => fixture.result !== undefined) &&
    state.cups.every((cup) => cup.winnerId !== undefined || cup.ties.length === 0) &&
    europeFinished(state.europe)
  );
}

/** Матчи тура дивизиона клуба игрока. */
function ownRound(state: SeasonState, round: number): Fixture[] {
  const division = managedDivision(state).id;
  return state.fixtures.filter((fixture) => fixture.competitionId === division && fixture.round === round);
}

/** День следующего тура клуба игрока; туры доиграны — текущий день. */
export function nextRoundDay(state: SeasonState): number {
  return ownRound(state, state.nextRound)[0]?.date ?? state.date;
}

/** День последнего сыгранного тура клуба игрока; туров ещё не было — undefined. */
export function lastRoundDay(state: SeasonState): number | undefined {
  return ownRound(state, state.nextRound - 1)[0]?.date;
}

/**
 * Доверие совета после тура. Считается по матчу управляемого клуба и его месту
 * в обновлённой таблице; уволенный тренер доверие не копит.
 */
function careerAfterRound(
  state: SeasonState,
  world: World,
  fixtures: readonly Fixture[],
): CareerState {
  const career = state.career;
  if (!career.employed) {
    return career;
  }
  const own = fixturesOfRound(fixtures, state.nextRound).find(
    (fixture) => fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId,
  );
  const outcome = own === undefined ? undefined : matchOutcome(own, state.managedClubId);
  if (outcome === undefined) {
    return career;
  }
  const place = tablePosition(
    divisionTable(world, fixtures, divisionOf(world, state.managedClubId)),
    state.managedClubId,
  );
  return {
    ...career,
    trust: withTrust(
      career.trust,
      roundTrustDelta(career.trust, seasonBaseTrust(career), outcome, place, career.objective.targetPlace, state.nextRound),
    ),
  };
}

/** Матч тура, проведённый вручную: его отчёт заменяет расчётный. */
export interface PlayedLive {
  readonly fixtureId: FixtureId;
  readonly report: MatchReport;
}

/** Сегодня день тура, и он ещё не сыгран. */
export function isMatchDay(state: SeasonState): boolean {
  return !ownRoundsDone(state) && nextRoundDay(state) === state.date;
}

/** Итог игрового дня: мир, календарь и статистика после сыгранных матчей. */
export interface PlayedDay {
  readonly world: World;
  readonly fixtures: readonly Fixture[];
  readonly playerStats: readonly PlayerSeasonStats[];
  /** Сыграно ли сегодня хоть что-то. */
  readonly any: boolean;
  /** Доля выручки хозяев сегодняшних матчей лиги, уже зачисленная в бюджеты. */
  readonly gate: Earnings;
}

/**
 * Все несыгранные матчи по сегодняшний день во всех дивизионах. Турнир клуба игрока —
 * поминутно: по нему ведутся бомбардиры и статистика. Остальные — быстрым
 * путём, от них в календаре остаётся только счёт. Проведённый вручную матч
 * подменяет отчёт уже после расчёта: расход PRNG остаётся тем же.
 */
export function playDay(state: SeasonState, rng: Rng, live?: PlayedLive): PlayedDay {
  const division = managedDivision(state).id;
  // Плей-офф своего дивизиона — тоже свой турнир: он идёт поминутно.
  const own = (fixture: Fixture) =>
    fixture.competitionId === division || fixture.competitionId === playoffCompetitionId(division);
  // Догоняются и просроченные: шаг дня начинается со следующего дня, поэтому
  // матч в самый первый день сезона без тура игрока иначе не сыграл бы никто.
  const today = state.fixtures.filter(
    (fixture) => fixture.date <= state.date && fixture.result === undefined,
  );
  if (today.length === 0) {
    return { world: state.world, fixtures: state.fixtures, playerStats: state.playerStats, any: false, gate: new Map() };
  }
  const full = simulateFixtureReports(
    state.world.clubs,
    today.filter(own),
    rng,
  );
  const quick = simulateQuickFixtures(
    state.world.clubs,
    today.filter((fixture) => !own(fixture)),
    rng,
  );
  const reports = full.map((one) =>
    live !== undefined && one.fixture.id === live.fixtureId
      ? {
          fixture: {
            ...one.fixture,
            result: live.report.result,
            events: live.report.events,
          },
          report: live.report,
        }
      : one,
  );
  const positions = positionsOf(state.world.clubs.map((club) => club.squad));
  const rated = reports.map(({ fixture, report }) => ({
    fixture,
    report,
    ratings: matchRatings(report, fixture.homeId, (id) => positions.get(id)),
  }));
  const allRatings = rated.flatMap((one) => one.ratings);
  const quickRatings = quick.flatMap(({ fixture, report }) =>
    matchRatings(report, fixture.homeId, (id) => positions.get(id)),
  );
  const played = new Map(
    rated.map(({ fixture, report, ratings }) => {
      const story = reportStory(fixture.homeId, report);
      const best = playerOfMatch(ratings);
      const own = fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId;
      const next: Fixture = {
        ...fixture,
        ...(best === undefined ? {} : { playerOfMatch: best.playerId }),
        ...(own ? { ratings } : {}),
        ...(own && story !== undefined ? { stats: matchStats(fixture.id, story) } : {}),
      };
      return [fixture.id, next] as const;
    }),
  );
  for (const { fixture } of quick) {
    played.set(fixture.id, fixture);
  }
  // Ничья в плей-офф решается пенальти — после всех матчей дня, расход PRNG фиксирован.
  const clubsById = new Map(state.world.clubs.map((club) => [club.id, club]));
  for (const [id, fixture] of played) {
    const result = fixture.result;
    if (isPlayoffFixture(fixture) && result !== undefined && result.homeGoals === result.awayGoals) {
      const keeper = (clubId: ClubId) => keeperOf(clubsById.get(clubId) as Club);
      played.set(id, { ...fixture, penalties: shootout(keeper(fixture.homeId), keeper(fixture.awayId), rng) });
    }
  }
  const ownReports = reports.map((one) => one.report);
  const matchReports = [...ownReports, ...quick.map((one) => one.report)];
  const playedToday = [
    ...rated.map(({ fixture, report }) => ({ ...fixture, result: report.result })),
    ...quick.map((one) => one.fixture),
  ];
  const moraled = applyMatchMorale(
    applyMatchForm(
      applyMatchHealth(applyMatchIntegration(applyMatchFitness(state.world, matchReports), matchReports), matchReports),
      [...allRatings, ...quickRatings],
    ),
    playedToday,
    matchReports,
    { seasonNo: state.seasonNo, contractsMatter: state.date >= preContractDay(state.seasonNo) },
  );
  // Хозяева получают долю выручки матча в трансферный бюджет.
  const gate = gateEarnings(moraled, playedToday);
  const world = payEarnings(moraled, gate);
  const fixtures = state.fixtures.map((fixture) => played.get(fixture.id) ?? fixture);
  return {
    world,
    fixtures: [...fixtures, ...newPlayoffFixtures(world, fixtures, state.seasonNo)],
    playerStats: mergePlayerStats(state.playerStats, ownReports, allRatings),
    any: true,
    gate,
  };
}

/**
 * Тур клуба игрока в его день вместе со всеми матчами других дивизионов в
 * тот же день; не день тура — состояние возвращается без изменений. Чтобы
 * дойти до дня тура, см. `playRound` в day.ts.
 */
export function playMatchDay(state: SeasonState, live?: PlayedLive): SeasonState {
  if (!isMatchDay(state)) {
    return state;
  }
  const rng = createRng(state.rngState);
  const day = playDay(state, rng, live);
  const after: SeasonState = {
    ...withEntries(state, earnedEntry(day.gate, state.managedClubId, state.date, 'gate')),
    world: day.world,
    fixtures: day.fixtures,
    nextRound: state.nextRound + 1,
    rngState: rng.getState(),
    playerStats: day.playerStats,
    career: careerAfterRound(state, day.world, day.fixtures),
  };
  const lettered = {
    ...after,
    mail: sendMail(state.mail, [
      ...matchDayLetters(state, after),
      ...playoffLetters(state.fixtures, after.fixtures, state.managedClubId, state.date),
    ]),
  };
  // Кто не мог играть, решает состояние до матча: после него карточка уже отбыта.
  return settlePledges(lettered, state.nextRound, sidelinedPlayers(state));
}

/** Сезон с новой тактикой клуба: состояние PRNG и календарь не затрагиваются. */
export function setClubTactics(state: SeasonState, clubId: ClubId, tactics: Tactics): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id === clubId ? withTactics(club, tactics) : club,
      ),
    },
  };
}

/** Сезон с новым акцентом тренировок клуба. */
export function setTrainingFocus(
  state: SeasonState,
  clubId: ClubId,
  trainingFocus: TrainingFocusId,
): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id === clubId ? { ...club, trainingFocus } : club,
      ),
    },
  };
}

/**
 * Сезон, где игрок клуба тренера взял номер `number`; занятый номер переходит
 * обменом к его прежнему владельцу.
 */
export function setShirtNumber(state: SeasonState, playerId: PlayerId, number: number): SeasonState {
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id === state.managedClubId ? withNumber(club, playerId, number) : club,
      ),
    },
  };
}

/**
 * Сезон с новым стилем тренера. Стиль меняется по ходу карьеры, поэтому вместе
 * с ним пересобираются формация и акцент тренировок управляемого клуба.
 */
export function setManagerStyle(state: SeasonState, style: ManagerStyle): SeasonState {
  if (state.career.manager.style === style) {
    return state;
  }
  return {
    ...state,
    world: {
      ...state.world,
      clubs: state.world.clubs.map((club) =>
        club.id === state.managedClubId ? applyStyleToClub(club, style) : club,
      ),
    },
    career: { ...state.career, manager: { ...state.career.manager, style } },
  };
}

/** Таблица дивизиона клуба игрока по сыгранным матчам. */
export function seasonTable(state: SeasonState): TableRow[] {
  return divisionTable(state.world, state.fixtures, managedDivision(state));
}

/** Ближайший несыгранный матч клуба. */
export function nextFixtureFor(state: SeasonState, clubId: ClubId): Fixture | undefined {
  return state.fixtures.find(
    (fixture) =>
      fixture.result === undefined && (fixture.homeId === clubId || fixture.awayId === clubId),
  );
}

/** Последний сыгранный матч клуба. */
export function lastFixtureFor(state: SeasonState, clubId: ClubId): Fixture | undefined {
  for (let i = state.fixtures.length - 1; i >= 0; i -= 1) {
    const fixture = state.fixtures[i] as Fixture;
    if (fixture.result !== undefined && (fixture.homeId === clubId || fixture.awayId === clubId)) {
      return fixture;
    }
  }
  return undefined;
}

/** Клуб сезона: состав и тактика меняются по ходу, поэтому берутся из состояния. */
export function clubOf(state: SeasonState, clubId: ClubId): Club | undefined {
  return state.world.clubs.find((club) => club.id === clubId);
}

/** Все матчи клуба в порядке календаря. */
export function fixturesOfClub(state: SeasonState, clubId: ClubId): Fixture[] {
  return state.fixtures.filter(
    (fixture) => fixture.homeId === clubId || fixture.awayId === clubId,
  );
}
