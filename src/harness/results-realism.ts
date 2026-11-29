/**
 * Правдоподобие результатов лиги за несколько сезонов (docs/plan.md, итерация 38):
 * исходы, очки чемпиона и последнего, фавориты и сенсации, серии, интрига.
 * Запуск: npm run results -- [сезонов] [seed]
 */
import { readFileSync } from 'node:fs';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from '../core/data/dataset.ts';
import { DEFAULT_MANAGER } from '../core/career/manager.ts';
import { resultsStats } from '../core/league/realism.ts';
import type { ResultsStats } from '../core/league/realism.ts';
import { generateLeague, squadStrength } from '../core/model/generate.ts';
import { teamStrength } from '../core/match/strength.ts';
import { runOffseason } from '../core/offseason/offseason.ts';
import { seedFromString } from '../core/random/rng.ts';
import { playSeason } from '../core/season/day.ts';
import type { SeasonState } from '../core/season/season.ts';
import { createSeason, divisionFixtures } from '../core/season/season.ts';
import { allDivisions } from '../core/world/world.ts';

const [seasonsArg, seedArg] = process.argv.slice(2);
const seasons = seasonsArg === undefined ? 5 : Number(seasonsArg);
const seed = seedArg === undefined ? seedFromString('career-2026') : Number(seedArg);

const dataset = parseLeagueDataset(JSON.parse(readFileSync('data/leagues/builtin.json', 'utf8')));
let state: SeasonState = createSeason(
  worldOfDataset(dataset, generateLeague(dataset, seed)),
  seed,
  undefined,
  1,
  DEFAULT_MANAGER,
  datasetCoefficients(dataset),
);

const columns: readonly (keyof ResultsStats)[] = [
  'homeWin100', 'draw100', 'awayWin100', 'championPpg100', 'lastPpg100',
  'favouriteWin100', 'upset100', 'longestWins', 'longestWinless', 'clinchedRoundsLeft',
];
const percent = new Set<keyof ResultsStats>(['homeWin100', 'draw100', 'awayWin100', 'favouriteWin100', 'upset100']);
const show = (key: keyof ResultsStats, value: number) =>
  percent.has(key) ? (value / 100).toFixed(1) : key.endsWith('Ppg100') ? (value / 100).toFixed(2) : String(value);

console.log(`сезонов ${seasons}, seed ${seed}`);
console.log(['сез', 'див', ...['дом%', 'ничья%', 'гости%', 'чемп о/м', 'посл о/м', 'фавор%', 'сенс%', 'серияП', 'безП', 'досрочно']].join('\t'));
const totals = new Map<number, ResultsStats[]>();
// Исходы для фаворита по корзинам разрыва силы: [победа, ничья, поражение].
const buckets = [1, 3, 5, 8, 12];
const byGap = buckets.map(() => [0, 0, 0]);
const spreads: number[] = [];
let goals = 0;
let matches = 0;
for (let year = 1; year <= seasons; year += 1) {
  const strength = new Map(state.world.clubs.map((club) => [club.id, squadStrength(club)]));
  const lines = state.world.clubs.map((club) => teamStrength(club));
  const lineGap = lines.reduce((sum, one) => sum + one.attack - one.defence, 0) / lines.length;
  console.log(`сезон ${state.seasonNo}: атака − оборона по составам ${lineGap.toFixed(2)}`);
  const played = playSeason(state);
  for (const division of allDivisions(played.world)) {
    const values = division.clubIds.map((id) => strength.get(id) ?? 0);
    spreads.push(Math.max(...values) - Math.min(...values));
    for (const fixture of divisionFixtures(played.fixtures, division)) {
      const gap = (strength.get(fixture.homeId) ?? 0) - (strength.get(fixture.awayId) ?? 0);
      const result = fixture.result;
      if (result === undefined) continue;
      goals += result.homeGoals + result.awayGoals;
      matches += 1;
      if (gap === 0) continue;
      const own = Math.sign(gap) * (result.homeGoals - result.awayGoals);
      const index = buckets.filter((from) => Math.abs(gap) >= from).length - 1;
      const row = byGap[index] as number[];
      row[own > 0 ? 0 : own === 0 ? 1 : 2] = (row[own > 0 ? 0 : own === 0 ? 1 : 2] as number) + 1;
    }
    const stats = resultsStats(divisionFixtures(played.fixtures, division), strength);
    totals.set(division.tier, [...(totals.get(division.tier) ?? []), stats]);
    console.log([played.seasonNo, division.id, ...columns.map((key) => show(key, stats[key]))].join('\t'));
  }
  state = runOffseason(played, dataset);
}
for (const [tier, list] of [...totals.entries()].sort((a, b) => a[0] - b[0])) {
  const mean = (key: keyof ResultsStats) => Math.round(list.reduce((sum, one) => sum + one[key], 0) / list.length);
  console.log(['итого', `уровень ${tier}`, ...columns.map((key) => show(key, mean(key)))].join('\t'));
}
console.log(`голов за матч: ${(goals / Math.max(matches, 1)).toFixed(2)}`);
console.log(`разброс силы в дивизионе: ${Math.min(...spreads)}–${Math.max(...spreads)}, в среднем ${(spreads.reduce((a, b) => a + b, 0) / spreads.length).toFixed(1)}`);
buckets.forEach((from, index) => {
  const [win, drawn, lost] = byGap[index] as number[];
  const all = (win ?? 0) + (drawn ?? 0) + (lost ?? 0);
  const p = (value = 0) => ((value * 100) / Math.max(all, 1)).toFixed(1);
  console.log(`разрыв от ${from}: матчей ${all}, фаворит ${p(win)}% / ничья ${p(drawn)}% / слабый ${p(lost)}%`);
});
