/**
 * Объявления о завершении карьеры (docs/plan.md, итерация 30): 1 марта
 * ветераны всех клубов решают, доиграют ли следующий сезон. Решение — по
 * возрасту, роли в составе, минутам и контракту, без PRNG; объявивший уходит
 * в межсезонье.
 */
import type { Club, Fixture, League, Player } from '../model/types.ts';
import { dayOf, seasonStartYear } from '../time/date.ts';
import type { PlayerSeasonStats } from '../season/stats.ts';
import { announcesRetirement } from './contracts.ts';

/** День объявлений — 1 марта сезона. */
export function retirementDay(seasonNo: number): number {
  return dayOf({ year: seasonStartYear(seasonNo) + 1, month: 3, day: 1 });
}

/** Доля минут игрока в сыгранных матчах клуба, проценты. */
function playedPct(stats: ReadonlyMap<string, number>, player: Player, clubMatches: number): number {
  if (clubMatches === 0) {
    return 100;
  }
  return Math.min(Math.trunc(((stats.get(player.id) ?? 0) * 100) / (clubMatches * 90)), 100);
}

export interface Announcements<T extends League> {
  readonly league: T;
  /** Объявившие по клубам — для писем. */
  readonly announced: readonly { readonly clubId: string; readonly player: Player }[];
}

export function announceRetirements<T extends League>(
  league: T,
  fixtures: readonly Fixture[],
  playerStats: readonly PlayerSeasonStats[],
  seasonNo: number,
): Announcements<T> {
  const minutes = new Map(playerStats.map((row) => [row.playerId, row.minutes] as const));
  const matches = new Map<string, number>();
  for (const fixture of fixtures) {
    if (fixture.result !== undefined) {
      matches.set(fixture.homeId, (matches.get(fixture.homeId) ?? 0) + 1);
      matches.set(fixture.awayId, (matches.get(fixture.awayId) ?? 0) + 1);
    }
  }
  const announced: { clubId: string; player: Player }[] = [];
  const clubs = league.clubs.map((club): Club => {
    let changed = false;
    const squad = club.squad.map((player) => {
      if (player.retiring === true || !announcesRetirement(player, club, playedPct(minutes, player, matches.get(club.id) ?? 0), seasonNo)) {
        return player;
      }
      changed = true;
      const next: Player = { ...player, retiring: true };
      announced.push({ clubId: club.id, player: next });
      return next;
    });
    return changed ? { ...club, squad } : club;
  });
  return { league: { ...league, clubs }, announced };
}
