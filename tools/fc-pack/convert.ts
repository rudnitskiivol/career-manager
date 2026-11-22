/**
 * Пакет лиги из базы EA FC в формате sofifa (`FC26_*.csv`): реальные клубы,
 * игроки, атрибуты, номера, контракты. Только инструмент автора пакета — в
 * игру не входит и данные базы в репозиторий не попадают.
 *
 * Сила игрока в игре считается своей формулой; атрибуты базы сохраняют
 * пропорции и сдвигаются так, чтобы сила на основной позиции совпала с
 * рейтингом EA.
 */
import type { AttributeKey, Attributes, PlayerSeed, Position, Trait } from '../../src/core/index.ts';
import {
  ATTRIBUTE_KEYS,
  computeOverall,
  filledSquadSize,
  MAX_SQUAD_SIZE,
  POSITION_WEIGHTS,
  SQUAD_QUOTAS,
} from '../../src/core/index.ts';
import type { CountryRule } from './leagues.ts';
import { COUNTRIES } from './leagues.ts';
import { nationId, nationStyle } from './nations.ts';

export type Row = Readonly<Record<string, string>>;

/** Имя игрока из официальной базы EA (`ea_fc26_players.csv`) по id. */
export interface RealName {
  readonly firstName: string;
  readonly lastName: string;
  readonly commonName: string;
}

export interface ConvertOptions {
  readonly id: string;
  readonly name: string;
  readonly countries: readonly string[];
  readonly europe: { readonly main: string; readonly second: string };
  /** Год окончания текущего сезона: контракт до него — последний сезон. */
  readonly seasonEndYear: number;
  /** id игроков EA, для которых есть фото: игроку пишется `photo: <id>.jpg`. */
  readonly photoIds?: ReadonlySet<string>;
}

export interface ConvertResult {
  readonly world: Record<string, unknown>;
  readonly report: readonly string[];
  /** id команды EA по shortName клуба — для эмблем. */
  readonly teamIds: ReadonlyMap<string, string>;
  /** Фото пакета: имя файла в photos/ → id игрока EA. */
  readonly photos: ReadonlyMap<string, string>;
}

const POSITION_MAP: Readonly<Record<string, Position>> = {
  GK: 'GK',
  CB: 'CB',
  LB: 'LB',
  LWB: 'LB',
  RB: 'RB',
  RWB: 'RB',
  CDM: 'DM',
  CM: 'CM',
  CAM: 'AM',
  LM: 'LW',
  LW: 'LW',
  RM: 'RW',
  RW: 'RW',
  CF: 'ST',
  ST: 'ST',
};

const num = (row: Row, key: string): number => {
  const value = Number.parseInt(row[key] ?? '', 10);
  return Number.isNaN(value) ? 0 : value;
};
const avg = (row: Row, keys: readonly string[]): number =>
  Math.round(keys.reduce((sum, key) => sum + num(row, key), 0) / keys.length);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function positions(row: Row): Position[] {
  const mapped = (row.player_positions ?? '')
    .split(',')
    .map((one) => POSITION_MAP[one.trim()])
    .filter((one): one is Position => one !== undefined);
  return [...new Set(mapped)];
}

/** Атрибуты базы: у вратарей лицевых шести нет — они собираются из детальных. */
function rawAttributes(row: Row): Attributes {
  const face = (key: string, detail: readonly string[]) => (row[key] === '' ? avg(row, detail) : num(row, key));
  return {
    pace: face('pace', ['movement_acceleration', 'movement_sprint_speed']),
    shooting: face('shooting', ['attacking_finishing', 'power_shot_power', 'power_long_shots']),
    passing: face('passing', ['attacking_short_passing', 'skill_long_passing', 'mentality_vision']),
    dribbling: face('dribbling', ['skill_dribbling', 'skill_ball_control']),
    defending: face('defending', [
      'defending_marking_awareness',
      'defending_standing_tackle',
      'defending_sliding_tackle',
    ]),
    physical: face('physic', ['power_strength', 'power_stamina', 'power_jumping']),
    goalkeeping: avg(row, [
      'goalkeeping_diving',
      'goalkeeping_handling',
      'goalkeeping_positioning',
      'goalkeeping_reflexes',
    ]),
  };
}

/**
 * Сдвиг весомых для позиции атрибутов на одно и то же число: веса позиции в
 * сумме дают 100, поэтому сила меняется ровно на сдвиг, пока нет упора в 1 или 99.
 */
export function fitAttributes(attributes: Attributes, position: Position, target: number): Attributes {
  const weights = POSITION_WEIGHTS[position];
  let current = { ...attributes };
  for (let step = 0; step < 40; step += 1) {
    const gap = target - computeOverall(current, position);
    if (gap === 0) break;
    const shift = Math.sign(gap) * Math.max(1, Math.trunc(Math.abs(gap) / 2));
    const next = { ...current };
    for (const key of ATTRIBUTE_KEYS as readonly AttributeKey[]) {
      if (weights[key] > 0) next[key] = clamp(next[key] + shift, 1, 99);
    }
    current = next;
  }
  return current;
}

const SHOOTING_STYLES = ['Finesse Shot', 'Power Shot', 'Low Driven Shot', 'Chip Shot', 'Acrobatic'];
const PASSING_STYLES = ['Incisive Pass', 'Tiki Taka', 'Pinged Pass'];
const KEEPER_STYLES = ['Footwork', 'Far Reach', 'Deflector'];

/** Черты по стилям игры (PlayStyles) базы; без совпадений черты выберет игра. */
export function traitsOf(row: Row, position: Position): Trait[] | undefined {
  const raw = (row.player_traits ?? '').split(',').map((one) => one.trim()).filter((one) => one !== '');
  const plus = new Set(raw.filter((one) => one.endsWith('+')).map((one) => one.replace(/\s*\+$/, '')));
  const styles = new Set(raw.map((one) => one.replace(/\s*\+$/, '')));
  const count = (list: readonly string[]) => list.filter((one) => styles.has(one)).length;
  const traits: Trait[] = [];
  const attacker = ['ST', 'LW', 'RW', 'AM'].includes(position);
  if (attacker && (count(SHOOTING_STYLES) >= 2 || SHOOTING_STYLES.some((one) => plus.has(one)))) {
    traits.push('finisher');
  }
  if (['CM', 'AM', 'DM', 'LW', 'RW'].includes(position) && count(PASSING_STYLES) >= 1) {
    traits.push('playmaker');
  }
  if (position === 'GK' && (count(KEEPER_STYLES) >= 2 || KEEPER_STYLES.some((one) => plus.has(one)))) {
    traits.push('shot-stopper');
  }
  if (styles.has('Relentless')) {
    traits.push('tireless');
  }
  return traits.length === 0 ? undefined : traits.slice(0, 3);
}

function displayName(row: Row, names: ReadonlyMap<string, RealName>): string {
  const real = names.get(row.player_id ?? '');
  if (real !== undefined) {
    const full = real.commonName !== '' ? real.commonName : `${real.firstName} ${real.lastName}`.trim();
    if (full !== '') return full;
  }
  return row.short_name ?? '';
}

/** Имя и фамилия для пулов имён нации (молодёжь межсезонья). */
function nameParts(row: Row, names: ReadonlyMap<string, RealName>): readonly [string, string] | undefined {
  const real = names.get(row.player_id ?? '');
  if (real !== undefined && real.firstName !== '' && real.lastName !== '') {
    return [real.firstName, real.lastName];
  }
  const words = (row.long_name ?? '').split(' ').filter((one) => one !== '');
  return words.length >= 2 ? [words[0] as string, words[words.length - 1] as string] : undefined;
}

const SHORT_STOP = new Set(['FC', 'AFC', 'CF', 'SC', 'AC', 'SS', 'SSC', 'US', 'SV', 'VFB', 'VFL', 'TSV', 'FSV', 'TSG', 'RC', 'RCD', 'CD', 'UD', 'SD', 'CA', 'OGC', 'SL', 'SK', 'FK', 'BK', 'IF', 'AS', 'DE', 'DEL', 'LA', 'CLUB', 'CALCIO', 'AND']);

/** Значимые слова названия клуба латиницей, без «FC», «AC» и годов. */
export function clubWords(club: string): string[] {
  return club
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((word) => word !== '' && !SHORT_STOP.has(word) && !/^\d+$/.test(word));
}

/**
 * Короткое имя клуба: 3 латинские буквы, уникальное в мире. Обычно — начало
 * первого слова (Liverpool → LIV); если первое слово общее у нескольких клубов
 * (Manchester, Real), — его буква и начало второго (MCI, RMA).
 */
export function shortNameFor(club: string, taken: Set<string>, shared: ReadonlySet<string>): string {
  const words = clubWords(club);
  const [first = '', second = '', third = ''] = words;
  const letters = words.join('');
  const pair = second === '' ? '' : `${first.slice(0, 1)}${second.slice(0, 2)}`;
  const candidates = [
    ...(shared.has(first) ? [pair, first.slice(0, 3)] : [first.slice(0, 3), pair]),
    third === '' ? '' : `${first[0]}${second[0]}${third[0]}`,
    second === '' ? '' : `${first.slice(0, 2)}${second.slice(0, 1)}`,
    `${letters.slice(0, 1)}${letters.slice(2, 4)}`,
    `${letters.slice(0, 2)}${letters.slice(3, 4)}`,
  ].filter((one) => one.length === 3);
  for (const candidate of candidates) {
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  const base = (letters || 'CLB').slice(0, 2).padEnd(2, 'X');
  for (let index = 1; ; index += 1) {
    const candidate = `${base}${index}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

/** Репутация клуба 1..100 по средней силе 16 лучших игроков. */
export function reputationOf(overalls: readonly number[]): number {
  const best = [...overalls].sort((a, b) => b - a).slice(0, 16);
  const mean = best.reduce((sum, one) => sum + one, 0) / Math.max(best.length, 1);
  return clamp(Math.round(25 + (mean - 58) * 2.6), 1, 100);
}

const capacityOf = (reputation: number): number =>
  clamp(Math.round((6000 + reputation * reputation * 7) / 500) * 500, 1000, 120000);

interface Candidate {
  readonly row: Row;
  readonly seed: PlayerSeed;
  readonly overall: number;
}

function playerSeed(row: Row, names: ReadonlyMap<string, RealName>, options: ConvertOptions): Candidate | undefined {
  const [position, ...rest] = positions(row);
  if (position === undefined) return undefined;
  const overall = clamp(num(row, 'overall'), 1, 99);
  const attributes = fitAttributes(rawAttributes(row), position, overall);
  const computed = computeOverall(attributes, position);
  const year = num(row, 'club_contract_valid_until_year');
  const traits = traitsOf(row, position);
  const number = num(row, 'club_jersey_number');
  const seed: PlayerSeed = {
    name: displayName(row, names),
    position,
    age: clamp(num(row, 'age'), 15, 45),
    ...(rest.length === 0 ? {} : { altPositions: rest.slice(0, 3) }),
    attributes,
    potential: clamp(Math.max(num(row, 'potential'), computed), 1, 99),
    wage: clamp(num(row, 'wage_eur'), 0, 10_000_000),
    contractSeasons: year === 0 ? 1 : clamp(year - options.seasonEndYear + 1, 1, 6),
    nationality: nationId(row.nationality_name ?? ''),
    ...(traits === undefined ? {} : { traits }),
    ...(number >= 1 && number <= 99 ? { number } : {}),
  };
  return { row, seed, overall };
}

/**
 * Нехватку позиции по квотам закрывают свои игроки, у которых она запасная:
 * иначе игра досоздаст выдуманного игрока под силу клуба.
 */
export function coverQuotas(candidates: readonly Candidate[]): Candidate[] {
  const squad = [...candidates];
  const count = (position: Position) => squad.filter((one) => one.seed.position === position).length;
  const quota = new Map(SQUAD_QUOTAS);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [position, need] of SQUAD_QUOTAS) {
      if (count(position) >= need) continue;
      const donor = squad
        .map((one, index) => ({ one, index }))
        .filter(
          ({ one }) =>
            one.seed.position !== 'GK' &&
            count(one.seed.position) > (quota.get(one.seed.position) ?? 0) &&
            (one.seed.altPositions ?? []).includes(position),
        )
        .sort((a, b) => b.one.overall - a.one.overall)[0];
      if (donor === undefined) continue;
      const { seed } = donor.one;
      const altPositions = [seed.position, ...(seed.altPositions ?? []).filter((one) => one !== position)].slice(0, 3);
      squad[donor.index] = { ...donor.one, seed: { ...seed, position, altPositions } };
      changed = true;
    }
  }
  return squad;
}

/** Лучшие игроки клуба, пока состав с достройкой по квотам влезает в лимит. */
function trimSquad(candidates: readonly Candidate[]): Candidate[] {
  const kept: Candidate[] = [];
  for (const candidate of [...candidates].sort((a, b) => b.overall - a.overall)) {
    if (filledSquadSize([...kept, candidate].map((one) => one.seed)) <= MAX_SQUAD_SIZE) {
      kept.push(candidate);
    }
  }
  return kept;
}

export function convert(rows: readonly Row[], names: ReadonlyMap<string, RealName>, options: ConvertOptions): ConvertResult {
  const report: string[] = [];
  const rules: CountryRule[] = options.countries.map((id) => {
    const rule = COUNTRIES.find((one) => one.id === id);
    if (rule === undefined) {
      throw new Error(`Неизвестная страна «${id}»; есть: ${COUNTRIES.map((one) => one.id).join(', ')}`);
    }
    return rule;
  });

  const byLeague = new Map<string, Map<string, Row[]>>();
  for (const row of rows) {
    const league = row.league_id ?? '';
    const clubs = byLeague.get(league) ?? new Map<string, Row[]>();
    const club = row.club_team_id ?? '';
    clubs.set(club, [...(clubs.get(club) ?? []), row]);
    byLeague.set(league, clubs);
  }

  // Запас для оставшихся дыр в квотах: свободные агенты и игроки лиг вне пакета.
  const selected = new Set(rules.flatMap((rule) => rule.divisions.map((division) => division.leagueId)));
  const reserve = rows
    .filter((row) => !selected.has(row.league_id ?? ''))
    .map((row) => playerSeed(row, names, options))
    .filter((one): one is Candidate => one !== undefined)
    .sort((a, b) => b.overall - a.overall || (a.row.player_id ?? '').localeCompare(b.row.player_id ?? ''));
  const reserveUsed = new Set<Candidate>();
  let reinforced = 0;
  const reinforce = (kept: Candidate[]): Candidate[] => {
    const overalls = kept.map((one) => one.overall).sort((a, b) => a - b);
    const ceiling = overalls[Math.trunc(overalls.length / 2)] ?? 99;
    const squad = [...kept];
    for (const [position, need] of SQUAD_QUOTAS) {
      for (let have = squad.filter((one) => one.seed.position === position).length; have < need; have += 1) {
        const pick = reserve.find(
          (one) => !reserveUsed.has(one) && one.seed.position === position && one.overall <= ceiling,
        );
        if (pick === undefined) break;
        reserveUsed.add(pick);
        // Номер у новичка из чужого клуба не переносится: его раздаст игра.
        const seed: { -readonly [K in keyof PlayerSeed]: PlayerSeed[K] } = { ...pick.seed };
        delete seed.number;
        squad.push({ ...pick, seed });
        reinforced += 1;
      }
    }
    return squad;
  };

  const photos = new Map<string, string>();
  const clubTeam = new Map<object, string>();
  const pending: { name: string; reputation: number; shortName?: string }[] = [];
  const takenNames = new Set<string>();
  const nationsUsed = new Set<string>();
  const nationNames = new Map<string, string>();
  const pools = new Map<string, { first: Set<string>; last: Set<string> }>();
  let players = 0;
  let trimmed = 0;

  const countries = rules.map((rule) => {
    nationsUsed.add(rule.id);
    nationNames.set(rule.id, rule.nationality);
    const divisions = rule.divisions.map((division, tier) => {
      const clubs = byLeague.get(division.leagueId);
      if (clubs === undefined) {
        throw new Error(`В базе нет лиги league_id=${division.leagueId} (${rule.id})`);
      }
      const leagueName = [...clubs.values()][0]?.[0]?.league_name ?? division.leagueId;
      if (clubs.size % 2 === 1) {
        throw new Error(`Лига ${leagueName} (${rule.id}): нечётное число клубов ${clubs.size}`);
      }
      const clubSeeds = [...clubs.values()]
        .map((clubRows) => {
          const clubName = clubRows[0]?.club_name ?? '';
          const candidates = clubRows
            .map((row) => playerSeed(row, names, options))
            .filter((one): one is Candidate => one !== undefined);
          const fitting = trimSquad(coverQuotas(candidates));
          trimmed += candidates.length - fitting.length;
          const kept = reinforce(fitting);
          const numbers = new Set<number>();
          const squad = kept.map(({ row, seed }) => {
            let name = seed.name;
            if (takenNames.has(name)) name = row.long_name ?? name;
            if (takenNames.has(name)) name = `${seed.name} (${clubName})`;
            takenNames.add(name);
            nationsUsed.add(seed.nationality as string);
            nationNames.set(seed.nationality as string, row.nationality_name ?? '');
            const parts = nameParts(row, names);
            if (parts !== undefined) {
              const pool = pools.get(seed.nationality as string) ?? { first: new Set(), last: new Set() };
              pool.first.add(parts[0]);
              pool.last.add(parts[1]);
              pools.set(seed.nationality as string, pool);
            }
            const { number, ...withoutNumber } = seed;
            const unique = number !== undefined && !numbers.has(number);
            if (unique) numbers.add(number);
            const id = row.player_id ?? '';
            const photo = options.photoIds?.has(id) === true ? `${id}.jpg` : undefined;
            if (photo !== undefined) photos.set(photo, id);
            return { ...withoutNumber, name, ...(unique ? { number } : {}), ...(photo === undefined ? {} : { photo }) };
          });
          players += squad.length;
          const reputation = reputationOf(kept.map((one) => one.overall));
          const club = {
            name: clubName,
            reputation,
            stadiumCapacity: capacityOf(reputation),
            players: squad,
          };
          clubTeam.set(club, clubRows[0]?.club_team_id ?? '');
          return club;
        })
        .sort((a, b) => b.reputation - a.reputation || a.name.localeCompare(b.name));
      report.push(`${rule.id}: ${leagueName} — ${clubSeeds.length} клубов`);
      pending.push(...clubSeeds);
      return {
        id: `${rule.id}-${tier + 1}`,
        name: leagueName,
        promote: division.promote,
        relegate: division.relegate,
        playoff: division.playoff,
        clubs: clubSeeds,
      };
    });
    return { id: rule.id, name: nationStyle(rule.nationality).name, nation: rule.id, divisions };
  });

  // Короткие имена раздаются после сборки всех клубов: сильные клубы выбирают первыми.
  const firstWords = new Map<string, number>();
  for (const club of pending) {
    const first = clubWords(club.name)[0] ?? '';
    firstWords.set(first, (firstWords.get(first) ?? 0) + 1);
  }
  const shared = new Set([...firstWords].filter(([, count]) => count > 1).map(([word]) => word));
  const takenShort = new Set<string>();
  for (const club of [...pending].sort((a, b) => b.reputation - a.reputation || a.name.localeCompare(b.name))) {
    club.shortName = shortNameFor(club.name, takenShort, shared);
  }
  const teamIds = new Map(pending.map((club) => [club.shortName as string, clubTeam.get(club) ?? '']));

  const allFirst = new Set<string>();
  const allLast = new Set<string>();
  const nations = [...nationsUsed].sort().map((id) => {
    const style = nationStyle(nationNames.get(id) ?? id);
    const pool = pools.get(id);
    pool?.first.forEach((one) => allFirst.add(one));
    pool?.last.forEach((one) => allLast.add(one));
    const withPools = pool !== undefined && pool.first.size >= 10 && pool.last.size >= 10;
    return {
      id,
      name: style.name,
      colors: style.colors,
      pattern: style.pattern,
      ...(withPools ? { firstNames: [...pool.first].sort(), lastNames: [...pool.last].sort() } : {}),
    };
  });

  report.push(`дыры в квотах закрыты игроками вне пакета: ${reinforced}`);
  report.push(`игроков: ${players}, не вошли в лимит ${MAX_SQUAD_SIZE} человек: ${trimmed}, наций: ${nations.length}`);
  return {
    world: {
      id: options.id,
      name: options.name,
      europe: options.europe,
      nations,
      countries,
      firstNames: [...allFirst].sort(),
      lastNames: [...allLast].sort(),
    },
    report,
    teamIds,
    photos,
  };
}
