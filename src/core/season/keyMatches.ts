/**
 * Матчи, ради которых стоит остановить время, и поводы вмешаться между ними:
 * затянувшаяся серия поражений и вернувшийся после травмы игрок, которого нет в
 * составе. Только чтение состояния: на ход сезона эти поводы не влияют.
 */
import type { Club, Fixture, Player, PlayerId } from '../model/types.ts';
import { tablePosition } from '../league/table.ts';
import { matchOutcome } from '../career/trust.ts';
import { stageOf } from '../europe/knockout.ts';
import { europeCups } from '../europe/season.ts';
import { autoTactics, resolveLineup } from '../tactics/lineup.ts';
import { SLOTS_PER_LINEUP } from '../tactics/formations.ts';
import { cupRounds, nextCupTie } from './cup.ts';
import { isPlayoffFixture } from './playoffs.ts';
import { matchdaySquad } from './readiness.ts';
import type { SeasonState } from './season.ts';
import { divisionTable, isMatchDay, lastRoundDay, managedDivision, seasonRoundCount } from './season.ts';

/** Столько поражений подряд — повод остановиться; дальше — на каждом кратном. */
export const SLUMP_LOSSES = 3;
/** В последних турах важен каждый матч, пока задача совета не решена. */
export const DECISIVE_ROUNDS = 3;
/** Соперник по задаче: отстаёт или опережает не больше чем на одну победу. */
export const RIVAL_POINTS = 3;
/** Матч, о котором пресса спросит и посреди «До события»: разгром в любую сторону. */
export const LOUD_MARGIN = 4;
/** Столько дней после возвращения о забытом игроке ещё напоминают. */
export const RETURN_REMINDER_DAYS = 21;

/**
 * `objective` — последние туры решают задачу совета, `rival` — соперник рядом по
 * другую сторону от её черты, `playoff` — плей-офф за повышение, `cup` —
 * полуфинал или финал кубка, `next` — обычный матч.
 */
export type MatchAhead = 'objective' | 'rival' | 'playoff' | 'cup' | 'next';

function involves(fixture: Pick<Fixture, 'homeId' | 'awayId'>, clubId: string): boolean {
  return fixture.homeId === clubId || fixture.awayId === clubId;
}

/** Сегодняшний тур: решает ли он задачу совета. */
function leagueMatch(state: SeasonState): MatchAhead | undefined {
  const { managedClubId: clubId } = state;
  const division = managedDivision(state);
  const fixture = state.fixtures.find(
    (one) => one.competitionId === division.id && one.round === state.nextRound && involves(one, clubId),
  );
  if (fixture === undefined) {
    return undefined;
  }
  const table = divisionTable(state.world, state.fixtures, division);
  const target = state.career.objective.targetPlace;
  const place = tablePosition(table, clubId);
  const safe = place <= target;
  const points = table[place - 1]?.points ?? 0;
  // Черта задачи — ближайшее место по другую её сторону; у последнего места черты нет.
  const line = table[safe ? target : target - 1];
  if (line === undefined) {
    return 'next';
  }
  const rounds = seasonRoundCount(state);
  const left = rounds - state.nextRound + 1;
  if (left <= DECISIVE_ROUNDS && Math.abs(line.points - points) <= 3 * left) {
    return 'objective';
  }
  const rivalId = fixture.homeId === clubId ? fixture.awayId : fixture.homeId;
  const rivalPlace = tablePosition(table, rivalId);
  const rival = table[rivalPlace - 1];
  const across = rivalPlace <= target !== safe;
  return state.nextRound * 2 > rounds && across && rival !== undefined && Math.abs(rival.points - points) <= RIVAL_POINTS
    ? 'rival'
    : 'next';
}

/** Завтрашний матч на вылет: он играется в шаге дня, поэтому состав правят накануне. */
function knockoutTomorrow(state: SeasonState): MatchAhead | undefined {
  const { managedClubId: clubId } = state;
  const tomorrow = state.date + 1;
  const mine = (fixture: Pick<Fixture, 'homeId' | 'awayId' | 'date' | 'result'>) =>
    fixture.date === tomorrow && fixture.result === undefined && involves(fixture, clubId);
  if (state.fixtures.some((fixture) => mine(fixture) && isPlayoffFixture(fixture))) {
    return 'playoff';
  }
  const ties = state.cups.flatMap((cup) => {
    const tie = nextCupTie(cup, clubId);
    return tie?.date === tomorrow ? [tie.round >= cupRounds(cup.entrants) - 1] : [];
  });
  const euro = europeCups(state.europe).flatMap((cup) =>
    cup.fixtures.filter(mine).map((fixture) => {
      const stage = stageOf(cup, fixture);
      return stage === 'semi' || stage === 'final';
    }),
  );
  const all = [...ties, ...euro];
  return all.length === 0 ? undefined : all.some(Boolean) ? 'cup' : 'next';
}

/** Матч клуба тренера сегодня (тур) или завтра (кубок, плей-офф) и чем он важен. */
export function matchAhead(state: SeasonState): MatchAhead | undefined {
  if (!state.career.employed) {
    return undefined;
  }
  return (isMatchDay(state) ? leagueMatch(state) : undefined) ?? knockoutTomorrow(state);
}

/** Поражений подряд в лиге к этому дню. */
export function losingStreak(state: SeasonState): number {
  const division = managedDivision(state).id;
  const played = state.fixtures
    .filter(
      (one) => one.competitionId === division && one.result !== undefined && involves(one, state.managedClubId),
    )
    .sort((a, b) => b.date - a.date);
  const end = played.findIndex((one) => matchOutcome(one, state.managedClubId) !== 'loss');
  return end < 0 ? played.length : end;
}

/** Сегодня сыгран тур, и он продлил серию поражений до очередной тройки. */
export function slumpToday(state: SeasonState): boolean {
  if (!state.career.employed || lastRoundDay(state) !== state.date) {
    return false;
  }
  const losses = losingStreak(state);
  return losses > 0 && losses % SLUMP_LOSSES === 0;
}

/** Сегодняшний тур — громкий: разгром или серия поражений. */
export function loudMatchToday(state: SeasonState): boolean {
  if (lastRoundDay(state) !== state.date) {
    return false;
  }
  const division = managedDivision(state).id;
  const result = state.fixtures.find(
    (one) =>
      one.competitionId === division && one.round === state.nextRound - 1 && involves(one, state.managedClubId),
  )?.result;
  return (result !== undefined && Math.abs(result.homeGoals - result.awayGoals) >= LOUD_MARGIN) || slumpToday(state);
}

/**
 * Здоровые игроки, которых автосостав выпустил бы, а тренер — нет. Выпустил бы и
 * к ближайшему матчу, и с отдохнувшими: наутро после матча запасной сильнее лишь
 * потому, что основа устала, а после «Автосостава» напоминать уже не о чем.
 */
function overlooked(state: SeasonState, club: Club): Set<PlayerId> {
  const fit = matchdaySquad(state, club).filter((player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0);
  if (fit.length < SLOTS_PER_LINEUP) {
    return new Set();
  }
  const fielded = new Set(resolveLineup(club).map((player) => player.id));
  const best = (squad: readonly Player[]) => new Set(autoTactics(squad, club.tactics.formation).lineup);
  const ready = best(fit);
  const rested = best(fit.map((player) => ({ ...player, fitness: 100 })));
  return new Set([...ready].filter((id) => rested.has(id) && !fielded.has(id)));
}

/**
 * Недавно вылечившиеся, кто сильнее игроков основы, но в состав не вернулся:
 * пока их не было, состав собрали без них. Память — письма о возвращении.
 */
export function returnedPlayers(state: SeasonState): PlayerId[] {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId);
  if (club === undefined || !state.career.employed) {
    return [];
  }
  const back = new Set(
    state.mail.letters.flatMap((letter) =>
      letter.kind === 'player-recovered' &&
      letter.playerId !== undefined &&
      state.date - letter.day < RETURN_REMINDER_DAYS
        ? [letter.playerId]
        : [],
    ),
  );
  if (back.size === 0) {
    return [];
  }
  const missed = overlooked(state, club);
  return [...back].filter((id) => missed.has(id));
}
