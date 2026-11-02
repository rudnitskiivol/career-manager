/**
 * Еврокубки в сезоне: жеребьёвка по путёвкам, матчи в шаге дня и итог для
 * коэффициентов. Матчи клуба игрока идут поминутно, остальные — быстрым
 * путём; как и в кубке страны, от матча остаются счёт и усталость составов.
 */
import type { Club, ClubId, Fixture, League, World } from '../model/types.ts';
import type { Rng } from '../random/rng.ts';
import type { MatchReport } from '../match/minutes.ts';
import { matchSideOf, simulateClubMatch } from '../match/minutes.ts';
import { simulateQuickMatch } from '../match/quick.ts';
import { clubsByReputation } from '../career/objective.ts';
import { keeperOf, shootout } from '../season/cup.ts';
import { divisionClubs } from '../world/world.ts';
import type { EuroKind } from './calendar.ts';
import { euroDates, hasEurope } from './calendar.ts';
import type { EuroCup } from './knockout.ts';
import { advanceEuroCup, createEuroCup, isDecidingLeg, tieLegs, tieWinner } from './knockout.ts';
import type { CountryCoefficient } from './places.ts';
import { countryRanking, euroEntrants, euroQuotas } from './places.ts';

export interface EuropeState {
  /** Отсутствует, если путёвок меньше двух. */
  readonly main?: EuroCup;
  readonly second?: EuroCup;
  readonly coefficients: readonly CountryCoefficient[];
}

export function euroCupId(kind: EuroKind): string {
  return `euro:${kind}`;
}

export function europeCups(europe: EuropeState | undefined): EuroCup[] {
  return europe === undefined ? [] : [europe.main, europe.second].filter((cup): cup is EuroCup => cup !== undefined);
}

/** Оба еврокубка разыграны (или их нет). */
export function europeFinished(europe: EuropeState | undefined): boolean {
  return europeCups(europe).every((cup) => cup.winnerId !== undefined);
}

/**
 * Еврокубки нового сезона. `standings` — высшие дивизионы стран по местам
 * прошлого сезона; в первом сезоне их нет, и клубы идут по репутации. Мир из
 * одной страны еврокубков не играет — PRNG не тратится.
 */
export function startEurope(
  world: World,
  seasonNo: number,
  rng: Rng,
  coefficients: readonly CountryCoefficient[],
  standings?: ReadonlyMap<string, readonly ClubId[]>,
  holderId?: ClubId,
): EuropeState | undefined {
  if (!hasEurope(world)) {
    return undefined;
  }
  const ranking = countryRanking(world, coefficients);
  const tables =
    standings ??
    new Map(
      world.countries.map((country) => {
        const top = country.divisions[0];
        return [country.id, top === undefined ? [] : clubsByReputation(divisionClubs(world, top)).map((club) => club.id)];
      }),
    );
  const quotas = euroQuotas(ranking.map((country) => country.divisions[0]?.clubIds.length ?? 0));
  const entrants = euroEntrants(world, ranking, quotas, tables, holderId);
  const cup = (kind: EuroKind, list: typeof entrants.main) =>
    list.length < 2 ? undefined : createEuroCup(euroCupId(kind), list, rng, euroDates(seasonNo, kind));
  const main = cup('main', entrants.main);
  const second = cup('second', entrants.second);
  return {
    ...(main === undefined ? {} : { main }),
    ...(second === undefined ? {} : { second }),
    coefficients,
  };
}

export interface EuroDay {
  readonly europe: EuropeState | undefined;
  readonly reports: readonly MatchReport[];
  /** Сыгранные сегодня матчи с итогом. */
  readonly played: readonly Fixture[];
}

function playCup(cup: EuroCup, clubs: ReadonlyMap<ClubId, Club>, day: number, rng: Rng, managedClubId: ClubId) {
  const today = cup.fixtures.filter((fixture) => fixture.date === day && fixture.result === undefined);
  if (today.length === 0) {
    return { cup, reports: [] as MatchReport[], played: [] as Fixture[] };
  }
  const reports: MatchReport[] = [];
  const results = new Map<string, Fixture>();
  for (const fixture of today) {
    const home = clubs.get(fixture.homeId);
    const away = clubs.get(fixture.awayId);
    if (home === undefined || away === undefined) {
      throw new Error(`Матч ${fixture.id} ссылается на клуб вне мира`);
    }
    const neutral = fixture.neutral === true;
    const own = fixture.homeId === managedClubId || fixture.awayId === managedClubId;
    const report = own
      ? simulateClubMatch(home, away, rng, neutral)
      : simulateQuickMatch(matchSideOf(home), matchSideOf(away), rng, neutral);
    reports.push(report);
    results.set(fixture.id, { ...fixture, result: report.result });
  }
  const scored: EuroCup = { ...cup, fixtures: cup.fixtures.map((fixture) => results.get(fixture.id) ?? fixture) };
  // Решающий матч пары с равной суммой добивается серией пенальти.
  const settled = scored.fixtures.map((fixture) => {
    if (!results.has(fixture.id) || !isDecidingLeg(scored, fixture) || tieWinner(tieLegs(scored, fixture)) !== undefined) {
      return fixture;
    }
    const penalties = shootout(keeperOf(clubs.get(fixture.homeId) as Club), keeperOf(clubs.get(fixture.awayId) as Club), rng);
    return { ...fixture, penalties };
  });
  const names = cup.entrants.map((entrant) => ({ id: entrant.clubId, name: clubs.get(entrant.clubId)?.name ?? entrant.clubId }));
  const next = advanceEuroCup({ ...scored, fixtures: settled }, names);
  const byId = new Map(settled.map((fixture) => [fixture.id, fixture]));
  return { cup: next, reports, played: today.map((fixture) => byId.get(fixture.id) as Fixture) };
}

/** Матчи еврокубков в указанный день; день без них возвращает всё как есть. */
export function playEuroDay(
  europe: EuropeState | undefined,
  league: League,
  day: number,
  rng: Rng,
  managedClubId: ClubId,
): EuroDay {
  if (europe === undefined) {
    return { europe, reports: [], played: [] };
  }
  const clubs = new Map(league.clubs.map((club) => [club.id, club]));
  const main = europe.main === undefined ? undefined : playCup(europe.main, clubs, day, rng, managedClubId);
  const second = europe.second === undefined ? undefined : playCup(europe.second, clubs, day, rng, managedClubId);
  return {
    europe: {
      ...europe,
      ...(main === undefined ? {} : { main: main.cup }),
      ...(second === undefined ? {} : { second: second.cup }),
    },
    reports: [...(main?.reports ?? []), ...(second?.reports ?? [])],
    played: [...(main?.played ?? []), ...(second?.played ?? [])],
  };
}
