/**
 * Сборка пакета лиги из базы EA FC (sofifa CSV):
 *
 *   npm run pack:fc -- --players FC26.csv [--names ea_fc26_players.csv]
 *     [--faces папка-мини-лиц] [--crests папка-эмблем]
 *     [--countries england,germany,...] [--out packs-local/fc26]
 *     [--id fc26] [--name "EA FC 26"] [--season-end 2026]
 *
 * Пишет папку пакета и zip рядом с ней, затем проверяет пакет тем же
 * разбором, что и игра, и генерирует из него мир.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { generateLeague, parseLeagueDataset } from '../../src/core/index.ts';
import type { RealName } from './convert.ts';
import { convert } from './convert.ts';
import { parseCsv } from './csv.ts';
import { imagesById, shrinkImages } from './images.ts';
import { COUNTRIES, DEFAULT_COUNTRIES } from './leagues.ts';

/** Фото в игре — до 72 px, эмблемы — до 64 px: запас на экраны высокой плотности. */
const FACE_SIZE = 96;
const CREST_SIZE = 128;
const PORTRAIT_BACKGROUND = '#2a3340';

const { values } = parseArgs({
  options: {
    players: { type: 'string' },
    names: { type: 'string' },
    faces: { type: 'string' },
    crests: { type: 'string' },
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

const faceFiles = values.faces === undefined ? new Map<string, string>() : imagesById(values.faces);
const crestFiles = values.crests === undefined ? new Map<string, string>() : imagesById(values.crests, 'light');
const darkCrestFiles = values.crests === undefined ? new Map<string, string>() : imagesById(values.crests, 'dark');
const options = {
  id: values.id,
  name: values.name,
  countries: values.countries.split(',').map((one) => one.trim()).filter((one) => one !== ''),
  europe: { main: values['europe-main'], second: values['europe-second'] },
  seasonEndYear: Number.parseInt(values['season-end'], 10),
};

// Сначала — какие фото вообще есть: битые файлы потом выпадут из пакета.
const firstPass = convert(rows, names, { ...options, photoIds: new Set(faceFiles.keys()) });
const faces = await shrinkImages(
  [...firstPass.photos].map(([file, id]) => ({ key: file, path: faceFiles.get(id) as string })),
  { size: FACE_SIZE, type: 'image/jpeg', quality: 0.8, background: PORTRAIT_BACKGROUND },
);
const { world, report, teamIds } =
  faces.failed.length === 0
    ? firstPass
    : convert(rows, names, {
        ...options,
        photoIds: new Set([...faces.images.keys()].map((file) => file.replace(/\.jpg$/, ''))),
      });
// Эмблемы «light» полноцветные, но нарисованы для светлого фона: слишком
// тёмную (тёмно-синий «Наполи») на тёмном интерфейсе не видно — тогда берётся
// вариант для тёмного фона.
const MIN_CREST_LUMINANCE = 60;
const crestJobs = [...teamIds].flatMap(([short, team]) => {
  const light = crestFiles.get(team);
  const dark = darkCrestFiles.get(team);
  return [
    ...(light === undefined ? [] : [{ key: short, path: light }]),
    ...(dark === undefined || dark === light ? [] : [{ key: `${short}:dark`, path: dark }]),
  ];
});
const shrunkCrests = await shrinkImages(crestJobs, { size: CREST_SIZE, type: 'image/png' });
const crests = { images: new Map<string, Uint8Array>(), failed: shrunkCrests.failed };
let darkCrests = 0;
for (const short of teamIds.keys()) {
  const light = shrunkCrests.images.get(short);
  const dark = shrunkCrests.images.get(`${short}:dark`);
  const tooDark = (shrunkCrests.luminance.get(short) ?? 0) < MIN_CREST_LUMINANCE;
  const chosen = light !== undefined && (!tooDark || dark === undefined) ? light : dark;
  if (chosen !== undefined) crests.images.set(short, chosen);
  if (chosen !== undefined && chosen === dark) darkCrests += 1;
}

// Проверка как при загрузке в игру: поле photo оболочка убирает до разбора.
const withoutPhotos = JSON.parse(JSON.stringify(world, (key, value: unknown) => (key === 'photo' ? undefined : value)));
const league = generateLeague(parseLeagueDataset(withoutPhotos), 1);

const files: Record<string, Uint8Array> = {};
const json = `${JSON.stringify(world, null, 2)}\n`;
files['world.json'] = strToU8(json);
for (const [file, bytes] of faces.images) files[`photos/${file}`] = bytes;
for (const [short, bytes] of crests.images) files[`logos/${short}.png`] = bytes;

const out = resolve(values.out);
rmSync(out, { recursive: true, force: true });
for (const [path, bytes] of Object.entries(files)) {
  const target = resolve(out, path);
  mkdirSync(resolve(target, '..'), { recursive: true });
  writeFileSync(target, bytes);
}
// Картинки уже сжаты: zip их не пережимает.
const zip = zipSync(
  Object.fromEntries(
    Object.entries(files).map(([path, bytes]) => [path, [bytes, { level: path.endsWith('.json') ? 9 : 0 }] as const]),
  ),
);
const zipPath = `${out}.zip`;
writeFileSync(zipPath, zip);

const playerCount = league.clubs.reduce((sum, club) => sum + club.squad.length, 0);
for (const line of report) console.log(line);
console.log(`клубов в мире: ${league.clubs.length}`);
if (values.faces !== undefined) {
  console.log(`фото: ${faces.images.size} из ${playerCount} игроков, не прочитано файлов: ${faces.failed.length}`);
}
if (values.crests !== undefined) {
  const missing = [...teamIds.keys()].filter((short) => !crests.images.has(short));
  console.log(
    `эмблемы: ${crests.images.size} из ${teamIds.size} клубов (для тёмного фона: ${darkCrests}), не прочитано файлов: ${crests.failed.length}`,
  );
  if (missing.length > 0) console.log(`  без эмблемы: ${missing.join(' ')}`);
}
console.log(`пакет: ${out}`);
console.log(`архив: ${zipPath} (${(zip.length / 1024 / 1024).toFixed(1)} МБ, лимит игры 100 МБ)`);
