import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague, SQUAD_SIZE, SQUAD_QUOTAS } from '../model/generate.ts';
import { createRng } from '../random/rng.ts';
import type { Club, League, Player } from '../model/types.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason, seasonTable } from '../season/season.ts';
import { playSeason } from '../season/day.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { contractExpired, renewed, retireChancePct, retires, willRenew } from './contracts.ts';
import { developPlayer, DECLINE_AGE, playtimePct, PRESEASON_MORALE } from './progress.ts';
import { runOffseason } from './offseason.ts';
import { seasonStartDay } from '../time/date.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const finished = playSeason(createSeason(league, 2026));
const next = runOffseason(finished, dataset);

function squadOf(state: { readonly league: League }, index: number): Club {
  return state.league.clubs[index] as Club;
}

function allPlayers(state: { readonly league: League }): Player[] {
  return state.league.clubs.flatMap((club) => [...club.squad]);
}

describe('developPlayer', () => {
  const young = (squadOf(finished, 0).squad.find((p) => p.age <= 21) ?? null) as Player | null;

  it('возраст растёт, форма и фитнес сбрасываются к предсезонным', () => {
    const player = { ...(squadOf(finished, 0).squad[0] as Player), yellowCards: 3, suspendedMatches: 1 };
    const after = developPlayer(player, 1800, 'balanced', createRng(1));
    expect(after.age).toBe(player.age + 1);
    expect(after.fitness).toBe(100);
    expect(after.form).toBe(0);
    expect(after.morale).toBe(PRESEASON_MORALE);
    expect(after.injuryDaysLeft).toBe(0);
    expect(after.yellowCards).toBe(0);
    expect(after.suspendedMatches).toBe(0);
  });

  it('детерминирован по состоянию PRNG', () => {
    const player = squadOf(finished, 0).squad[0] as Player;
    expect(developPlayer(player, 900, 'balanced', createRng(7))).toEqual(
      developPlayer(player, 900, 'balanced', createRng(7)),
    );
  });

  it('игровое время даёт молодому больше роста, чем скамейка', () => {
    if (young === null) {
      return;
    }
    const played = developPlayer(young, 2400, 'balanced', createRng(3)).overall;
    const idle = developPlayer(young, 0, 'balanced', createRng(3)).overall;
    expect(played).toBeGreaterThanOrEqual(idle);
  });

  it('после DECLINE_AGE сила не растёт', () => {
    const veteran: Player = { ...(squadOf(finished, 0).squad[0] as Player), age: DECLINE_AGE + 2 };
    expect(developPlayer(veteran, 2400, 'balanced', createRng(5)).overall).toBeLessThanOrEqual(
      veteran.overall,
    );
  });

  it('доля игрового времени ограничена сотней процентов', () => {
    expect(playtimePct(0)).toBe(0);
    expect(playtimePct(100_000)).toBe(100);
  });

  it('акцент тренировок подтягивает свои атрибуты сильнее, чем сбалансированный', () => {
    const player = squadOf(finished, 0).squad.find((p) => p.position === 'ST') as Player;
    const balanced = developPlayer(player, 1800, 'balanced', createRng(11));
    const attacking = developPlayer(player, 1800, 'attacking', createRng(11));
    expect(attacking.attributes.shooting).toBeGreaterThanOrEqual(balanced.attributes.shooting);
  });
});

describe('контракты', () => {
  const club = squadOf(finished, 0);
  const player = club.squad[0] as Player;

  it('шанс завершить карьеру растёт с возрастом', () => {
    expect(retireChancePct(30)).toBe(0);
    expect(retireChancePct(35)).toBeGreaterThan(0);
    expect(retireChancePct(41)).toBe(100);
    expect(retires({ ...player, age: 41 }, createRng(1))).toBe(true);
    expect(retires({ ...player, age: 25 }, createRng(1))).toBe(false);
  });

  it('истечение контракта считается по номеру нового сезона', () => {
    const until = player.contract.untilSeason;
    expect(contractExpired(player, until)).toBe(false);
    expect(contractExpired(player, until + 1)).toBe(true);
  });

  it('молодой с запасом потенциала продлевается всегда', () => {
    const talent: Player = { ...player, age: 20, overall: 40, potential: 80 };
    expect(willRenew(club, talent)).toBe(true);
  });

  it('новый контракт не истёк на старте сезона', () => {
    const fresh = renewed(player, 4, createRng(2));
    expect(contractExpired(fresh, 4)).toBe(false);
  });
});

describe('runOffseason', () => {
  it('незавершённый сезон возвращается без изменений', () => {
    const fresh = createSeason(league, 2026);
    expect(runOffseason(fresh, dataset)).toBe(fresh);
  });

  it('детерминирован по состоянию сезона', () => {
    expect(runOffseason(finished, dataset)).toEqual(runOffseason(finished, dataset));
  });

  it('новый сезон: номер вырос, календарь пуст, история пополнилась', () => {
    expect(next.seasonNo).toBe(finished.seasonNo + 1);
    expect(next.nextRound).toBe(1);
    expect(next.playerStats).toHaveLength(0);
    expect(next.fixtures).toHaveLength(380);
    expect(next.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);
    expect(next.history).toHaveLength(1);
    expect(next.transfer.deals).toHaveLength(0);
  });

  it('сводка описывает завершённый сезон', () => {
    const table = seasonTable(finished);
    const summary = next.history[0];
    expect(summary?.seasonNo).toBe(finished.seasonNo);
    expect(summary?.championClubId).toBe(table[0]?.clubId);
    expect(summary?.championPoints).toBe(table[0]?.points);
    expect(summary?.managedPlace).toBeGreaterThanOrEqual(1);
    expect(summary?.reputationUp).toContain(table[0]?.clubId);
    expect(summary?.reputationDown).toContain(table[table.length - 1]?.clubId);
    expect(summary?.topScorer?.value).toBeGreaterThan(0);
    expect(summary?.bestPlayer?.value).toBeGreaterThan(0);
  });

  it('арендованные возвращаются к владельцам', () => {
    expect(allPlayers(next).some((player) => player.loan !== undefined)).toBe(false);
  });

  it('не меняет переданное состояние', () => {
    expect(playSeason(createSeason(league, 2026))).toEqual(finished);
  });
});

// Критерий готовности итерации: пять сезонов подряд без деградации данных.
describe('пять сезонов подряд', () => {
  let state = finished;
  // Состояния на старте сезонов 2..5: в середине сезона состав бывает меньше квот
  // из-за трансферов, а межсезонье обязано вернуть его к полному.
  const starts: SeasonState[] = [];
  for (let season = 0; season < 4; season += 1) {
    const start = runOffseason(state, dataset);
    starts.push(start);
    state = playSeason(start);
  }

  it('номера сезонов и история идут по порядку', () => {
    expect(state.seasonNo).toBe(5);
    expect(state.history.map((summary) => summary.seasonNo)).toEqual([1, 2, 3, 4]);
  });

  it('составы держат позиционные квоты и уникальность игроков', () => {
    for (const one of starts) {
      const ids = new Set<string>();
      const names = new Set<string>();
      for (const club of one.league.clubs) {
        expect(club.squad.length, club.id).toBeGreaterThanOrEqual(SQUAD_SIZE);
        for (const [position, quota] of SQUAD_QUOTAS) {
          const count = club.squad.filter((player) => player.position === position).length;
          expect(count, `${club.id}/${position}`).toBeGreaterThanOrEqual(quota);
        }
        for (const player of club.squad) {
          ids.add(player.id);
          names.add(player.name);
        }
      }
      const total = allPlayers(one).length;
      expect(ids.size).toBe(total);
      expect(names.size).toBe(total);
    }
  });

  it('значения игроков остаются в допустимых пределах', () => {
    for (const player of allPlayers(state)) {
      expect(player.age, player.id).toBeGreaterThanOrEqual(17);
      expect(player.age, player.id).toBeLessThanOrEqual(41);
      expect(player.overall, player.id).toBeGreaterThanOrEqual(1);
      expect(player.overall, player.id).toBeLessThanOrEqual(99);
      expect(player.potential, player.id).toBeGreaterThanOrEqual(player.overall);
      expect(player.contract.wage, player.id).toBeGreaterThan(0);
      expect(player.value, player.id).toBeGreaterThan(0);
    }
    for (const club of state.league.clubs) {
      expect(club.reputation, club.id).toBeGreaterThanOrEqual(1);
      expect(club.reputation, club.id).toBeLessThanOrEqual(100);
      expect(club.budget.transfer, club.id).toBeGreaterThanOrEqual(0);
      expect(club.budget.wage, club.id).toBeGreaterThanOrEqual(0);
      expect(club.tactics.lineup).toHaveLength(11);
    }
  });

  it('состояние пятого сезона переживает запись и чтение сейва', () => {
    const game = { seed: 2026, clubId: state.managedClubId, season: state };
    expect(parseSave(serializeSave(game))).toEqual(game);
  });
});

describe('даты нового сезона', () => {
  it('новый сезон начинается 1 августа со своим календарём', () => {
    const dataset = parseLeagueDataset(datasetJson);
    const first = playSeason(createSeason(generateLeague(dataset, 77), 77));
    const second = runOffseason(first, dataset);
    expect(second.date).toBe(seasonStartDay(2));
    const dates = second.fixtures.map((fixture) => fixture.date);
    expect(Math.min(...dates)).toBeGreaterThanOrEqual(seasonStartDay(2));
  });
});
