/**
 * Консольная утилита: печатает состав клуба из сгенерированной лиги.
 * Запуск: npm run squad -- [shortName] [seed]
 */
import { readFileSync } from 'node:fs';
import { parseLeagueDataset } from '../core/data/dataset.ts';
import { generateLeague, squadStrength } from '../core/model/generate.ts';
import type { Player } from '../core/model/types.ts';
import { seedFromString } from '../core/random/rng.ts';

const [clubArg, seedArg] = process.argv.slice(2);
const seed = seedArg === undefined ? seedFromString('default') : Number(seedArg);
if (!Number.isInteger(seed)) {
  throw new Error('seed должен быть целым числом');
}

const raw: unknown = JSON.parse(readFileSync('data/leagues/default.json', 'utf8'));
const league = generateLeague(parseLeagueDataset(raw), seed);

const club =
  clubArg === undefined
    ? league.clubs[0]
    : league.clubs.find((item) => item.shortName.toLowerCase() === clubArg.toLowerCase());
if (club === undefined) {
  throw new Error(`Клуб «${clubArg ?? ''}» не найден в лиге`);
}

const money = (value: number): string => `${new Intl.NumberFormat('ru-RU').format(value)} €`;

const status = (player: Player): string => {
  if (player.injuryDaysLeft > 0) {
    return `травма ${player.injuryDaysLeft} дн.`;
  }
  return player.suspendedMatches > 0 ? `дисквалиф. ${player.suspendedMatches} тур.` : 'здоров';
};

console.log(`${league.name} · seed ${seed}`);
console.log(
  `${club.name} (${club.shortName}) · репутация ${club.reputation} · сила состава ${squadStrength(club)}`,
);
console.log(
  `Трансферный бюджет ${money(club.budget.transfer)} · запас по зарплатам ${money(club.budget.wage)}/нед`,
);
console.log('');

console.table(
  club.squad.map((player) => ({
    Поз: player.position,
    Игрок: player.name,
    Возраст: player.age,
    OVR: player.overall,
    POT: player.potential,
    Стоимость: money(player.value),
    'Зарплата/нед': money(player.contract.wage),
    Контракт: `до сезона ${player.contract.untilSeason}`,
    'Другие поз.': player.altPositions.join(', '),
    Статус: status(player),
  })),
);

console.log('');
console.log('Клубы лиги по силе состава:');
console.table(
  [...league.clubs]
    .map((item) => ({
      Клуб: item.name,
      Репутация: item.reputation,
      'Сила состава': squadStrength(item),
      'Лучший OVR': item.squad.reduce((max, player) => Math.max(max, player.overall), 0),
    }))
    .sort((a, b) => b['Сила состава'] - a['Сила состава']),
);
