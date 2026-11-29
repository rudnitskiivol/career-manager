/**
 * Баланс длинной карьеры (docs/plan.md, итерация 36): все системы вместе за
 * 12 сезонов. Подробный прогон на 20 сезонов — `npm run balance`.
 */
import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';
import { playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { controlledClubId, createSeason } from '../season/season.ts';
import { runOffseason } from './offseason.ts';
import { reputationPull } from './offseason.ts';

const dataset = parseLeagueDataset(datasetJson);

describe('клуб без тренера', () => {
  it('уволенный тренер не ведёт клуб: бывший клуб продлевает игроков как ИИ', () => {
    const fresh = createSeason(worldOfDataset(dataset, generateLeague(dataset, 21)), 21);
    expect(controlledClubId(fresh)).toBe(fresh.managedClubId);
    const fired: SeasonState = { ...fresh, career: { ...fresh.career, employed: false } };
    expect(controlledClubId(fired)).toBe('');
    // Весь состав истекает: клуб тренера отпустил бы всех, клуб ИИ держит сильных.
    const expiring: SeasonState = {
      ...fired,
      world: {
        ...fired.world,
        clubs: fired.world.clubs.map((club) =>
          club.id === fired.managedClubId
            ? { ...club, squad: club.squad.map((player) => ({ ...player, contract: { ...player.contract, untilSeason: 1 } })) }
            : club,
        ),
      },
    };
    const next = runOffseason(playSeason(expiring), dataset);
    const departed = next.history.at(-1)?.departures.filter((one) => one.clubId === fired.managedClubId && one.reason === 'released') ?? [];
    expect(departed.length).toBeLessThan(15);
  }, 120_000);
});

describe('возврат репутации', () => {
  it('пункт возврата за каждые 10 пунктов отрыва от средней дивизиона', () => {
    expect(reputationPull(70, 65)).toBe(0);
    expect(reputationPull(88, 65)).toBe(-2);
    expect(reputationPull(40, 65)).toBe(2);
  });
});

describe('двенадцать сезонов мира', () => {
  it('калибровка: составы в лимите, репутации в разумных пределах, ветераны и голы в норме', () => {
    let state = createSeason(worldOfDataset(dataset, generateLeague(dataset, 2026)), 2026);
    const reputations = (clubs: readonly Club[]) => clubs.map((club) => club.reputation);
    const startMin = Math.min(...reputations(state.world.clubs));
    const startMax = Math.max(...reputations(state.world.clubs));
    const seasonGoals: number[] = [];
    for (let year = 0; year < 12; year += 1) {
      const played = playSeason(state);
      const league = played.fixtures.filter((fixture) => fixture.result !== undefined && !fixture.competitionId.endsWith('/playoff'));
      const goals = league.reduce((sum, fixture) => sum + (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0), 0) / league.length;
      expect(goals).toBeGreaterThanOrEqual(2.4);
      expect(goals).toBeLessThanOrEqual(3.0);
      seasonGoals.push(goals);
      const players = played.world.clubs.flatMap((club) => club.squad);
      // Прогон 20 сезонов на двух seed держит пик в 11%; у этого seed бывает 12,1%.
      expect(players.filter((player) => player.age >= 33).length * 100).toBeLessThanOrEqual(players.length * 13);
      state = runOffseason(played, dataset);
      expect(state.world.clubs.every((club) => club.squad.length <= MAX_SQUAD_SIZE)).toBe(true);
      expect(Math.min(...reputations(state.world.clubs))).toBeGreaterThanOrEqual(startMin - 5);
      expect(Math.max(...reputations(state.world.clubs))).toBeLessThanOrEqual(startMax + 5);
    }
    // Требование раздела 5: в среднем за сезоны — 2,5–3,0 гола за матч.
    const mean = seasonGoals.reduce((sum, goals) => sum + goals, 0) / seasonGoals.length;
    expect(mean).toBeGreaterThanOrEqual(2.5);
    expect(mean).toBeLessThanOrEqual(3.0);
  }, 300_000);
});
