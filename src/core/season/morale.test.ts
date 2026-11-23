import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Fixture, League } from '../model/types.ts';
import type { MatchReport } from '../match/minutes.ts';
import { moraleBonus } from '../tactics/rating.ts';
import { playSeason } from './day.ts';
import { applyMatchMorale, corePlayers, MORALE_CALM } from './morale.ts';
import { createSeason, seasonTable } from './season.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);

/** Две команды лиги с моралью на спокойном уровне: сдвиги видны без притяжения. */
function calmLeague(): League {
  return {
    ...league,
    clubs: league.clubs.slice(0, 2).map((club) => ({
      ...club,
      squad: club.squad.map((player) => ({ ...player, morale: MORALE_CALM })),
    })),
  };
}

function playedReport(club: Club, ids: readonly string[]): MatchReport {
  return {
    result: { homeGoals: 0, awayGoals: 0 },
    events: [],
    players: ids.map((playerId) => ({ playerId, clubId: club.id, minutes: 90, shots: 0, goals: 0, assists: 0 })),
    homeShots: 0,
    awayShots: 0,
    homePossession: 50,
  };
}

describe('moraleBonus', () => {
  it('пункт рейтинга за каждые 10 морали от 60, не больше ±4', () => {
    expect(moraleBonus(60)).toBe(0);
    expect(moraleBonus(75)).toBe(1);
    expect(moraleBonus(100)).toBe(4);
    expect(moraleBonus(45)).toBe(-1);
    expect(moraleBonus(0)).toBe(-4);
  });
});

describe('applyMatchMorale', () => {
  const calm = calmLeague();
  const [home, away] = calm.clubs as [Club, Club];
  const fixture: Fixture = {
    id: 'f',
    competitionId: 'test',
    round: 1,
    date: 0,
    homeId: home.id,
    awayId: away.id,
    result: { homeGoals: 2, awayGoals: 0 },
  };
  const starter = home.squad[0]?.id ?? '';
  const loserStarter = away.squad[0]?.id ?? '';

  it('победа поднимает, поражение опускает, сыгравшим — прибавка', () => {
    const next = applyMatchMorale(calm, [fixture], [
      playedReport(home, [starter]),
      playedReport(away, [loserStarter]),
    ]);
    const morale = (club: number, id: string) =>
      next.clubs[club]?.squad.find((player) => player.id === id)?.morale;
    expect(morale(0, starter)).toBe(MORALE_CALM + 3 + 1);
    expect(morale(1, loserStarter)).toBe(MORALE_CALM - 3 + 1);
  });

  it('сильный игрок без минут теряет, слабый — нет', () => {
    const next = applyMatchMorale(calm, [fixture], [playedReport(home, [])]);
    const core = corePlayers(home);
    const sorted = [...home.squad].sort((a, b) => b.overall - a.overall);
    const star = sorted[0]?.id ?? '';
    const reserve = sorted[sorted.length - 1]?.id ?? '';
    expect(core.has(star)).toBe(true);
    expect(core.has(reserve)).toBe(false);
    const morale = (id: string) => next.clubs[0]?.squad.find((player) => player.id === id)?.morale;
    expect(morale(star)).toBe(MORALE_CALM + 3 - 2);
    expect(morale(reserve)).toBe(MORALE_CALM + 3);
  });

  it('роль по контракту меняет обиду на скамейку', () => {
    const sorted = [...home.squad].sort((a, b) => b.overall - a.overall);
    const star = sorted[0]?.id ?? '';
    const reserve = sorted[sorted.length - 1]?.id ?? '';
    const withRoles: League = {
      ...calm,
      clubs: calm.clubs.map((club, index) =>
        index !== 0
          ? club
          : {
              ...club,
              squad: club.squad.map((player) => {
                if (player.id === star) return { ...player, contract: { ...player.contract, role: 'crucial' as const } };
                if (player.id === reserve) return { ...player, contract: { ...player.contract, role: 'important' as const } };
                return player;
              }),
            },
      ),
    };
    const next = applyMatchMorale(withRoles, [fixture], [playedReport(home, [])]);
    const morale = (id: string) => next.clubs[0]?.squad.find((player) => player.id === id)?.morale;
    expect(morale(star)).toBe(MORALE_CALM + 3 - 4);
    expect(morale(reserve)).toBe(MORALE_CALM + 3 - 2);
  });

  it('за сезон на скамейке ключевой падает заметно ниже игрока без роли', () => {
    const sorted = [...home.squad].sort((a, b) => b.overall - a.overall);
    const benched = sorted[1]?.id ?? '';
    const run = (role: 'crucial' | 'sporadic' | undefined): number => {
      let current: League = {
        ...calm,
        clubs: calm.clubs.map((club, index) =>
          index !== 0
            ? club
            : {
                ...club,
                squad: club.squad.map((player) =>
                  player.id === benched && role !== undefined
                    ? { ...player, contract: { ...player.contract, role } }
                    : player,
                ),
              },
        ),
      };
      const draw: Fixture = { ...fixture, result: { homeGoals: 1, awayGoals: 1 } };
      for (let round = 0; round < 20; round += 1) {
        current = applyMatchMorale(current, [draw], [playedReport(home, [])]);
      }
      return current.clubs[0]?.squad.find((player) => player.id === benched)?.morale ?? 0;
    };
    const crucial = run('crucial');
    const plain = run(undefined);
    const sporadic = run('sporadic');
    expect(plain - crucial).toBeGreaterThanOrEqual(10);
    expect(sporadic).toBe(MORALE_CALM);
    expect(crucial).toBeGreaterThan(0);
  });

  it('клуб без матча в туре не меняется', () => {
    const next = applyMatchMorale(calm, [], []);
    expect(next.clubs[0]).toBe(calm.clubs[0]);
  });
});

describe('мораль за сезон', () => {
  const finished = playSeason(createSeason(league, 2026));
  const average = (clubId: string) => {
    const club = finished.world.clubs.find((one) => one.id === clubId) as Club;
    return club.squad.reduce((sum, player) => sum + player.morale, 0) / club.squad.length;
  };

  it('у лидера мораль выше, чем у аутсайдера, все значения в пределах', () => {
    const table = seasonTable(finished);
    expect(average(table[0]?.clubId ?? '')).toBeGreaterThan(average(table[table.length - 1]?.clubId ?? ''));
    for (const player of finished.world.clubs.flatMap((club) => club.squad)) {
      expect(player.morale).toBeGreaterThanOrEqual(0);
      expect(player.morale).toBeLessThanOrEqual(100);
    }
  });

  it('мораль расходится: не упирается в потолок у всех', () => {
    const morale = finished.world.clubs.flatMap((club) => club.squad.map((player) => player.morale));
    expect(new Set(morale).size).toBeGreaterThan(15);
    expect(morale.filter((value) => value === 100).length / morale.length).toBeLessThan(0.1);
  });
});
