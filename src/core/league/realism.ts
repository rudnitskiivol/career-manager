/**
 * Статистика правдоподобия результатов дивизиона за сезон (docs/plan.md,
 * итерация 38): исходы дома и в гостях, очки чемпиона и последнего, победы
 * фаворитов и сенсации, серии, интрига чемпионской гонки. Нужна прогону
 * баланса и калибровочному тесту; в игре не показывается.
 */
import type { ClubId, Fixture } from '../model/types.ts';

/** Разрыв силы составов, с которого победа слабого — сенсация. */
export const UPSET_GAP = 5;

export interface ResultsStats {
  readonly matches: number;
  /** Доли исходов, проценты × 100. */
  readonly homeWin100: number;
  readonly draw100: number;
  readonly awayWin100: number;
  /** Очки за матч × 100: чемпиона и последнего места. */
  readonly championPpg100: number;
  readonly lastPpg100: number;
  /** Победы фаворита по силе состава среди матчей с разницей силы, проценты × 100. */
  readonly favouriteWin100: number;
  /** Победы слабого при разрыве силы от UPSET_GAP, проценты × 100. */
  readonly upset100: number;
  /** Самые длинные серии побед и матчей без побед в дивизионе. */
  readonly longestWins: number;
  readonly longestWinless: number;
  /** За сколько туров до конца чемпион стал недосягаем (0 — решилось в последнем туре). */
  readonly clinchedRoundsLeft: number;
}

const share = (part: number, whole: number) => (whole === 0 ? 0 : Math.trunc((part * 10000) / whole));

/**
 * Статистика по сыгранным матчам одного турнира. strength — сила состава клубов
 * на начало сезона (squadStrength): по ней определяется фаворит.
 */
export function resultsStats(fixtures: readonly Fixture[], strength: ReadonlyMap<ClubId, number>): ResultsStats {
  const played = [...fixtures]
    .filter((fixture) => fixture.result !== undefined)
    .sort((a, b) => a.round - b.round || (a.id < b.id ? -1 : 1));
  let home = 0;
  let draw = 0;
  let favourites = 0;
  let favouriteWins = 0;
  let mismatches = 0;
  let upsets = 0;
  const points = new Map<ClubId, number>();
  const games = new Map<ClubId, number>();
  const wins = new Map<ClubId, number>();
  const winless = new Map<ClubId, number>();
  let longestWins = 0;
  let longestWinless = 0;
  const rounds = new Map<number, Fixture[]>();
  for (const fixture of played) {
    const result = fixture.result as NonNullable<Fixture['result']>;
    const diff = result.homeGoals - result.awayGoals;
    if (diff > 0) home += 1;
    if (diff === 0) draw += 1;
    const gap = (strength.get(fixture.homeId) ?? 0) - (strength.get(fixture.awayId) ?? 0);
    if (gap !== 0) {
      favourites += 1;
      if (Math.sign(gap) === Math.sign(diff)) favouriteWins += 1;
    }
    if (Math.abs(gap) >= UPSET_GAP) {
      mismatches += 1;
      if (Math.sign(gap) === -Math.sign(diff)) upsets += 1;
    }
    for (const [clubId, own] of [
      [fixture.homeId, diff],
      [fixture.awayId, -diff],
    ] as const) {
      games.set(clubId, (games.get(clubId) ?? 0) + 1);
      points.set(clubId, (points.get(clubId) ?? 0) + (own > 0 ? 3 : own === 0 ? 1 : 0));
      const won = own > 0;
      wins.set(clubId, won ? (wins.get(clubId) ?? 0) + 1 : 0);
      winless.set(clubId, won ? 0 : (winless.get(clubId) ?? 0) + 1);
      longestWins = Math.max(longestWins, wins.get(clubId) ?? 0);
      longestWinless = Math.max(longestWinless, winless.get(clubId) ?? 0);
    }
    rounds.set(fixture.round, [...(rounds.get(fixture.round) ?? []), fixture]);
  }
  const ppg = (clubId: ClubId) => share(points.get(clubId) ?? 0, games.get(clubId) ?? 0);
  const ranked = [...points.keys()].sort((a, b) => (points.get(b) ?? 0) - (points.get(a) ?? 0) || ppg(b) - ppg(a));
  const champion = ranked[0];
  const last = ranked.at(-1);
  return {
    matches: played.length,
    homeWin100: share(home, played.length),
    draw100: share(draw, played.length),
    awayWin100: share(played.length - home - draw, played.length),
    championPpg100: champion === undefined ? 0 : Math.trunc(ppg(champion) / 100),
    lastPpg100: last === undefined ? 0 : Math.trunc(ppg(last) / 100),
    favouriteWin100: share(favouriteWins, favourites),
    upset100: share(upsets, mismatches),
    longestWins,
    longestWinless,
    clinchedRoundsLeft: champion === undefined ? 0 : clinchedRoundsLeft(champion, rounds),
  };
}

/** Туров до конца в момент, когда ни один соперник уже не мог догнать чемпиона по очкам. */
function clinchedRoundsLeft(champion: ClubId, rounds: ReadonlyMap<number, readonly Fixture[]>): number {
  const order = [...rounds.keys()].sort((a, b) => a - b);
  const points = new Map<ClubId, number>();
  const left = new Map<ClubId, number>();
  for (const round of order) {
    for (const fixture of rounds.get(round) ?? []) {
      left.set(fixture.homeId, (left.get(fixture.homeId) ?? 0) + 1);
      left.set(fixture.awayId, (left.get(fixture.awayId) ?? 0) + 1);
    }
  }
  for (let index = 0; index < order.length; index += 1) {
    for (const fixture of rounds.get(order[index] as number) ?? []) {
      const result = fixture.result as NonNullable<Fixture['result']>;
      const diff = result.homeGoals - result.awayGoals;
      points.set(fixture.homeId, (points.get(fixture.homeId) ?? 0) + (diff > 0 ? 3 : diff === 0 ? 1 : 0));
      points.set(fixture.awayId, (points.get(fixture.awayId) ?? 0) + (diff < 0 ? 3 : diff === 0 ? 1 : 0));
      left.set(fixture.homeId, (left.get(fixture.homeId) ?? 0) - 1);
      left.set(fixture.awayId, (left.get(fixture.awayId) ?? 0) - 1);
    }
    const lead = points.get(champion) ?? 0;
    const caught = [...points.keys()].some(
      (clubId) => clubId !== champion && (points.get(clubId) ?? 0) + 3 * (left.get(clubId) ?? 0) >= lead,
    );
    if (!caught) {
      return order.length - 1 - index;
    }
  }
  return 0;
}
