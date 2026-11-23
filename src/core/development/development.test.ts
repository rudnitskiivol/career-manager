import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { computeOverall } from '../model/rating.ts';
import type { Club, Player, Position } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV25 } from '../save/testing.ts';
import { setManagedClub } from '../season/board.ts';
import { advanceDay, playRound, playSeason, restDay } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { clearDevPlan, setDevPlan, setMainPosition } from '../season/training.ts';
import {
  canRetrain,
  defaultFocus,
  developmentDay,
  EMPTY_DEVELOPMENT,
  focusOptions,
  INTENSITY_RECOVERY_PCT,
  makeMainPosition,
  planOf,
  recoveryShares,
  RETRAIN_FAR,
  RETRAIN_NEAR,
  retrainNeeded,
  setPlan,
  XP_PER_POINT,
} from './development.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const own = fresh.managedClubId;
const ownClub = fresh.world.clubs.find((club) => club.id === own) as Club;

/** Молодой полевой игрок клуба с запасом роста: на нём калибруется план. */
const youngster = [...ownClub.squad]
  .filter((player) => player.position !== 'GK' && player.potential - player.overall >= 8)
  .sort((a, b) => a.age - b.age)[0] as Player;

function squadPlayer(state: SeasonState, id: string): Player {
  const club = state.world.clubs.find((one) => one.id === state.managedClubId) as Club;
  return club.squad.find((one) => one.id === id) as Player;
}

function advance(state: SeasonState, days: number): SeasonState {
  let current = state;
  const target = state.date + days;
  while (current.date < target) {
    const step = advanceDay(current);
    current = step.stop === 'match-day' ? playRound(current) : step.season;
  }
  return current;
}

describe('план развития', () => {
  it('акцент — только значимый для позиции атрибут, вратарь не переучивается в полевого', () => {
    expect(focusOptions('GK')).not.toContain('shooting');
    expect(focusOptions('ST')).not.toContain('goalkeeping');
    expect(defaultFocus('CB')).toBe('defending');
    expect(defaultFocus('GK')).toBe('goalkeeping');
    const keeper = ownClub.squad.find((player) => player.position === 'GK') as Player;
    expect(canRetrain(keeper, 'CB')).toBe(false);
    expect(canRetrain(youngster, 'GK')).toBe(false);
    expect(canRetrain(youngster, youngster.position)).toBe(false);
    expect(setPlan(EMPTY_DEVELOPMENT, keeper, { focus: 'shooting', intensity: 'normal' })).toEqual({
      ok: false,
      error: 'focus',
    });
  });

  it('только свой игрок получает план; снятие плана убирает его', () => {
    const stranger = fresh.world.clubs.find((club) => club.id !== own)?.squad[0] as Player;
    expect(setDevPlan(fresh, stranger.id, { focus: 'pace', intensity: 'normal' }).error).toBe('unknown');
    const planned = setDevPlan(fresh, youngster.id, { focus: defaultFocus(youngster.position), intensity: 'normal' }).season;
    expect(planOf(planned.development, youngster.id)?.xp).toBe(0);
    expect(clearDevPlan(planned, youngster.id).season.development).toEqual(EMPTY_DEVELOPMENT);
  });

  it('смена акцента сохраняет опыт, смена цели обнуляет переучивание', () => {
    const focus = defaultFocus(youngster.position);
    const target = (['CB', 'DM', 'CM', 'AM', 'ST', 'LW'] as const).find((one) => canRetrain(youngster, one));
    const first = setPlan(EMPTY_DEVELOPMENT, youngster, { focus, intensity: 'normal', position: target });
    if (!first.ok) throw new Error(first.error);
    const day = developmentDay([{ ...youngster, injuryDaysLeft: 0 }], first.value);
    const plan = day.development.plans[0];
    expect(plan?.xp).toBeGreaterThan(0);
    expect(plan?.retrain).toBeGreaterThan(0);
    const refocused = setPlan(day.development, youngster, { focus: 'physical', intensity: 'hard', position: target });
    if (!refocused.ok) throw new Error(refocused.error);
    expect(refocused.value.plans[0]?.xp).toBe(plan?.xp);
    expect(refocused.value.plans[0]?.retrain).toBe(plan?.retrain);
    const untargeted = setPlan(day.development, youngster, { focus, intensity: 'normal' });
    if (!untargeted.ok) throw new Error(untargeted.error);
    expect(untargeted.value.plans[0]?.retrain).toBe(0);
  });
});

describe('рост и переучивание', () => {
  it('калибровка: молодой игрок на обычной нагрузке за сезон прибавляет 3–5 пунктов акцента', () => {
    const focus = defaultFocus(youngster.position);
    const planned = setDevPlan(fresh, youngster.id, { focus, intensity: 'normal' }).season;
    const season = playSeason(planned);
    const after = squadPlayer(season, youngster.id);
    const gain = after.attributes[focus] - youngster.attributes[focus];
    expect(gain).toBeGreaterThanOrEqual(3);
    expect(gain).toBeLessThanOrEqual(5);
    // Сила пересчитана из атрибутов, а не прибавлена отдельно.
    expect(after.overall).toBe(computeOverall(after.attributes, after.position));
    // Высокая нагрузка растит быстрее.
    const hard = playSeason(setDevPlan(fresh, youngster.id, { focus, intensity: 'hard' }).season);
    expect(squadPlayer(hard, youngster.id).attributes[focus]).toBeGreaterThan(after.attributes[focus]);
  });

  it('пункт атрибута — ровно XP_PER_POINT очков, дошедший до потенциала не растёт', () => {
    const focus = defaultFocus(youngster.position);
    const plan = { playerId: youngster.id, focus, intensity: 'normal' as const, xp: XP_PER_POINT - 1, retrain: 0 };
    const grown = developmentDay([youngster], { plans: [plan] });
    expect(grown.squad[0]?.attributes[focus]).toBe(youngster.attributes[focus] + 1);
    const capped = { ...youngster, potential: youngster.overall };
    const still = developmentDay([capped], { plans: [plan] });
    expect(still.squad[0]).toBe(capped);
    expect(still.development.plans[0]?.xp).toBe(plan.xp);
  });

  it('калибровка: молодой игрок осваивает соседнюю позицию за 80 дней, дальнюю — за 160', () => {
    const young = { ...youngster, age: 20, position: 'CB' as const, altPositions: [], injuryDaysLeft: 0 };
    expect(retrainNeeded('CB', 'DM')).toBe(RETRAIN_NEAR);
    expect(retrainNeeded('CB', 'ST')).toBe(RETRAIN_FAR);
    const run = (target: 'DM' | 'ST') => {
      const start = setPlan(EMPTY_DEVELOPMENT, young, { focus: 'defending', intensity: 'normal', position: target });
      if (!start.ok) throw new Error(start.error);
      let state = start.value;
      let squad: readonly Player[] = [young];
      for (let day = 1; day <= 400; day += 1) {
        const step = developmentDay(squad, state);
        squad = step.squad;
        state = step.development;
        if (step.learned.length > 0) {
          expect(squad[0]?.altPositions).toContain(target);
          expect(state.plans[0]?.position).toBeUndefined();
          return day;
        }
      }
      return undefined;
    };
    expect(run('DM')).toBe(80);
    expect(run('ST')).toBe(160);
  });

  it('травмированный не тренируется', () => {
    const plan = { playerId: youngster.id, focus: defaultFocus(youngster.position), intensity: 'hard' as const, xp: 0, retrain: 0 };
    const day = developmentDay([{ ...youngster, injuryDaysLeft: 3 }], { plans: [plan] });
    expect(day.development.plans[0]?.xp).toBe(0);
  });

  it('план ушедшего из клуба игрока снимается', () => {
    const plan = { playerId: 'нет-такого', focus: 'pace' as const, intensity: 'normal' as const, xp: 10, retrain: 0 };
    expect(developmentDay(ownClub.squad, { plans: [plan] }).development.plans).toEqual([]);
  });
});

describe('нагрузка и основная позиция', () => {
  it('нагрузка урезает дневное восстановление фитнеса', () => {
    const tired = { ...youngster, fitness: 60 };
    const league = { ...fresh.world, clubs: [{ ...ownClub, squad: [tired] }] };
    const rested = (intensity: 'light' | 'normal' | 'hard') => {
      const plans = [{ playerId: tired.id, focus: 'pace' as const, intensity, xp: 0, retrain: 0 }];
      return restDay(league, recoveryShares({ plans })).clubs[0]?.squad[0]?.fitness as number;
    };
    const full = restDay(league).clubs[0]?.squad[0]?.fitness as number;
    expect(INTENSITY_RECOVERY_PCT.light).toBe(100);
    expect(rested('light')).toBe(full);
    expect(rested('normal')).toBeLessThan(full);
    expect(rested('hard')).toBeLessThan(rested('normal'));
    expect(rested('hard')).toBe(60 + Math.trunc(((full - 60) * 50) / 100));
  });

  it('знакомая позиция становится основной: сила по её весам, потенциал сдвигается на ту же разницу', () => {
    const familiar: Position = youngster.position === 'CM' ? 'DM' : 'CM';
    const versatile: Player = { ...youngster, altPositions: [familiar] };
    expect(makeMainPosition(versatile, youngster.position)).toBeUndefined();
    const moved = makeMainPosition(versatile, familiar) as Player;
    expect(moved.position).toBe(familiar);
    expect(moved.altPositions).toEqual([youngster.position]);
    expect(moved.overall).toBe(computeOverall(youngster.attributes, familiar));
    expect(moved.potential - moved.overall).toBe(youngster.potential - youngster.overall);
    const roster = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id === own ? { ...club, squad: club.squad.map((one) => (one.id === youngster.id ? versatile : one)) } : club,
        ),
      },
    };
    expect(setMainPosition(fresh, youngster.id, 'GK').error).toBe('position');
    const season = setMainPosition(roster, youngster.id, familiar).season;
    expect(squadPlayer(season, youngster.id).position).toBe(familiar);
  });

  it('детерминизм: один план — один и тот же сезон', () => {
    const planned = setDevPlan(fresh, youngster.id, { focus: defaultFocus(youngster.position), intensity: 'hard' }).season;
    expect(serializeSave({ seed: 1, clubId: own, season: advance(planned, 40), dataset })).toBe(
      serializeSave({ seed: 1, clubId: own, season: advance(planned, 40), dataset }),
    );
  });
});

describe('межсезонье, смена клуба, сейв', () => {
  const planned = advance(
    setDevPlan(fresh, youngster.id, { focus: defaultFocus(youngster.position), intensity: 'normal' }).season,
    20,
  );

  it('план и опыт переживают межсезонье', () => {
    const next = runOffseason(playSeason(planned), dataset);
    expect(planOf(next.development, youngster.id)?.focus).toBe(defaultFocus(youngster.position));
  });

  it('смена клуба обнуляет планы', () => {
    const other = planned.world.clubs.find((club) => club.id !== own) as Club;
    expect(setManagedClub(planned, other.id).development).toEqual(EMPTY_DEVELOPMENT);
  });

  it('план переживает сохранение, сейв версии 25 получает пустые планы', () => {
    const game = { seed: 2026, clubId: own, season: planned, dataset };
    expect(parseSave(serializeSave(game)).season.development).toEqual(planned.development);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV25(root);
    root.version = 25;
    expect(parseSave(JSON.stringify(root)).season.development).toEqual(EMPTY_DEVELOPMENT);
  });
});
