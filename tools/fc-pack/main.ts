/**
 * Сборка пакета лиги из базы EA FC (sofifa CSV):
 *
 *   npm run pack:fc -- --players FC26.csv [--names ea_fc26_players.csv]
 *     [--countries england,germany,...] [--out packs-local/fc26]
 *     [--id fc26] [--name "EA FC 26"] [--season-end 2026]
 *
 * Пишет папку пакета и zip рядом с ней, затем проверяет пакет тем же
 * разбором, что и игра, и генерирует из него мир.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { zipSync, strToU8 } from 'fflate';
import { generateLeague, parseLeagueDataset } from '../../src/core/index.ts';
import type { RealName } from './convert.ts';
import { convert } from './convert.ts';
import { parseCsv } from './csv.ts';
import { COUNTRIES, DEFAULT_COUNTRIES } from './leagues.ts';

const { values } = parseArgs({
  options: {
    players: { type: 'string' },
    names: { type: 'string' },
    countries: { type: 'string', default: DEFAULT_COUNTRIES.join(',') },
    out: { type: 'string', default: 'packs-local/fc26' },
    id: { type: 'string', default: 'fc26' },
    name: { type: 'string', default: 'EA FC 26' },
    'season-end': { type: 'string', default: '2026' },
    'europe-main': { type: 'string', default: 'Лига чемпионов' },
    'europe-second': { type: 'string', default: 'Лига Европы' },
  },
});

if (values.players === undefined) {
  console.error('Укажите базу игроков: --players FC26_*.csv');
  console.error(`Страны (--countries): ${COUNTRIES.map((one) => one.id).join(', ')}`);
  process.exit(1);
}

const rows = parseCsv(readFileSync(values.players, 'utf8'));
const names = new Map<string, RealName>();
if (values.names !== undefined) {
  for (const row of parseCsv(readFileSync(values.names, 'utf8'))) {
    names.set(row.id ?? '', {
      firstName: row.firstName ?? '',
      lastName: row.lastName ?? '',
      commonName: row.commonName ?? '',
    });
  }
}

const { world, report } = convert(rows, names, {
  id: values.id,
  name: values.name,
  countries: values.countries.split(',').map((one) => one.trim()).filter((one) => one !== ''),
  europe: { main: values['europe-main'], second: values['europe-second'] },
  seasonEndYear: Number.parseInt(values['season-end'], 10),
});

// Проверка как при загрузке в игру: разбор датасета и генерация мира.
const dataset = parseLeagueDataset(world);
const league = generateLeague(dataset, 1);

const out = resolve(values.out);
mkdirSync(out, { recursive: true });
const json = `${JSON.stringify(world, null, 2)}\n`;
writeFileSync(resolve(out, 'world.json'), json);
const zip = zipSync({ 'world.json': strToU8(json) }, { level: 9 });
const zipPath = `${out}.zip`;
mkdirSync(dirname(zipPath), { recursive: true });
writeFileSync(zipPath, zip);

for (const line of report) console.log(line);
console.log(`клубов в мире: ${league.clubs.length}`);
console.log(`пакет: ${out}`);
console.log(`архив: ${zipPath} (${(zip.length / 1024 / 1024).toFixed(1)} МБ, лимит игры 20 МБ)`);
