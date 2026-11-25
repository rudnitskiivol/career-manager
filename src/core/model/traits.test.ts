/**
 * Калибровка черт: у каждой эффект заметен на тысячах матчей (или сезонов
 * развития) и укладывается в скромный диапазон. Матчи — поминутный движок
 * на двух клубах лиги по умолчанию, у которых черты сняты, и одна черта
 * выдаётся точечно.
 */
import { describe, expect, it } from 'vitest';
import builtinJson from '../../../data/leagues/builtin.json';
import defaultJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import type { MatchReport, MatchSide } from '../match/minutes.ts';
import { matchSideOf, simulateMatchMinutes } from '../match/minutes.ts';
import { simulateQuickMatch } from '../match/quick.ts';
import { developPlayer } from '../offseason/progress.ts';
import { createRng } from '../random/rng.ts';
import { matchDrain } from '../season/fitness.ts';
import { applyMatchMorale } from '../season/morale.ts';
import { generateLeague } from './generate.ts';
import type { Trait } from './traits.ts';
import { MAX_TRAITS, TRAITS } from './traits.ts';
import type { Club, Fixture, Player } from './types.ts';

const MATCHES = 2000;

const league = generateLeague(parseLeagueDataset(defaultJson), 11);
const plain = (club: Club): Club => ({ ...club, squad: club.squad.map((player) => ({ ...player, traits: [] })) });
const [home0, away0] = [plain(league.clubs[0]!), plain(league.clubs[1]!)];

/** Состав, где у выбранных игроков — черта. */
function withTrait(side: MatchSide, ids: ReadonlySet<string>, trait: Trait): MatchSide {
  const give = (player: Player): Player => (ids.has(player.id) ? { ...player, traits: [trait] } : player);
  return { ...side, lineup: side.lineup.map(give), bench: side.bench.map(give) };
}

function play(home: MatchSide, away: MatchSide, quick = false): MatchReport[] {
  return Array.from({ length: MATCHES }, (_, seed) =>
    quick ? simulateQuickMatch(home, away, createRng(seed + 1)) : simulateMatchMinutes(home, away, createRng(seed + 1)),
  );
}

const homeSide = matchSideOf(home0);
const awaySide = matchSideOf(away0);
const baseline = play(homeSide, awaySide);

const sum = (reports: readonly MatchReport[], value: (report: MatchReport) => number) =>
  reports.reduce((total, report) => total + value(report), 0);
const statOf = (reports: readonly MatchReport[], id: string, key: 'shots' | 'goals' | 'assists') =>
  sum(reports, (report) => report.players.filter((row) => row.playerId === id).reduce((total, row) => total + row[key], 0));
const eventsOf = (reports: readonly MatchReport[], ids: ReadonlySet<string>, kinds: readonly string[]) =>
  sum(reports, (report) => report.events.filter((event) => kinds.includes(event.kind) && ids.has(event.playerId ?? '')).length);
const goals = (reports: readonly MatchReport[], home: boolean) =>
  sum(reports, (report) => (home ? report.result.homeGoals : report.result.awayGoals));
/** Отношение в процентах. */
const pct = (value: number, base: number) => Math.round((value * 100) / base);

const best = (side: MatchSide, key: 'shooting' | 'passing') =>
  [...side.lineup].filter((player) => player.position !== 'GK').sort((a, b) => b.attributes[key] - a.attributes[key])[0]!;
/** Половина полевых игроков состава: доля событий у них показывает перекос веса. */
const half = new Set(homeSide.lineup.filter((player) => player.position !== 'GK').slice(0, 5).map((player) => player.id));
const allHome = new Set(homeSide.lineup.map((player) => player.id));

describe('черты в генерации', () => {
  const builtin = parseLeagueDataset(builtinJson);
  const players = generateLeague(builtin, 2026).clubs.flatMap((club) => club.squad);

  it('0–3 черты: треть без черт, несовместимых пар нет, черты по позиции и возрасту', () => {
    const none = players.filter((player) => player.traits.length === 0).length;
    expect(pct(none, players.length)).toBeGreaterThanOrEqual(30);
    expect(pct(none, players.length)).toBeLessThanOrEqual(42);
    for (const player of players) {
      expect(player.traits.length).toBeLessThanOrEqual(MAX_TRAITS);
      expect(new Set(player.traits).size).toBe(player.traits.length);
      expect(TRAITS.filter((trait) => player.traits.includes(trait))).toEqual(player.traits);
      const has = (trait: Trait) => player.traits.includes(trait);
      expect(has('hothead') && has('composed')).toBe(false);
      expect(has('fragile') && has('iron')).toBe(false);
      expect(has('early-bloomer') && has('late-bloomer')).toBe(false);
      if (has('shot-stopper')) expect(player.position).toBe('GK');
      if (has('finisher')) expect(['ST', 'LW', 'RW', 'AM']).toContain(player.position);
      if (has('early-bloomer') || has('late-bloomer')) expect(player.age).toBeLessThanOrEqual(21);
      if (has('leader')) expect(player.age).toBeGreaterThanOrEqual(28);
    }
  });

  it('каждая черта встречается, ни одна не захватывает лигу', () => {
    for (const trait of TRAITS) {
      const count = players.filter((player) => player.traits.includes(trait)).length;
      expect(count, trait).toBeGreaterThan(30);
      expect(pct(count, players.length), trait).toBeLessThan(25);
    }
  });
});

describe('черты в матче', () => {
  it('«Бомбардир» реализует чаще, голы команды растут скромно', () => {
    const striker = best(homeSide, 'shooting');
    const traited = play(withTrait(homeSide, new Set([striker.id]), 'finisher'), awaySide);
    const rate = (reports: readonly MatchReport[]) =>
      (statOf(reports, striker.id, 'goals') * 10_000) / statOf(reports, striker.id, 'shots');
    expect(pct(rate(traited), rate(baseline))).toBeGreaterThanOrEqual(110);
    expect(pct(rate(traited), rate(baseline))).toBeLessThanOrEqual(150);
    expect(pct(goals(traited, true), goals(baseline, true))).toBeLessThanOrEqual(110);
  });

  it('«Мастер реакции» в воротах снижает голы соперника на 5–25%', () => {
    const keeper = awaySide.lineup[0]!;
    const traited = play(homeSide, withTrait(awaySide, new Set([keeper.id]), 'shot-stopper'));
    const change = pct(goals(traited, true), goals(baseline, true));
    expect(change).toBeGreaterThanOrEqual(75);
    expect(change).toBeLessThanOrEqual(95);
  });

  it('«Плеймейкер» отдаёт больше голевых передач', () => {
    const passer = best(homeSide, 'passing');
    const traited = play(withTrait(homeSide, new Set([passer.id]), 'playmaker'), awaySide);
    const change = pct(statOf(traited, passer.id, 'assists'), statOf(baseline, passer.id, 'assists'));
    expect(change).toBeGreaterThanOrEqual(115);
    expect(change).toBeLessThanOrEqual(170);
  });

  it('«Горячая голова» и «Хладнокровный» перекладывают карточки, не меняя их общего числа', () => {
    const cards = ['yellow-card', 'red-card'];
    const base = eventsOf(baseline, half, cards);
    const hot = play(withTrait(homeSide, half, 'hothead'), awaySide);
    const cool = play(withTrait(homeSide, half, 'composed'), awaySide);
    expect(pct(eventsOf(hot, half, cards), base)).toBeGreaterThanOrEqual(115);
    expect(pct(eventsOf(hot, half, cards), base)).toBeLessThanOrEqual(160);
    expect(pct(eventsOf(cool, half, cards), base)).toBeGreaterThanOrEqual(50);
    expect(pct(eventsOf(cool, half, cards), base)).toBeLessThanOrEqual(85);
    const total = (reports: readonly MatchReport[]) => eventsOf(reports, allHome, cards);
    expect(Math.abs(pct(total(hot), total(baseline)) - 100)).toBeLessThanOrEqual(12);
  });

  it('«Хрупкий» и «Железный» перекладывают травмы, не меняя их общего числа', () => {
    const base = eventsOf(baseline, half, ['injury']);
    const fragile = play(withTrait(homeSide, half, 'fragile'), awaySide);
    const iron = play(withTrait(homeSide, half, 'iron'), awaySide);
    expect(pct(eventsOf(fragile, half, ['injury']), base)).toBeGreaterThanOrEqual(115);
    expect(pct(eventsOf(fragile, half, ['injury']), base)).toBeLessThanOrEqual(170);
    expect(pct(eventsOf(iron, half, ['injury']), base)).toBeGreaterThanOrEqual(30);
    expect(pct(eventsOf(iron, half, ['injury']), base)).toBeLessThanOrEqual(80);
  });

  it('в быстрой симуляции «Бомбардир» чаще автор гола', () => {
    const striker = best(homeSide, 'shooting');
    const quickBase = play(homeSide, awaySide, true);
    const traited = play(withTrait(homeSide, new Set([striker.id]), 'finisher'), awaySide, true);
    const share = (reports: readonly MatchReport[]) => (statOf(reports, striker.id, 'goals') * 1000) / goals(reports, true);
    expect(pct(share(traited), share(quickBase))).toBeGreaterThanOrEqual(108);
    expect(pct(share(traited), share(quickBase))).toBeLessThanOrEqual(135);
  });
});

describe('черты вне матча', () => {
  const player = homeSide.lineup[5]!;

  it('«Неутомимый» тратит за матч на четверть меньше фитнеса', () => {
    const tired = matchDrain(player, 90);
    const tireless = matchDrain({ ...player, traits: ['tireless'] }, 90);
    expect(pct(tireless, tired)).toBeGreaterThanOrEqual(65);
    expect(pct(tireless, tired)).toBeLessThanOrEqual(80);
  });

  /** Мораль клуба после поражения 0:1; `played` — кто сыграл 90 минут. */
  function afterLoss(club: Club, played: readonly Player[]): Club {
    const fixture: Fixture = {
      id: 'f',
      competitionId: 'x',
      round: 1,
      date: 1,
      homeId: club.id,
      awayId: 'rival',
      result: { homeGoals: 0, awayGoals: 1 },
    };
    const report = {
      players: played.map((one) => ({ playerId: one.id, clubId: club.id, minutes: 90, shots: 0, goals: 0, assists: 0 })),
    } as unknown as MatchReport;
    return applyMatchMorale({ id: 'l', name: 'l', clubs: [club] }, [fixture], [report]).clubs[0]!;
  }

  it('«Лидер» на поле смягчает поражение всей команде на пункт морали', () => {
    const calm = { ...home0, squad: home0.squad.map((one) => ({ ...one, morale: 65 })) };
    const starters = calm.squad.slice(0, 11);
    const led = { ...calm, squad: calm.squad.map((one, index) => (index === 0 ? { ...one, traits: ['leader' as const] } : one)) };
    const without = afterLoss(calm, starters);
    const withLeader = afterLoss(led, starters);
    const bench = (club: Club) => club.squad[20]!.morale;
    expect(bench(withLeader) - bench(without)).toBe(1);
    // Лидер на скамейке не помогает.
    expect(bench(afterLoss(led, starters.slice(1)))).toBe(bench(afterLoss(calm, starters.slice(1))));
  });

  it('«Профессионал» не обижается на скамейку', () => {
    const calm = { ...home0, squad: home0.squad.map((one) => ({ ...one, morale: 65 })) };
    const star = [...calm.squad].sort((a, b) => b.overall - a.overall)[0]!;
    const others = calm.squad.filter((one) => one.id !== star.id).slice(0, 11);
    const moraleOf = (club: Club) => club.squad.find((one) => one.id === star.id)!.morale;
    const pro = { ...calm, squad: calm.squad.map((one) => (one.id === star.id ? { ...one, traits: ['professional' as const] } : one)) };
    expect(moraleOf(afterLoss(pro, others)) - moraleOf(afterLoss(calm, others))).toBe(2);
  });

  /**
   * Средний сдвиг силы за межсезонье у игрока возраста `age`, в сотых.
   * Заигранный молодой упирается в потолок роста за сезон, поэтому прибавку
   * в юности видно у игрока без минут.
   */
  function growth(age: number, traits: readonly Trait[], minutes = 2400): number {
    // Сила считается из атрибутов: потенциал задаётся запасом над ней.
    const young = { ...player, age, potential: Math.min(player.overall + 20, 99), traits };
    let total = 0;
    for (let seed = 1; seed <= 1000; seed += 1) {
      total += developPlayer(young, minutes, 'balanced', createRng(seed)).overall - player.overall;
    }
    return Math.round(total / 10);
  }

  it('«Раннее развитие»: быстрее в юности, рост кончается в 25, спад с 30', () => {
    expect(growth(20, ['early-bloomer'], 0) - growth(20, [], 0)).toBeGreaterThanOrEqual(50);
    expect(growth(26, ['early-bloomer'])).toBeLessThan(50);
    expect(growth(26, [])).toBeGreaterThan(300);
    expect(growth(30, ['early-bloomer'])).toBeLessThan(-50);
    expect(Math.abs(growth(30, []))).toBeLessThan(50);
  });

  it('«Позднее развитие»: медленнее в юности, растёт до 29, спад с 33', () => {
    expect(growth(20, [], 0) - growth(20, ['late-bloomer'], 0)).toBeGreaterThanOrEqual(30);
    expect(growth(28, ['late-bloomer'])).toBeGreaterThan(300);
    expect(Math.abs(growth(28, []))).toBeLessThan(50);
    expect(growth(32, ['late-bloomer'])).toBeGreaterThanOrEqual(-50);
    // Игрок основы с 2-го года спада сдаёт на пункт меньше (итерация 30), но спад виден.
    expect(growth(32, [])).toBeLessThan(-50);
  });
});
