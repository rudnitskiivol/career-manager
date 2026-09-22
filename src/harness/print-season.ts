/**
 * Консольная утилита: сезон считается симуляцией матчей (шаг A) и печатается таблица.
 * Запуск: npm run season -- [seed]
 */
import { readFileSync } from 'node:fs';
import { parseLeagueDataset } from '../core/data/dataset.ts';
import { generateLeague } from '../core/model/generate.ts';
import { fixturesOfRound, generateSchedule, roundCount } from '../core/league/schedule.ts';
import { computeTable } from '../core/league/table.ts';
import { simulateFixtures } from '../core/match/simulate.ts';
import { teamStrength } from '../core/match/strength.ts';
import { createRng, seedFromString } from '../core/random/rng.ts';

const [seedArg] = process.argv.slice(2);
const seed = seedArg === undefined ? seedFromString('default') : Number(seedArg);
if (!Number.isInteger(seed)) {
  throw new Error('seed должен быть целым числом');
}

const raw: unknown = JSON.parse(readFileSync('data/leagues/default.json', 'utf8'));
const league = generateLeague(parseLeagueDataset(raw), seed);
const rng = createRng(seed);
const fixtures = simulateFixtures(
  league.clubs,
  generateSchedule(
    league.clubs.map((club) => club.id),
    rng,
  ),
  rng,
);

const rounds = roundCount(league.clubs.length);
const names = new Map(league.clubs.map((club) => [club.id, club.name]));
const table = computeTable(league.clubs, fixtures);
const goals = fixtures.reduce(
  (sum, fixture) => sum + (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0),
  0,
);
const homeWins = fixtures.filter(
  (fixture) => (fixture.result?.homeGoals ?? 0) > (fixture.result?.awayGoals ?? 0),
).length;
const draws = fixtures.filter(
  (fixture) => fixture.result?.homeGoals === fixture.result?.awayGoals,
).length;
const pct = (count: number): string => `${Math.round((count * 100) / fixtures.length)}%`;

console.log(`${league.name} · seed ${seed}`);
console.log(`Туров: ${rounds} · матчей: ${fixtures.length}`);
console.log(`Голов за матч: ${(goals / fixtures.length).toFixed(2)}`);
console.log(
  `Победы хозяев ${pct(homeWins)} · ничьи ${pct(draws)} · победы гостей ${pct(fixtures.length - homeWins - draws)}`,
);

const strengths = league.clubs.map((club) => teamStrength(club));
const average = (values: readonly number[]): string =>
  (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1);
console.log(
  `Средняя сила линий: атака ${average(strengths.map((line) => line.attack))} · центр ${average(strengths.map((line) => line.midfield))} · оборона ${average(strengths.map((line) => line.defence))}`,
);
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
