/**
 * Состояние сезона: календарь, номер следующего тура и состояние PRNG.
 * Функции чистые: каждый шаг возвращает новое состояние, вход не меняется.
 * Состояние PRNG хранится числом, поэтому сезон продолжается после загрузки сейва.
 */
import type {
  Club,
  ClubId,
  Division,
  Fixture,
  FixtureId,
  League,
  Tactics,
  TrainingFocusId,
  World,
} from '../model/types.ts';
import { divisionClubs, divisionOf, worldOfLeague } from '../world/world.ts';
import { createRng } from '../random/rng.ts';
import { withTactics } from '../tactics/lineup.ts';
import { fixturesOfRound, generateSchedule, roundCount } from '../league/schedule.ts';
import type { TableRow } from '../league/table.ts';
import { computeTable, tablePosition } from '../league/table.ts';
import type { CareerState } from '../career/types.ts';
import type { Manager, ManagerStyle } from '../career/manager.ts';
import { applyStyleToClub } from '../career/manager.ts';
import { startCareer } from '../career/job.ts';
import { matchOutcome, roundTrustDelta, withTrust } from '../career/trust.ts';
import type { MatchReport } from '../match/minutes.ts';
import { simulateFixtureReports } from '../match/minutes.ts';
import { simulateQuickFixtures } from '../match/quick.ts';
import { matchRatings, playerOfMatch, positionsOf } from '../match/ratings.ts';
import type { PlayerSeasonStats } from './stats.ts';
import { mergePlayerStats } from './stats.ts';
import { applyMatchFitness } from './fitness.ts';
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
import type { CupState } from './cup.ts';
import { drawCup } from './cup.ts';
import { settlePledges } from './pledges.ts';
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
  /** Кубок сезона: сетка, сыгранные пары, победитель. */
  readonly cup: CupState;
}

/**
 * Календарь от seed; результатов ещё нет. Переданный тренер задаёт клубу
 * стартовую формацию и акцент тренировок по своему стилю; без тренера клуб
 * остаётся с тактикой генератора.
 */
export function createSeason(
  league: League,
  seed: number,
  managedClubId?: ClubId,
  seasonNo = 1,
  manager?: Partial<Manager>,
): SeasonState {
  const rng = createRng(seed);
  const fixtures = generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
    seasonNo,
    league.id,
  );
  const first = league.clubs[0];
  if (first === undefined) {
    throw new Error('В лиге нет клубов');
  }
  const cup = drawCup(
    league.clubs.map((club) => club.id),
    rng,
    seasonNo,
  );
  const clubId = managedClubId ?? first.id;
  const career = startCareer(league.clubs, clubId, seasonNo, manager);
  const styled: League =
    manager === undefined
      ? league
      : {
          ...league,
          clubs: league.clubs.map((club) =>
            club.id === clubId ? applyStyleToClub(club, career.manager.style) : club,
          ),
        };
  const season: SeasonState = {
    world: worldOfLeague(styled),
    fixtures,
    nextRound: 1,
    date: seasonStartDay(seasonNo),
    rngState: rng.getState(),
    playerStats: [],
    managedClubId: clubId,
    transfer: EMPTY_TRANSFER_STATE,
    seasonNo,
    history: [],
    career,
    mail: EMPTY_MAIL,
    requests: [],
    pledges: [],
    conferences: [],
    cup,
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

/** Число туров в сезоне дивизиона клуба игрока. */
export function seasonRoundCount(state: SeasonState): number {
  return roundCount(managedDivision(state).clubIds.length);
}

export function isSeasonFinished(state: SeasonState): boolean {
  return state.nextRound > seasonRoundCount(state);
}

/** День следующего тура; сезон окончен — текущий день. */
export function nextRoundDay(state: SeasonState): number {
  return fixturesOfRound(state.fixtures, state.nextRound)[0]?.date ?? state.date;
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
    trust: withTrust(career.trust, roundTrustDelta(outcome, place, career.objective.targetPlace)),
  };
}

/** Матч тура, проведённый вручную: его отчёт заменяет расчётный. */
export interface PlayedLive {
  readonly fixtureId: FixtureId;
  readonly report: MatchReport;
}

/** Сегодня день тура, и он ещё не сыгран. */
export function isMatchDay(state: SeasonState): boolean {
  return !isSeasonFinished(state) && nextRoundDay(state) === state.date;
}

/**
 * Матчи тура в его день; не день тура — состояние возвращается без изменений.
 * Проведённый вручную матч подменяет отчёт уже после расчёта: расход PRNG
 * остаётся тем же, поэтому остальные матчи тура не зависят от вмешательства.
 * Чтобы дойти до дня тура, см. `playRound` в day.ts.
 */
export function playMatchDay(state: SeasonState, live?: PlayedLive): SeasonState {
  if (!isMatchDay(state)) {
    return state;
  }
  const rng = createRng(state.rngState);
  // Турниры клуба игрока — поминутно: по ним ведутся бомбардиры и статистика.
  // Остальные — быстрым путём, от них в календаре остаётся только счёт.
  const ownCompetition = managedDivision(state).id;
  const roundFixtures = fixturesOfRound(state.fixtures, state.nextRound);
  const full = simulateFixtureReports(
    state.world.clubs,
    roundFixtures.filter((fixture) => fixture.competitionId === ownCompetition),
    rng,
  );
  const quick = simulateQuickFixtures(
    state.world.clubs,
    roundFixtures.filter((fixture) => fixture.competitionId !== ownCompetition),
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
    rated.map(({ fixture, ratings }) => {
      const best = playerOfMatch(ratings);
      const own = fixture.homeId === state.managedClubId || fixture.awayId === state.managedClubId;
      const next: Fixture = {
        ...fixture,
        ...(best === undefined ? {} : { playerOfMatch: best.playerId }),
        ...(own ? { ratings } : {}),
      };
      return [fixture.id, next] as const;
    }),
  );
  for (const { fixture } of quick) {
    played.set(fixture.id, fixture);
  }
  const ownReports = reports.map((one) => one.report);
  const matchReports = [...ownReports, ...quick.map((one) => one.report)];
  const playedRound = [
    ...rated.map(({ fixture, report }) => ({ ...fixture, result: report.result })),
    ...quick.map((one) => one.fixture),
  ];
  const world = applyMatchMorale(
    applyMatchForm(
      applyMatchHealth(applyMatchFitness(state.world, matchReports), matchReports),
      [...allRatings, ...quickRatings],
    ),
    playedRound,
    matchReports,
  );
  const fixtures = state.fixtures.map((fixture) => played.get(fixture.id) ?? fixture);
  const after: SeasonState = {
    ...state,
    world,
    fixtures,
    nextRound: state.nextRound + 1,
    rngState: rng.getState(),
    playerStats: mergePlayerStats(state.playerStats, ownReports, allRatings),
    career: careerAfterRound(state, world, fixtures),
  };
  const lettered = { ...after, mail: sendMail(state.mail, matchDayLetters(state, after)) };
  return settlePledges(lettered, state.nextRound);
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
