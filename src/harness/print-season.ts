/**
 * Консольная утилита: календарь сезона со случайными результатами и итоговая таблица.
 * Счёт здесь заглушка до итерации 3, где появится симуляция матча.
 * Запуск: npm run season -- [seed]
 */
import { readFileSync } from 'node:fs';
import { parseLeagueDataset } from '../core/data/dataset.ts';
import { generateLeague } from '../core/model/generate.ts';
import { fixturesOfRound, generateSchedule, roundCount } from '../core/league/schedule.ts';
import { computeTable } from '../core/league/table.ts';
import type { Fixture } from '../core/model/types.ts';
import type { Rng } from '../core/random/rng.ts';
import { createRng, seedFromString } from '../core/random/rng.ts';

const [seedArg] = process.argv.slice(2);
const seed = seedArg === undefined ? seedFromString('default') : Number(seedArg);
if (!Number.isInteger(seed)) {
  throw new Error('seed должен быть целым числом');
}

/** Заглушка распределения голов: ~1.4 гола на команду за матч. */
function randomGoals(rng: Rng): number {
  const roll = rng.nextInt(0, 99);
  if (roll < 25) {
    return 0;
  }
  if (roll < 57) {
    return 1;
  }
  if (roll < 80) {
    return 2;
  }
  if (roll < 92) {
    return 3;
  }
  return roll < 98 ? 4 : 5;
}

const raw: unknown = JSON.parse(readFileSync('data/leagues/default.json', 'utf8'));
const league = generateLeague(parseLeagueDataset(raw), seed);
const rng = createRng(seed);
const fixtures: Fixture[] = generateSchedule(
  league.clubs.map((club) => club.id),
  rng,
).map((fixture) => ({
  ...fixture,
  result: { homeGoals: randomGoals(rng), awayGoals: randomGoals(rng) },
}));

const rounds = roundCount(league.clubs.length);
const names = new Map(league.clubs.map((club) => [club.id, club.name]));
const table = computeTable(league.clubs, fixtures);
const goals = fixtures.reduce(
  (sum, fixture) => sum + (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0),
  0,
);

console.log(`${league.name} · seed ${seed}`);
console.log(`Туров: ${rounds} · матчей: ${fixtures.length}`);
console.log(`Голов за матч: ${(goals / fixtures.length).toFixed(2)} (случайный счёт-заглушка)`);
console.log('');

console.log('Тур 1:');
for (const fixture of fixturesOfRound(fixtures, 1)) {
  const home = names.get(fixture.homeId) ?? fixture.homeId;
  const away = names.get(fixture.awayId) ?? fixture.awayId;
  console.log(`  ${home} ${fixture.result?.homeGoals}:${fixture.result?.awayGoals} ${away}`);
}
console.log('');

console.table(
  table.map((row, index) => ({
    '#': index + 1,
    Клуб: names.get(row.clubId) ?? row.clubId,
    И: row.played,
    В: row.won,
    Н: row.drawn,
    П: row.lost,
    'Мячи': `${row.goalsFor}:${row.goalsAgainst}`,
    '±': row.goalDifference,
    О: row.points,
  })),
);
