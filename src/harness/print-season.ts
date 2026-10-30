/**
 * Консольная утилита: сезон считается поминутной симуляцией и печатается таблица.
 * Запуск: npm run season -- [seed]
 */
import { readFileSync } from 'node:fs';
import { parseLeagueDataset } from '../core/data/dataset.ts';
import { generateLeague } from '../core/model/generate.ts';
import { fixturesOfRound, roundCount } from '../core/league/schedule.ts';
import { computeTable } from '../core/league/table.ts';
import { teamStrength } from '../core/match/strength.ts';
import { createSeason } from '../core/season/season.ts';
import { playSeason } from '../core/season/day.ts';
import { topScorers } from '../core/season/stats.ts';
import { seedFromString } from '../core/random/rng.ts';

const [seedArg] = process.argv.slice(2);
const seed = seedArg === undefined ? seedFromString('default') : Number(seedArg);
if (!Number.isInteger(seed)) {
  throw new Error('seed должен быть целым числом');
}

const raw: unknown = JSON.parse(readFileSync('data/leagues/default.json', 'utf8'));
const league = generateLeague(parseLeagueDataset(raw), seed);
const season = playSeason(createSeason(league, seed));
const fixtures = season.fixtures;

const rounds = roundCount(league.clubs.length);
const names = new Map(league.clubs.map((club) => [club.id, club.name]));
const playerNames = new Map(
  league.clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name])),
);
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

const shots = season.playerStats.reduce((sum, row) => sum + row.shots, 0);
console.log(`Ударов за матч: ${(shots / fixtures.length).toFixed(1)}`);
console.log('');

console.log('Тур 1:');
for (const fixture of fixturesOfRound(fixtures, 1)) {
  const home = names.get(fixture.homeId) ?? fixture.homeId;
  const away = names.get(fixture.awayId) ?? fixture.awayId;
  console.log(`  ${home} ${fixture.result?.homeGoals}:${fixture.result?.awayGoals} ${away}`);
}
console.log('');

const [feed] = fixturesOfRound(fixtures, 1);
if (feed !== undefined) {
  console.log(
    `Лента матча ${names.get(feed.homeId) ?? feed.homeId} — ${names.get(feed.awayId) ?? feed.awayId}:`,
  );
  for (const event of feed.events ?? []) {
    const scorer = playerNames.get(event.playerId) ?? event.playerId;
    const assist = event.assistId === undefined ? '' : ` (${playerNames.get(event.assistId)})`;
    console.log(`  ${event.minute}' ${event.homeGoals}:${event.awayGoals} ${scorer}${assist}`);
  }
  console.log('');
}

console.log('Бомбардиры:');
console.table(
  topScorers(season.playerStats, 10).map((row, index) => ({
    '#': index + 1,
    Игрок: playerNames.get(row.playerId) ?? row.playerId,
    Клуб: names.get(row.clubId) ?? row.clubId,
    И: row.matches,
    Голы: row.goals,
    Пас: row.assists,
    Удары: row.shots,
  })),
);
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
