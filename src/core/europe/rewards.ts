/**
 * Что еврокубки дают клубам: призовые, репутацию и задачу совета.
 *
 * Призовые приходят в трансферный бюджет сразу, по ходу турнира: за выход в
 * турнир, за победы и ничьи, за каждую стадию сетки и за титул. Бюджет
 * пересчитывается от репутации в каждое межсезонье, поэтому призовые не
 * копятся из сезона в сезон — они дают преимущество на один сезон.
 * Репутацию приносит глубокий поход — две выигранные пары на выбывание в
 * главном кубке или три во втором (в любом формате это уже не первый раунд),
 * и ещё пункт за титул главного; вылет из главного кубка сразу — в этапе лиги
 * или в первой же своей паре — отнимает пункт. Выше EURO_REPUTATION_CAP поход репутацию не
 * прибавляет: иначе завсегдатаи еврокубков за десяток сезонов упираются в 100.
 */
import type { Club, ClubId, Fixture } from '../model/types.ts';
import type { CareerState } from '../career/types.ts';
import type { EuroKind } from './calendar.ts';
import type { EuroCup, KnockoutStage } from './knockout.ts';
import { euroFormat, KNOCKOUT_STAGES, stageOf, stageTies, tieWinner } from './knockout.ts';
import type { EuropeState } from './season.ts';

interface Prizes {
  readonly entry: number;
  readonly win: number;
  readonly draw: number;
  readonly stage: Readonly<Record<KnockoutStage, number>>;
  readonly title: number;
}

/** Призовые в евро. Второй кубок платит примерно треть главного. */
export const EURO_PRIZES: Readonly<Record<EuroKind, Prizes>> = {
  main: {
    entry: 3_000_000,
    win: 1_000_000,
    draw: 400_000,
    stage: { playoff: 500_000, last16: 2_000_000, quarter: 3_000_000, semi: 5_000_000, final: 7_000_000 },
    title: 5_000_000,
  },
  second: {
    entry: 1_000_000,
    win: 400_000,
    draw: 150_000,
    stage: { playoff: 200_000, last16: 700_000, quarter: 1_000_000, semi: 1_500_000, final: 2_500_000 },
    title: 2_000_000,
  },
};

/** Сколько пар на выбывание нужно выиграть ради репутации, и прибавка за титул главного кубка. */
export const EURO_REPUTATION_TIES: Readonly<Record<EuroKind, number>> = { main: 2, second: 3 };
export const EURO_REPUTATION_TITLE = 1;
export const EURO_REPUTATION_CAP = 90;

/** Начисления клубам: id → сумма в евро. */
export type Earnings = ReadonlyMap<ClubId, number>;

function add(target: Map<ClubId, number>, clubId: ClubId, amount: number): void {
  if (amount > 0) {
    target.set(clubId, (target.get(clubId) ?? 0) + amount);
  }
}

/** Призовые за выход в турнир: всем участникам при жеребьёвке. */
export function entryEarnings(kind: EuroKind, cup: EuroCup): Earnings {
  const earned = new Map<ClubId, number>();
  for (const entrant of cup.entrants) {
    add(earned, entrant.clubId, EURO_PRIZES[kind].entry);
  }
  return earned;
}

/**
 * Призовые за день: сыгранные сегодня матчи, стадии, в которые клубы только
 * что вышли (их матчи появились в турнире), и титул, если он разыгран сегодня.
 */
export function dayEarnings(kind: EuroKind, before: EuroCup, after: EuroCup): Earnings {
  const prizes = EURO_PRIZES[kind];
  const earned = new Map<ClubId, number>();
  const known = new Map(before.fixtures.map((fixture) => [fixture.id, fixture]));
  for (const fixture of after.fixtures) {
    const was = known.get(fixture.id);
    if (fixture.result !== undefined && was?.result === undefined && was !== undefined) {
      const { homeGoals, awayGoals } = fixture.result;
      if (homeGoals === awayGoals) {
        add(earned, fixture.homeId, prizes.draw);
        add(earned, fixture.awayId, prizes.draw);
      } else {
        add(earned, homeGoals > awayGoals ? fixture.homeId : fixture.awayId, prizes.win);
      }
    }
  }
  const reachedBefore = reachedStages(before);
  for (const [key, stage] of reachedStages(after)) {
    if (!reachedBefore.has(key)) {
      add(earned, key.slice(stage.length + 1), prizes.stage[stage]);
    }
  }
  if (after.winnerId !== undefined && before.winnerId === undefined) {
    add(earned, after.winnerId, prizes.title);
  }
  return earned;
}

/** Пары «стадия|клуб», в которых клуб играет хотя бы один матч. */
function reachedStages(cup: EuroCup): Map<string, KnockoutStage> {
  const reached = new Map<string, KnockoutStage>();
  for (const fixture of cup.fixtures) {
    const stage = stageOf(cup, fixture);
    if (stage !== undefined) {
      reached.set(`${stage}|${fixture.homeId}`, stage);
      reached.set(`${stage}|${fixture.awayId}`, stage);
    }
  }
  return reached;
}

/** Трансферные бюджеты после начислений. */
export function payEarnings<T extends { readonly clubs: readonly Club[] }>(league: T, earned: Earnings): T {
  if (earned.size === 0) {
    return league;
  }
  return {
    ...league,
    clubs: league.clubs.map((club) => {
      const amount = earned.get(club.id);
      return amount === undefined ? club : { ...club, budget: { ...club.budget, transfer: club.budget.transfer + amount } };
    }),
  };
}

/**
 * Самая глубокая стадия клуба в турнире: индекс в KNOCKOUT_STAGES, -1 — не
 * вышел из этапа лиги (или не играл). Посеянные сразу в сетку стыки
 * пропускают, но прошли дальше них.
 */
export function deepestStage(cup: EuroCup, clubId: ClubId): number {
  let deepest = -1;
  for (const fixture of cup.fixtures) {
    if (fixture.homeId !== clubId && fixture.awayId !== clubId) {
      continue;
    }
    const stage = stageOf(cup, fixture);
    if (stage !== undefined) {
      deepest = Math.max(deepest, KNOCKOUT_STAGES.indexOf(stage));
    }
  }
  return deepest;
}

/** Пары на выбывание клуба в турнире. */
function clubTies(cup: EuroCup, clubId: ClubId): Fixture[][] {
  return KNOCKOUT_STAGES.flatMap((stage) =>
    stageTies(cup, stage).filter((legs) => legs.some((one) => one.homeId === clubId || one.awayId === clubId)),
  );
}

/** Клуб выбыл сразу: не вышел из этапа лиги или проиграл первую же свою пару. */
function outAtOnce(cup: EuroCup, clubId: ClubId): boolean {
  const ties = clubTies(cup, clubId);
  if (ties.length === 0) {
    return euroFormat(cup.entrants.length).leaguePhase && cup.seeds !== undefined;
  }
  return ties.length === 1 && tieWinner(ties[0] as Fixture[]) !== clubId;
}

/** Сдвиг репутации клубов за сезон в еврокубках по их репутации до сдвига. */
export function euroReputation(europe: EuropeState | undefined, clubs: readonly Club[]): Map<ClubId, number> {
  const reputation = new Map(clubs.map((club) => [club.id, club.reputation]));
  const shift = new Map<ClubId, number>();
  const change = (clubId: ClubId, delta: number) => {
    if (delta > 0 && (reputation.get(clubId) ?? 0) >= EURO_REPUTATION_CAP) {
      return;
    }
    shift.set(clubId, (shift.get(clubId) ?? 0) + delta);
  };
  for (const kind of ['main', 'second'] as const) {
    const cup = europe?.[kind];
    if (cup === undefined) {
      continue;
    }
    for (const entrant of cup.entrants) {
      const won = clubTies(cup, entrant.clubId).filter((legs) => tieWinner(legs) === entrant.clubId).length;
      if (won >= EURO_REPUTATION_TIES[kind]) {
        change(entrant.clubId, 1);
      } else if (kind === 'main' && outAtOnce(cup, entrant.clubId)) {
        change(entrant.clubId, -1);
      }
    }
    if (kind === 'main' && cup.winnerId !== undefined) {
      change(cup.winnerId, EURO_REPUTATION_TITLE);
    }
  }
  return shift;
}

/**
 * Задача совета в еврокубке: фаворит главного кубка (верхняя четверть
 * участников) должен дойти до второго раунда сетки, верхняя половина — до
 * первой стадии на выбывание; во втором кубке — только его фаворит, до первой
 * стадии на выбывание. Остальным задачу в еврокубке не ставят.
 */
export function europeGoal(europe: EuropeState | undefined, clubId: ClubId): KnockoutStage | undefined {
  for (const kind of ['main', 'second'] as const) {
    const cup = europe?.[kind];
    const index = cup?.entrants.findIndex((entrant) => entrant.clubId === clubId) ?? -1;
    if (cup === undefined || index < 0) {
      continue;
    }
    const format = euroFormat(cup.entrants.length);
    const first = format.playoff > 0 ? 'playoff' : bracketStage(format.bracket);
    const quarter = cup.entrants.length / 4;
    if (kind === 'main' && index < quarter) {
      return bracketStage(format.bracket / 2);
    }
    if (index < (kind === 'main' ? quarter * 2 : quarter)) {
      return first;
    }
    return undefined;
  }
  return undefined;
}

function bracketStage(size: number): KnockoutStage {
  return size >= 16 ? 'last16' : size === 8 ? 'quarter' : size === 4 ? 'semi' : 'final';
}

/** Задача в еврокубке выполнена: клуб сыграл в требуемой стадии или дальше. */
export function europeGoalMet(europe: EuropeState | undefined, clubId: ClubId, goal: KnockoutStage): boolean {
  const target = KNOCKOUT_STAGES.indexOf(goal);
  return (['main', 'second'] as const).some((kind) => {
    const cup = europe?.[kind];
    return cup !== undefined && deepestStage(cup, clubId) >= target;
  });
}

/** Задача сезона дополняется задачей в еврокубке, когда жребий известен. */
export function withEuropeGoal(career: CareerState, europe: EuropeState | undefined): CareerState {
  const goal = career.employed ? europeGoal(europe, career.objective.clubId) : undefined;
  return goal === undefined ? career : { ...career, objective: { ...career.objective, europeStage: goal } };
}
