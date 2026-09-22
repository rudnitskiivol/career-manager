import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player, Position } from '../model/types.ts';
import { FORMATION_IDS } from '../model/types.ts';
import {
  DEFAULT_FORMATION,
  formationById,
  FORMATIONS,
  formationWeights,
  SLOTS_PER_LINEUP,
} from './formations.ts';
import {
  ALT_POSITION_PENALTY,
  effectiveRating,
  FITNESS_PENALTY_MAX,
  OFF_POSITION_PENALTY,
  positionRating,
  ratingWithFitness,
} from './rating.ts';
import {
  assignToSlot,
  autoTactics,
  BENCH_SIZE,
  resolveBench,
  resolveLineup,
  withTactics,
} from './lineup.ts';
import { teamStrength } from '../match/strength.ts';
import { expectedGoals } from '../match/simulate.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 2027);
const club = league.clubs[0] as Club;

describe('формации', () => {
  it('каждая формация — 11 слотов с вратарём первым', () => {
    for (const id of FORMATION_IDS) {
      const formation = formationById(id);
      expect(formation.slots).toHaveLength(SLOTS_PER_LINEUP);
      expect(formation.slots[0]).toBe('GK');
    }
  });

  it('веса линий целые, неотрицательные и в сумме 100', () => {
    for (const id of FORMATION_IDS) {
      const weights = formationWeights(FORMATIONS[id]);
      for (const [line, values] of Object.entries(weights)) {
        let total = 0;
        for (const value of values) {
          expect(Number.isInteger(value), `${id}.${line}`).toBe(true);
          expect(value, `${id}.${line}`).toBeGreaterThanOrEqual(0);
          total += value;
        }
        expect(total, `${id}.${line}`).toBe(100);
      }
    }
  });

  it('вратарь не участвует в атаке', () => {
    for (const id of FORMATION_IDS) {
      expect(formationWeights(FORMATIONS[id]).attack[0], id).toBe(0);
    }
  });

  it('неизвестная формация отвергается', () => {
    expect(() => formationById('4-4-3' as never)).toThrow(/Неизвестная формация/);
  });
});

describe('рейтинг в слоте', () => {
  const player = club.squad.find((one) => one.altPositions.length > 0) as Player;
  const other = (['GK', 'ST', 'CB'] as Position[]).find(
    (position) => position !== player.position && !player.altPositions.includes(position),
  ) as Position;

  it('на своей позиции равен overall', () => {
    expect(positionRating(player, player.position)).toBe(player.overall);
  });

  it('штраф за знакомую позицию меньше, чем за чужую', () => {
    expect(ALT_POSITION_PENALTY).toBeLessThan(OFF_POSITION_PENALTY);
    const alt = player.altPositions[0] as Position;
    expect(positionRating(player, alt)).toBeLessThanOrEqual(player.overall);
    expect(positionRating(player, other)).toBeLessThan(player.overall);
  });

  it('полный фитнес не штрафует, нулевой снимает максимум', () => {
    const fresh = ratingWithFitness(player, player.position, 100);
    const tired = ratingWithFitness(player, player.position, 0);
    expect(fresh).toBe(Math.min(player.overall + player.form, 99));
    expect(fresh - tired).toBe(Math.min(FITNESS_PENALTY_MAX, fresh - 1));
  });

  it('рейтинг всегда в пределах 1..99', () => {
    for (const one of club.squad) {
      for (const position of ['GK', 'CB', 'CM', 'ST'] as Position[]) {
        const rating = effectiveRating(one, position);
        expect(rating).toBeGreaterThanOrEqual(1);
        expect(rating).toBeLessThanOrEqual(99);
      }
    }
  });
});

describe('состав по тактике', () => {
  it('автосостав даёт 11 разных игроков и скамейку', () => {
    const tactics = autoTactics(club.squad, DEFAULT_FORMATION);
    expect(tactics.formation).toBe(DEFAULT_FORMATION);
    expect(tactics.lineup).toHaveLength(SLOTS_PER_LINEUP);
    expect(tactics.bench).toHaveLength(BENCH_SIZE);
    expect(new Set([...tactics.lineup, ...tactics.bench]).size).toBe(SLOTS_PER_LINEUP + BENCH_SIZE);
  });

  it('автосостав детерминирован', () => {
    expect(autoTactics(club.squad, '3-5-2')).toEqual(autoTactics(club.squad, '3-5-2'));
  });

  it('без здоровых игроков состав не собирается', () => {
    expect(() => autoTactics(club.squad.slice(0, 10), DEFAULT_FORMATION)).toThrow(/Не хватает/);
  });

  it('заданный порядок слотов сохраняется', () => {
    expect(resolveLineup(club).map((player) => player.id)).toEqual(club.tactics.lineup);
  });

  it('травмированный заменяется здоровым вне состава', () => {
    const injuredId = club.tactics.lineup[5] as string;
    const patched: Club = {
      ...club,
      squad: club.squad.map((player) =>
        player.id === injuredId ? { ...player, injuryDaysLeft: 7 } : player,
      ),
    };
    const ids = resolveLineup(patched).map((player) => player.id);
    expect(ids).not.toContain(injuredId);
    expect(new Set(ids).size).toBe(SLOTS_PER_LINEUP);
  });

  it('дисквалифицированный заменяется доступным вне состава', () => {
    const suspendedId = club.tactics.lineup[5] as string;
    const patched: Club = {
      ...club,
      squad: club.squad.map((player) =>
        player.id === suspendedId ? { ...player, suspendedMatches: 1 } : player,
      ),
    };
    const ids = resolveLineup(patched).map((player) => player.id);
    expect(ids).not.toContain(suspendedId);
    expect(new Set(ids).size).toBe(SLOTS_PER_LINEUP);
  });

  it('автосостав не берёт дисквалифицированных', () => {
    const suspendedId = club.squad[0]?.id as string;
    const patched = club.squad.map((player) =>
      player.id === suspendedId ? { ...player, suspendedMatches: 2 } : player,
    );
    const tactics = autoTactics(patched, DEFAULT_FORMATION);
    expect([...tactics.lineup, ...tactics.bench]).not.toContain(suspendedId);
  });

  it('пустая тактика закрывается автоматически', () => {
    const empty: Club = { ...club, tactics: { ...club.tactics, lineup: [], bench: [] } };
    const lineup = resolveLineup(empty);
    expect(lineup).toHaveLength(SLOTS_PER_LINEUP);
    expect(resolveBench(empty, lineup)).toHaveLength(BENCH_SIZE);
  });

  it('скамейка не пересекается с составом', () => {
    const lineup = resolveLineup(club);
    const bench = resolveBench(club, lineup);
    const ids = new Set(lineup.map((player) => player.id));
    expect(bench.every((player) => !ids.has(player.id))).toBe(true);
  });

  it('смена формации меняет роли слотов', () => {
    const changed = withTactics(club, autoTactics(club.squad, '4-2-3-1'));
    expect(changed.tactics.formation).toBe('4-2-3-1');
    expect(formationById(changed.tactics.formation).slots).toContain('AM');
  });

  it('состав из неполного списка отвергается', () => {
    const broken = { ...club.tactics, lineup: club.tactics.lineup.slice(0, 10) };
    expect(() => withTactics(club, broken)).toThrow(/11 игроками/);
  });
});

describe('assignToSlot', () => {
  it('игрок из состава меняется местами со слотом', () => {
    const changed = assignToSlot(club.tactics, 1, club.tactics.lineup[7] as string);
    expect(changed.lineup[1]).toBe(club.tactics.lineup[7]);
    expect(changed.lineup[7]).toBe(club.tactics.lineup[1]);
    expect(changed.bench).toEqual(club.tactics.bench);
  });

  it('запасной выходит в состав, вытесненный встаёт первым на скамейку', () => {
    const comingId = club.tactics.bench[2] as string;
    const leavingId = club.tactics.lineup[9] as string;
    const changed = assignToSlot(club.tactics, 9, comingId);
    expect(changed.lineup[9]).toBe(comingId);
    expect(changed.bench[0]).toBe(leavingId);
    expect(changed.bench).not.toContain(comingId);
    expect(new Set(changed.lineup).size).toBe(SLOTS_PER_LINEUP);
  });

  it('повторная установка того же игрока ничего не меняет', () => {
    expect(assignToSlot(club.tactics, 3, club.tactics.lineup[3] as string)).toBe(club.tactics);
  });

  it('слот вне состава отвергается', () => {
    const firstId = club.tactics.lineup[0] as string;
    expect(() => assignToSlot(club.tactics, SLOTS_PER_LINEUP, firstId)).toThrow(/Слот вне состава/);
  });
});

describe('состав влияет на результат', () => {
  // Критерий итерации: подставив слабейших, сила линий должна заметно просесть,
  // иначе решения игрока ничего не меняют.
  const weakest = withTactics(club, {
    ...club.tactics,
    lineup: [...club.squad]
      .sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))
      .slice(0, SLOTS_PER_LINEUP)
      .map((player) => player.id),
    bench: [],
  });

  it('сила линий у сильнейшего состава выше', () => {
    const best = teamStrength(club);
    const worst = teamStrength(weakest);
    expect(worst.attack).toBeLessThan(best.attack);
    expect(worst.midfield).toBeLessThan(best.midfield);
    expect(worst.defence).toBeLessThan(best.defence);
  });

  it('ожидаемые голы падают вместе с составом', () => {
    const rival = league.clubs[1] as Club;
    const strong = expectedGoals(teamStrength(club), teamStrength(rival));
    const feeble = expectedGoals(teamStrength(weakest), teamStrength(rival));
    expect(feeble.home100).toBeLessThan(strong.home100);
    expect(feeble.away100).toBeGreaterThan(strong.away100);
  });
});
