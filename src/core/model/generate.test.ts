import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import type { LeagueDataset, PlayerSeed } from '../data/dataset.ts';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague, SQUAD_QUOTAS, SQUAD_SIZE, squadStrength } from './generate.ts';
import { computeOverall, POSITION_WEIGHTS } from './rating.ts';
import { numbersValid } from './numbers.ts';
import type { AttributeKey, League, Player } from './types.ts';
import { ATTRIBUTE_KEYS, POSITIONS } from './types.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 12345);

const allPlayers = (source: League) => source.clubs.flatMap((club) => club.squad);

describe('POSITION_WEIGHTS', () => {
  it('веса каждой позиции суммируются в 100', () => {
    for (const position of POSITIONS) {
      const weights = POSITION_WEIGHTS[position];
      const total = ATTRIBUTE_KEYS.reduce((sum, key) => sum + weights[key], 0);
      expect(total, position).toBe(100);
    }
  });

  it('computeOverall не выходит за границы 1..99', () => {
    const max = Object.fromEntries(ATTRIBUTE_KEYS.map((key) => [key, 99])) as Record<
      AttributeKey,
      number
    >;
    const min = Object.fromEntries(ATTRIBUTE_KEYS.map((key) => [key, 1])) as Record<
      AttributeKey,
      number
    >;
    for (const position of POSITIONS) {
      expect(computeOverall(max, position)).toBe(99);
      expect(computeOverall(min, position)).toBe(1);
    }
  });
});

describe('generateLeague', () => {
  it('детерминирован по seed', () => {
    expect(generateLeague(dataset, 777)).toEqual(generateLeague(dataset, 777));
  });

  it('даёт разные лиги для разных seed', () => {
    expect(generateLeague(dataset, 777)).not.toEqual(generateLeague(dataset, 778));
  });

  it('создаёт все клубы датасета в исходном порядке', () => {
    expect(league.clubs.map((club) => club.name)).toEqual(dataset.clubs.map((club) => club.name));
    expect(league.id).toBe(dataset.id);
  });

  it('в каждом составе ровно 25 игроков с заданными квотами позиций', () => {
    expect(SQUAD_SIZE).toBe(25);
    for (const club of league.clubs) {
      expect(club.squad, club.name).toHaveLength(SQUAD_SIZE);
      for (const [position, count] of SQUAD_QUOTAS) {
        const actual = club.squad.filter((player) => player.position === position).length;
        expect(actual, `${club.name} / ${position}`).toBe(count);
      }
    }
  });

  it('держит все числовые поля игрока в допустимых диапазонах', () => {
    for (const player of allPlayers(league)) {
      for (const key of ATTRIBUTE_KEYS) {
        const value = player.attributes[key];
        expect(Number.isInteger(value), `${player.name}.${key}`).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(99);
      }
      expect(player.overall).toBe(computeOverall(player.attributes, player.position));
      expect(player.potential).toBeGreaterThanOrEqual(player.overall);
      expect(player.potential).toBeLessThanOrEqual(99);
      expect(player.age).toBeGreaterThanOrEqual(17);
      expect(player.age).toBeLessThanOrEqual(35);
      expect(player.fitness).toBe(100);
      expect(player.form).toBe(0);
      expect(player.injuryDaysLeft).toBe(0);
      expect(player.morale).toBeGreaterThanOrEqual(55);
      expect(player.morale).toBeLessThanOrEqual(85);
      expect(Number.isInteger(player.value)).toBe(true);
      expect(player.value).toBeGreaterThanOrEqual(25_000);
      expect(Number.isInteger(player.contract.wage)).toBe(true);
      expect(player.contract.wage).toBeGreaterThanOrEqual(1500);
      expect(player.contract.untilSeason).toBeGreaterThanOrEqual(2);
      expect(player.contract.untilSeason).toBeLessThanOrEqual(5);
      expect(player.altPositions).not.toContain(player.position);
    }
  });

  it('не повторяет идентификаторы и имена игроков', () => {
    const players = allPlayers(league);
    expect(new Set(players.map((player) => player.id)).size).toBe(players.length);
    expect(new Set(players.map((player) => player.name)).size).toBe(players.length);
    expect(new Set(league.clubs.map((club) => club.id)).size).toBe(league.clubs.length);
  });

  it('сила состава растёт с репутацией клуба', () => {
    for (const seed of [1, 2, 3, 500, 9001]) {
      const current = generateLeague(dataset, seed);
      const ranked = [...current.clubs].sort((a, b) => b.reputation - a.reputation);
      const average = (clubs: typeof ranked) =>
        clubs.reduce((sum, club) => sum + squadStrength(club), 0) / clubs.length;
      expect(average(ranked.slice(0, 5)), `seed ${seed}`).toBeGreaterThan(
        average(ranked.slice(-5)) + 8,
      );
    }
  });

  it('бюджеты клубов целые и неотрицательные', () => {
    for (const club of league.clubs) {
      expect(Number.isInteger(club.budget.transfer)).toBe(true);
      expect(club.budget.transfer).toBeGreaterThan(0);
      expect(Number.isInteger(club.budget.wage)).toBe(true);
      expect(club.budget.wage).toBeGreaterThan(0);
    }
  });
});

/** FNV-1a над JSON: короткий отпечаток, чтобы заметить любое изменение генерации. */
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

function withPlayers(players: readonly PlayerSeed[], clubIndex = 0): LeagueDataset {
  return {
    ...dataset,
    clubs: dataset.clubs.map((club, index) => (index === clubIndex ? { ...club, players } : club)),
  };
}

describe('generateLeague: вторые позиции', () => {
  it('у вратарей их нет, полевые не получают вратаря', () => {
    for (const seed of [1, 7, 2026]) {
      for (const player of generateLeague(dataset, seed).clubs.flatMap((club) => club.squad)) {
        if (player.position === 'GK') {
          expect(player.altPositions, player.id).toEqual([]);
        } else {
          expect(player.altPositions, player.id).not.toContain('GK');
        }
      }
    }
  });
});

describe('generateLeague: игроки пакета', () => {
  it('встроенная лига без составов генерируется как раньше', () => {
    // Отпечатки сняты с генератора до появления игроков пакета и наций: нация
    // берётся из своего потока PRNG и остальной генерации не сдвигает. Тактика
    // не входит: автосостав проверяется своими тестами и менялся отдельно.
    // Отпечатки обновлены, когда вратари перестали получать вторые позиции —
    // остальные поля игроков совпали побайтово; и когда пулы фамилий потеряли
    // громкие реальные «Maldini» и «van Dijk» (замена на месте, размер пула тот же);
    // и когда однофамильцев стали разводить: имена в отпечаток больше не входят.
    const withoutNations = (league: League) => ({
      ...league,
      clubs: league.clubs.map((club) => {
        const copy: { -readonly [Key in keyof typeof club]?: (typeof club)[Key] } = { ...club };
        delete copy.tactics;
        return {
          ...copy,
          squad: club.squad.map((player) => {
            const one: { -readonly [Key in keyof typeof player]?: (typeof player)[Key] } = { ...player };
            delete one.nationality;
            delete one.traits;
            delete one.number;
            delete one.name;
            return one;
          }),
        };
      }),
    });
    expect(fingerprint(withoutNations(generateLeague(dataset, 1)))).toBe('df64e668');
    expect(fingerprint(withoutNations(generateLeague(dataset, 12345)))).toBe('36a4557d');
  });

  it('берёт заданные поля как есть и достраивает квоты', () => {
    const generated = generateLeague(
      withPlayers([
        { name: 'Ivan Petrov', position: 'ST', age: 24, overall: 81, potential: 88, wage: 90_000 },
        { name: 'Oleg Sidorov', position: 'GK', contractSeasons: 1 },
        { name: 'Pavel Orlov', position: 'ST', altPositions: ['LW'] },
        { name: 'Extra Striker', position: 'ST' },
      ]),
      42,
    );
    const club = generated.clubs[0]!;
    expect(club.squad).toHaveLength(SQUAD_SIZE + 1);
    expect(club.squad.slice(0, 4).map((player) => player.id)).toEqual([
      'ash-01',
      'ash-02',
      'ash-03',
      'ash-04',
    ]);
    for (const [position, count] of SQUAD_QUOTAS) {
      const actual = club.squad.filter((player) => player.position === position).length;
      expect(actual, position).toBe(position === 'ST' ? 3 : count);
    }

    const ivan = club.squad[0]!;
    expect(ivan).toMatchObject({ name: 'Ivan Petrov', age: 24, overall: 81, potential: 88 });
    expect(ivan.contract.wage).toBe(90_000);
    expect(computeOverall(ivan.attributes, 'ST')).toBe(81);
    expect(club.squad[1]!.contract.untilSeason).toBe(1);
    expect(club.squad[2]!.altPositions).toEqual(['LW']);

    const names = allPlayers(generated).map((player) => player.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('нация, черты и номер из пакета берутся как есть и не сдвигают остальных', () => {
    const plain = generateLeague(withPlayers([{ name: 'Ivan Petrov', position: 'ST' }, { name: 'Oleg Sidorov', position: 'GK' }]), 42);
    const given = generateLeague(
      withPlayers([
        { name: 'Ivan Petrov', position: 'ST', nationality: dataset.id, traits: ['finisher', 'leader'], number: 23 },
        { name: 'Oleg Sidorov', position: 'GK', number: 30 },
      ]),
      42,
    );
    const [ivan, oleg] = given.clubs[0]!.squad as [Player, Player];
    expect(ivan).toMatchObject({ nationality: dataset.id, traits: ['finisher', 'leader'], number: 23 });
    expect(oleg.number).toBe(30);
    expect(numbersValid(given.clubs[0]!)).toBe(true);
    // Другие клубы и остальные поля — те же, что без полей пакета.
    expect(given.clubs.slice(1)).toEqual(plain.clubs.slice(1));
    expect({ ...ivan, traits: [], number: 0 }).toEqual({ ...plain.clubs[0]!.squad[0]!, traits: [], number: 0 });
  });

  it('при заданных атрибутах сила вычисляется из них', () => {
    const attributes = {
      pace: 60,
      shooting: 50,
      passing: 90,
      dribbling: 80,
      defending: 40,
      physical: 70,
      goalkeeping: 10,
    };
    const player = generateLeague(withPlayers([{ name: 'A B', position: 'CM', attributes }]), 5)
      .clubs[0]!.squad[0]!;
    expect(player.attributes).toEqual(attributes);
    expect(player.overall).toBe(computeOverall(attributes, 'CM'));
    expect(player.potential).toBeGreaterThanOrEqual(player.overall);
  });

  it('подгоняет атрибуты точно под заданную силу во всём диапазоне', () => {
    for (const position of POSITIONS) {
      for (const overall of [35, 50, 65, 80, 92]) {
        const player = generateLeague(withPlayers([{ name: 'A B', position, overall }]), overall)
          .clubs[0]!.squad[0]!;
        expect(player.overall, `${position} ${overall}`).toBe(overall);
      }
    }
  });

  it('детерминирован по seed и не трогает клубы выше по списку', () => {
    const custom = withPlayers([{ name: 'Ivan Petrov', position: 'ST' }], 19);
    expect(generateLeague(custom, 9)).toEqual(generateLeague(custom, 9));
    const plain = generateLeague(dataset, 9);
    const seeded = generateLeague(custom, 9);
    // RNG общий на лигу: клубы до клуба с пакетом совпадают, у него — свой состав.
    // Имена сверять нельзя: однофамильцев разводят последними, среди имён всей лиги.
    const nameless = (source: League) =>
      source.clubs.slice(0, 19).map((club) => ({ ...club, squad: club.squad.map((player) => ({ ...player, name: '' })) }));
    expect(nameless(seeded)).toEqual(nameless(plain));
    expect(seeded.clubs[19]!.squad[0]!.name).toBe('Ivan Petrov');
  });

  it('сила клуба с частичным составом остаётся в калибровочном коридоре', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const plain = squadStrength(generateLeague(dataset, seed).clubs[10]!);
      const custom = squadStrength(
        generateLeague(withPlayers([{ name: 'A B', position: 'ST', age: 27 }], 10), seed).clubs[10]!,
      );
      expect(Math.abs(custom - plain), `seed ${seed}`).toBeLessThanOrEqual(3);
    }
  });
});

describe('однофамильцы', () => {
  const surnames = (source: League) =>
    source.clubs.map((club) => club.squad.map((player) => player.name.slice(player.name.indexOf(' ') + 1)));

  it('в одном составе фамилии не повторяются, полные имена уникальны в лиге', () => {
    for (const seed of [1, 2, 3, 12345]) {
      const made = generateLeague(dataset, seed);
      for (const names of surnames(made)) {
        expect(new Set(names).size).toBe(names.length);
      }
      const full = allPlayers(made).map((player) => player.name);
      expect(new Set(full).size).toBe(full.length);
    }
  });

  it('игроки пакета сохраняют имена, даже однофамильцы', () => {
    const custom: LeagueDataset = {
      ...dataset,
      clubs: dataset.clubs.map((club, index) =>
        index === 3
          ? { ...club, players: [{ name: 'Ivan Petrov', position: 'ST' }, { name: 'Oleg Petrov', position: 'CB' }] }
          : club,
      ),
    };
    const names = generateLeague(custom, 5).clubs[3]!.squad.map((player) => player.name);
    expect(names).toContain('Ivan Petrov');
    expect(names).toContain('Oleg Petrov');
  });
});
