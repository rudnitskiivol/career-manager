import { describe, expect, it } from 'vitest';
import { allDivisions, createSeason, playSeason } from '@core/index';
import { pyramidWorld } from '@core/world/testing.ts';
import { clubMatches, nextClubMatch, playedRounds, tableZone } from './competitions.ts';
import { objectiveText } from './format.ts';

const world = pyramidWorld(7);
const [top, middle, bottom] = allDivisions(world);

describe('зоны таблицы', () => {
  it('второй дивизион: 2 наверх, 4 в плей-офф, 3 вниз', () => {
    const zones = Array.from({ length: 20 }, (_, index) => tableZone(middle!, index + 1));
    expect(zones.slice(0, 2)).toEqual(['promote', 'promote']);
    expect(zones.slice(2, 6)).toEqual(['playoff', 'playoff', 'playoff', 'playoff']);
    expect(zones.slice(6, 17).every((zone) => zone === 'none')).toBe(true);
    expect(zones.slice(17)).toEqual(['relegate', 'relegate', 'relegate']);
  });

  it('у высшего нет повышения, у низшего — вылета', () => {
    expect(tableZone(top!, 1)).toBe('none');
    expect(tableZone(bottom!, 24)).toBe('none');
  });
});

describe('задача совета словами дивизиона', () => {
  it('повышение, плей-офф, прописка и низший дивизион', () => {
    expect(objectiveText(1, top!)).toBe('чемпионство');
    expect(objectiveText(5, top!)).toBe('место не ниже 5');
    expect(objectiveText(17, top!)).toBe('сохранить прописку');
    expect(objectiveText(2, middle!)).toBe('повышение: место не ниже 2');
    expect(objectiveText(6, middle!)).toBe('плей-офф: место не ниже 6');
    expect(objectiveText(12, bottom!)).toBe('место не ниже 12');
    expect(objectiveText(24, bottom!)).toBe('задачи по месту нет');
  });
});

describe('матчи клуба во всех турнирах', () => {
  const clubId = middle!.clubIds[0]!;
  const start = createSeason(world, 7, clubId);

  it('тур дивизиона подписан его названием, кубки — своими', () => {
    const matches = clubMatches(start, clubId);
    expect(nextClubMatch(start, clubId)?.title).toMatch(/^(Дивизион 2 · тур 1|Кубок.*)$/);
    expect(matches.filter((match) => match.kind === 'league')).toHaveLength(38);
    // Даты по возрастанию: плитка следующего матча берёт первый несыгранный.
    expect(matches.map((match) => match.date)).toEqual([...matches.map((match) => match.date)].sort((a, b) => a - b));
  });

  it('после сезона видны плей-офф дивизиона и оба кубка', () => {
    const done = playSeason(start);
    const kinds = new Set(
      allDivisions(done.world)
        .flatMap((division) => division.clubIds)
        .flatMap((id) => clubMatches(done, id).map((match) => match.kind)),
    );
    expect([...kinds].sort()).toEqual(['cup', 'league', 'league-cup', 'playoff']);
    expect(playedRounds(done, middle)).toBe(38);
    const playoff = clubMatches(done, done.fixtures.find((one) => one.competitionId === 'd2/playoff')!.homeId).find(
      (match) => match.kind === 'playoff',
    );
    expect(playoff?.title).toBe('Плей-офф · полуфинал');
  });
});
