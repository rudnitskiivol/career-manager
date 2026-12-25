import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, FormationId, Player, Position } from '../model/types.ts';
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
  moraleBonus,
  OFF_POSITION_PENALTY,
  positionRating,
  ratingWithFitness,
} from './rating.ts';
import {
  assignToSlot,
  autoTactics,
  BENCH_SIZE,
  reshapeTactics,
  resolveBench,
  resolveLineup,
  withTactics,
} from './lineup.ts';
import { teamStrength } from '../match/strength.ts';
import { integrationPenalty } from '../chemistry/chemistry.ts';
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
    expect(fresh).toBe(
      Math.min(player.overall + player.form + moraleBonus(player.morale) - integrationPenalty(player), 99),
    );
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

/** Вклад состава в силу команды: сумма рейтингов с весом слота во всех линиях. */
function weightedSum(squad: readonly Player[], ids: readonly string[], formationId: FormationId): number {
  const formation = formationById(formationId);
  const weights = formationWeights(formation);
  const byId = new Map(squad.map((player) => [player.id, player]));
  return ids.reduce((sum, id, slot) => {
    const weight =
      (weights.defence[slot] as number) + (weights.midfield[slot] as number) + (weights.attack[slot] as number);
    return sum + weight * effectiveRating(byId.get(id) as Player, formation.slots[slot] as Position);
  }, 0);
}

/** Прежний автосостав: слоты по порядку формации, каждому — сильнейший из оставшихся. */
function greedyLineup(squad: readonly Player[], formationId: FormationId): string[] {
  const pool = squad.filter((player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0);
  return formationById(formationId).slots.map((position) => {
    let best = 0;
    for (let i = 1; i < pool.length; i += 1) {
      if (effectiveRating(pool[i] as Player, position) > effectiveRating(pool[best] as Player, position)) {
        best = i;
      }
    }
    return (pool.splice(best, 1)[0] as Player).id;
  });
}

describe('запасной вратарь', () => {
  it('в каждом клубе на скамейке есть вратарь, пока он есть в клубе', () => {
    for (const one of league.clubs) {
      const auto = withTactics(one, autoTactics(one.squad, one.tactics.formation));
      for (const candidate of [one, auto]) {
        const lineup = resolveLineup(candidate);
        const bench = resolveBench(candidate, lineup);
        expect(bench).toHaveLength(BENCH_SIZE);
        expect(new Set([...lineup, ...bench].map((player) => player.id)).size).toBe(SLOTS_PER_LINEUP + BENCH_SIZE);
        const keepers = one.squad.filter((player) => player.position === 'GK').length;
        if (keepers >= 2) expect(bench.some((player) => player.position === 'GK')).toBe(true);
      }
    }
  });

  it('скамейка из семи полевых уступает вратарю последнее место, порядок остальных прежний', () => {
    const lineup = resolveLineup(club);
    const started = new Set(lineup.map((player) => player.id));
    const field = club.squad.filter((player) => player.position !== 'GK' && !started.has(player.id));
    const ids = field.slice(0, BENCH_SIZE).map((player) => player.id);
    const bench = resolveBench(withTactics(club, { ...club.tactics, bench: ids }), lineup);
    expect(bench.slice(0, -1).map((player) => player.id)).toEqual(ids.slice(0, BENCH_SIZE - 1));
    expect(bench.at(-1)?.position).toBe('GK');
  });
});

describe('автосостав без жадности по слотам', () => {
  const clubs = generateLeague(parseLeagueDataset(datasetJson), 2027).clubs;

  it('не слабее прежнего жадного ни у одного клуба и ни в одной формации', () => {
    let better = 0;
    for (const one of clubs) {
      for (const id of FORMATION_IDS) {
        const optimal = weightedSum(one.squad, autoTactics(one.squad, id).lineup, id);
        const greedy = weightedSum(one.squad, greedyLineup(one.squad, id), id);
        expect(optimal, `${one.id} ${id}`).toBeGreaterThanOrEqual(greedy);
        if (optimal > greedy) {
          better += 1;
        }
      }
    }
    expect(better).toBeGreaterThan(0);
  });

  it('ни обмен двух игроков, ни замена со скамейки не улучшают состав', () => {
    for (const id of FORMATION_IDS) {
      const one = clubs[3] as Club;
      const lineup = autoTactics(one.squad, id).lineup;
      const base = weightedSum(one.squad, lineup, id);
      const outside = one.squad.map((player) => player.id).filter((pid) => !lineup.includes(pid));
      for (let a = 0; a < lineup.length; a += 1) {
        for (let b = a + 1; b < lineup.length; b += 1) {
          const swapped = [...lineup];
          swapped[a] = lineup[b] as string;
          swapped[b] = lineup[a] as string;
          expect(weightedSum(one.squad, swapped, id), `${id} ${a}<->${b}`).toBeLessThanOrEqual(base);
        }
        for (const pid of outside) {
          const replaced = [...lineup];
          replaced[a] = pid;
          expect(weightedSum(one.squad, replaced, id), `${id} ${a}<-${pid}`).toBeLessThanOrEqual(base);
        }
      }
    }
  });

  it('сильнейший нападающий играет на острие, а не в центре защиты', () => {
    const one = clubs[0] as Club;
    const striker = [...one.squad]
      .filter((player) => player.position === 'ST')
      .sort((a, b) => b.overall - a.overall)[0] as Player;
    // Нападающий сильнее всех защитников даже в центре обороны — ловушка для жадного обхода.
    const star: Player = { ...striker, overall: 92, attributes: { ...striker.attributes, defending: 90, physical: 90 } };
    const squad = one.squad.map((player) => (player.id === star.id ? star : player));
    const tactics = autoTactics(squad, '4-3-3');
    const slots = formationById('4-3-3').slots;
    expect(slots[tactics.lineup.indexOf(star.id)]).toBe('ST');
  });

  it('прирост силы — в пределах пары пунктов OVR команды', () => {
    let gain = 0;
    for (const one of clubs) {
      const optimal = weightedSum(one.squad, autoTactics(one.squad, DEFAULT_FORMATION).lineup, DEFAULT_FORMATION);
      const greedy = weightedSum(one.squad, greedyLineup(one.squad, DEFAULT_FORMATION), DEFAULT_FORMATION);
      gain += optimal - greedy;
    }
    // Сумма весов слотов — 300, поэтому прирост в пунктах OVR × 100 — это gain × 100 / 300 на клуб.
    const perClubX100 = Math.trunc((gain * 100) / 300 / clubs.length);
    expect(perClubX100).toBeGreaterThanOrEqual(0);
    expect(perClubX100).toBeLessThanOrEqual(200);
  });

  it('пустые слоты закрываются так же, как автосостав', () => {
    const one = clubs[2] as Club;
    const empty: Club = { ...one, tactics: { ...one.tactics, lineup: [], bench: [] } };
    expect(resolveLineup(empty).map((player) => player.id)).toEqual(
      autoTactics(one.squad, one.tactics.formation).lineup,
    );
  });
});

describe('смена схемы', () => {
  it('те же одиннадцать расставляются по новой схеме лучшим образом, скамейка та же', () => {
    const changed = reshapeTactics(club.squad, club.tactics, '4-2-3-1');
    expect(changed.formation).toBe('4-2-3-1');
    expect([...changed.lineup].sort()).toEqual([...club.tactics.lineup].sort());
    expect(changed.bench).toEqual(club.tactics.bench);
    // Ни один обмен двух игроков основы не делает расстановку сильнее.
    const base = weightedSum(club.squad, changed.lineup, '4-2-3-1');
    for (let a = 0; a < changed.lineup.length; a += 1) {
      for (let b = a + 1; b < changed.lineup.length; b += 1) {
        const swapped = [...changed.lineup];
        swapped[a] = changed.lineup[b] as string;
        swapped[b] = changed.lineup[a] as string;
        expect(weightedSum(club.squad, swapped, '4-2-3-1')).toBeLessThanOrEqual(base);
      }
    }
  });

  it('туда и обратно — сила прежняя, детерминирована', () => {
    const there = reshapeTactics(club.squad, club.tactics, '3-5-2');
    expect(reshapeTactics(club.squad, club.tactics, '3-5-2')).toEqual(there);
    const back = reshapeTactics(club.squad, there, club.tactics.formation);
    expect(weightedSum(club.squad, back.lineup, club.tactics.formation)).toBe(
      weightedSum(club.squad, club.tactics.lineup, club.tactics.formation),
    );
  });

  it('травмированного в основе заменяет автосостав', () => {
    const injured = club.tactics.lineup[4] as string;
    const squad = club.squad.map((player) => (player.id === injured ? { ...player, injuryDaysLeft: 5 } : player));
    const changed = reshapeTactics(squad, club.tactics, '4-4-2');
    expect(changed.lineup).not.toContain(injured);
    expect(changed).toEqual(autoTactics(squad, '4-4-2'));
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
