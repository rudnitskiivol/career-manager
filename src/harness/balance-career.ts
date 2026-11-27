/**
 * Консольный прогон длинной карьеры для проверки баланса всех систем вместе:
 * сила и возраст лиги, бюджеты, рынок, свободные агенты, мораль, сыгранность,
 * клуб тренера. Тренер либо пассивен, либо продлевает ключевых игроков.
 * Запуск: npm run balance -- [сезонов] [seed] [passive|renew]
 */
import { readFileSync } from 'node:fs';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from '../core/data/dataset.ts';
import { DEFAULT_MANAGER } from '../core/career/manager.ts';
import { integrationOf } from '../core/chemistry/chemistry.ts';
import { generateLeague, squadStrength } from '../core/model/generate.ts';
import type { Club, Player, World } from '../core/model/types.ts';
import { runOffseason } from '../core/offseason/offseason.ts';
import { seedFromString } from '../core/random/rng.ts';
import { playSeason } from '../core/season/day.ts';
import { expiringPlayers, renewalDemand, renewContract } from '../core/season/renewal.ts';
import type { SeasonState } from '../core/season/season.ts';
import { createSeason, divisionTable } from '../core/season/season.ts';
import { resolveLineup } from '../core/tactics/lineup.ts';
import { expectedRole } from '../core/transfer/talks.ts';
import { allDivisions } from '../core/world/world.ts';

const [seasonsArg, seedArg, modeArg] = process.argv.slice(2);
const seasons = seasonsArg === undefined ? 20 : Number(seasonsArg);
const seed = seedArg === undefined ? seedFromString('career-2026') : Number(seedArg);
const mode = modeArg === 'renew' ? 'renew' : 'passive';

const dataset = parseLeagueDataset(JSON.parse(readFileSync('data/leagues/builtin.json', 'utf8')));
const world = worldOfDataset(dataset, generateLeague(dataset, seed));
let state: SeasonState = createSeason(world, seed, undefined, 1, DEFAULT_MANAGER, datasetCoefficients(dataset));

const avg = (values: readonly number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));
const fmt = (value: number, digits = 1) => value.toFixed(digits);
const m = (euro: number) => `${fmt(euro / 1_000_000)}m`;

/** Тренер «продлевает ключевых»: каждый истекающий игрок основы — по запросу. */
function renewCore(current: SeasonState): SeasonState {
  let next = current;
  const club = next.world.clubs.find((one) => one.id === next.managedClubId) as Club;
  const strength = squadStrength(club);
  for (const player of expiringPlayers(next)) {
    if (player.overall < strength - 4) continue;
    const role = expectedRole(player, club);
    const step = renewContract(next, player.id, { wage: renewalDemand(player, role, false), years: 3, role, bonus: 0 });
    next = step.season;
  }
  return next;
}

function tierClubs(source: World, tier: number): Club[] {
  const ids = new Set(allDivisions(source).filter((division) => division.tier === tier).flatMap((division) => division.clubIds));
  return source.clubs.filter((club) => ids.has(club.id));
}

console.log(`сезонов ${seasons}, seed ${seed}, тренер: ${mode}`);
console.log(
  [
    'сез', 'гол/м', 'дом%', 'бомб', 'OVR', 'топ1', 'возр', '33+%', 'сост', 'мин', 'макс', 'бюдж1', 'вед1',
    'сделки', 'сумма', 'агенты', 'агOVR', 'морал', '<40%', 'несыгр%', 'репут', 'клуб:место', 'сост', 'сила', 'доверие',
  ].join('\t'),
);

for (let year = 1; year <= seasons; year += 1) {
  if (mode === 'renew') state = renewCore(state);
  const startBudget = avg(tierClubs(state.world, 1).map((club) => club.budget.transfer));
  const startWage = avg(tierClubs(state.world, 1).map((club) => club.budget.wage));
  const played = playSeason(mode === 'renew' ? state : state);
  // Второй проход продлений в январе ядро не делает: пассивный тренер не продлевает вовсе.
  const finished = played;
  const league = finished.fixtures.filter((fixture) => fixture.result !== undefined && !fixture.competitionId.endsWith('/playoff'));
  const goals = avg(league.map((fixture) => (fixture.result?.homeGoals ?? 0) + (fixture.result?.awayGoals ?? 0)));
  const home = pct(league.filter((fixture) => (fixture.result?.homeGoals ?? 0) > (fixture.result?.awayGoals ?? 0)).length, league.length);
  const top = allDivisions(finished.world).find((division) => division.tier === 1)!;
  const topIds = new Set(top.clubIds);
  const scorer = Math.max(0, ...finished.playerStats.filter((row) => topIds.has(row.clubId)).map((row) => row.goals));
  const players: Player[] = finished.world.clubs.flatMap((club) => club.squad);
  const topPlayers = tierClubs(finished.world, 1).flatMap((club) => club.squad);
  const sizes = finished.world.clubs.map((club) => club.squad.length);
  const lineups = finished.world.clubs.flatMap((club) => resolveLineup(club));
  const managed = finished.world.clubs.find((club) => club.id === finished.managedClubId) as Club;
  const division = allDivisions(finished.world).find((one) => one.clubIds.includes(managed.id))!;
  const place = divisionTable(finished.world, finished.fixtures, division).findIndex((row) => row.clubId === managed.id) + 1;
  const reps = finished.world.clubs.map((club) => club.reputation);
  console.log(
    [
      finished.seasonNo,
      fmt(goals, 2),
      home,
      scorer,
      fmt(avg(players.map((player) => player.overall))),
      fmt(avg(topPlayers.map((player) => player.overall))),
      fmt(avg(players.map((player) => player.age))),
      pct(players.filter((player) => player.age >= 33).length, players.length),
      fmt(avg(sizes)),
      Math.min(...sizes),
      Math.max(...sizes),
      m(startBudget),
      `${fmt(startWage / 1000, 0)}k`,
      finished.transfer.deals.length,
      m(finished.transfer.deals.reduce((sum, deal) => sum + deal.fee, 0)),
      finished.freeAgents.length,
      fmt(avg(finished.freeAgents.map((agent) => agent.player.overall))),
      fmt(avg(players.map((player) => player.morale))),
      pct(players.filter((player) => player.morale < 40).length, players.length),
      pct(lineups.filter((player) => integrationOf(player) < 1000).length, lineups.length),
      `${Math.min(...reps)}-${fmt(avg(reps), 0)}-${Math.max(...reps)}`,
      `${managed.shortName}:${division.tier}/${place}`,
      managed.squad.length,
      squadStrength(managed),
      finished.career.employed ? finished.career.trust : 'уволен',
    ].join('\t'),
  );
  state = runOffseason(finished, dataset);
}

// Разнообразие чемпионов дивизиона клуба тренера и разброс репутаций.
const champions = state.history.map((summary) => summary.championClubId);
const counts = new Map<string, number>();
for (const id of champions) counts.set(id, (counts.get(id) ?? 0) + 1);
console.log(
  'чемпионы:',
  [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => `${id}×${count}`).join(' '),
);
