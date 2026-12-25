import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import { createSeason, seasonTable } from '../season/season.ts';
import { playRound, playSeason } from '../season/day.ts';
import type { LiveRound } from '../season/live.ts';
import {
  advanceLive,
  liveAssistant,
  liveSnapshot,
  liveSubstitute,
  restoreLive,
  startLiveRound,
} from '../season/live.ts';
import { TRUST_START } from '../career/types.ts';
import { DEFAULT_MANAGER } from '../career/manager.ts';
import { canonicalJson } from './json.ts';
import { EMPTY_MAIL } from '../season/mail.ts';
import { EMPTY_CUP } from '../season/cup.ts';
import type { SaveData, SaveGame } from './save.ts';
import { applyMigrations, parseSave, SAVE_VERSION, serializeSave } from './save.ts';
import { toV17 } from './testing.ts';
import { EMPTY_FINANCE } from '../season/finance.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const clubId = (league.clubs[0] as { id: string }).id;

const fresh: SaveGame = { seed: 2026, clubId, season: createSeason(league, 2026) };
// Журнала денег до версии 31 не было: сейвы старых версий грузятся с пустым,
// поэтому и эталон середины сезона держит журнал пустым.
const midSeason: SaveGame = { ...fresh, season: { ...playRound(playRound(fresh.season)), finance: EMPTY_FINANCE } };

describe('canonicalJson', () => {
  it('ключи идут по алфавиту независимо от порядка полей', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it('поля со значением undefined опускаются', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });

  it('нечисловые значения и функции отвергаются', () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(/конечные числа/);
    expect(() => canonicalJson({ a: () => 1 })).toThrow(/нельзя сохранить/);
  });
});

describe('serializeSave и parseSave', () => {
  it('состояние восстанавливается без потерь', () => {
    expect(parseSave(serializeSave(midSeason))).toEqual(midSeason);
  });

  it('повторная запись загруженного сейва даёт тот же текст', () => {
    const text = serializeSave(midSeason);
    expect(serializeSave(parseSave(text))).toBe(text);
  });

  it('в тексте есть номер версии схемы', () => {
    expect(parseJsonVersion(serializeSave(fresh))).toBe(SAVE_VERSION);
  });

  it('сезон продолжается после загрузки и совпадает с несохранённым', () => {
    const loaded = parseSave(serializeSave(midSeason));
    expect(seasonTable(playSeason(loaded.season))).toEqual(
      seasonTable(playSeason(midSeason.season)),
    );
  });

  it('лента и статистика сыгранных матчей сохраняются', () => {
    const loaded = parseSave(serializeSave(midSeason));
    const played = loaded.season.fixtures.filter((fixture) => fixture.result !== undefined);
    expect(played.length).toBe(20);
    expect(played.every((fixture) => fixture.events !== undefined)).toBe(true);
    expect(loaded.season.playerStats.length).toBeGreaterThan(0);
  });

  it('недоигранный матч продолжается с той же минуты', () => {
    const live = liveSubstitute(advanceLive(startLiveRound(midSeason.season) as LiveRound, 55), 9, 0);
    const saved: SaveGame = { ...midSeason, live: liveSnapshot(live) };
    const loaded = parseSave(serializeSave(saved));
    expect(loaded.live).toEqual(liveSnapshot(live));
    expect(restoreLive(loaded.season, loaded.live as NonNullable<SaveGame['live']>)).toEqual(live);
  });

  it('матч, начатый до версии 36, доигрывается с помощником', () => {
    const start = startLiveRound(midSeason.season) as LiveRound;
    const old = JSON.parse(serializeSave({ ...midSeason, live: { ...liveSnapshot(start), minute: 75 } })) as SaveData;
    const loaded = parseSave(canonicalJson({ ...old, version: 35 }));
    expect(loaded.live?.moves).toEqual([{ kind: 'assistant', minute: 0 }]);
    expect(restoreLive(loaded.season, loaded.live as NonNullable<SaveGame['live']>)).toEqual(
      advanceLive(liveAssistant(start), 75),
    );
  });

  it('сейв без живого матча остаётся без поля live', () => {
    expect(parseSave(serializeSave(fresh)).live).toBeUndefined();
  });
});

describe('отказы при загрузке', () => {
  it('не JSON', () => {
    expect(() => parseSave('{сломано')).toThrow(/не JSON/);
  });

  it('версия из будущего', () => {
    expect(() => parseSave(canonicalJson({ version: 99, game: {} }))).toThrow(/не поддерживается/);
  });

  it('пропущенное поле указывается в ошибке', () => {
    const broken = JSON.parse(serializeSave(fresh)) as { game: Record<string, unknown> };
    delete broken.game.seed;
    expect(() => parseSave(canonicalJson(broken))).toThrow(/game\.seed/);
  });

  it('нецелое значение отвергается', () => {
    const broken = JSON.parse(serializeSave(fresh)) as {
      game: { season: { nextRound: unknown } };
    };
    broken.game.season.nextRound = 1.5;
    expect(() => parseSave(canonicalJson(broken))).toThrow(/nextRound — ожидается целое/);
  });

  it('клуб игрока обязан быть в лиге', () => {
    expect(() => parseSave(serializeSave({ ...fresh, clubId: 'нет-такого' }))).toThrow(
      /отсутствует в лиге/,
    );
  });
});

interface OldSave {
  version: number;
  game: {
    season: {
      fixtures: { round: number; date: number }[];
      transfer: { incoming: Record<string, unknown>[]; deals: Record<string, unknown>[] };
    };
  };
}

/**
 * До версии 8 рынок работал только в дни туров. Сейв, который такая версия
 * могла записать: предложения и сделки сдвинуты на дату тура, к которому
 * относятся (первого тура с датой не раньше дня сделки).
 */
/**
 * До версии 10 оценок не было: строки статистики загружаются с нулями. Все такие
 * сейвы старше кубка (версия 13): в их сезоне кубка нет.
 */
function unrated(game: SaveGame): SaveGame {
  return {
    ...game,
    season: {
      ...game.season,
      playerStats: game.season.playerStats.map((row) => ({ ...row, ratingTotal: 0, ratedMatches: 0 })),
      cups: [{ ...EMPTY_CUP, countryId: game.season.world.countries[0]!.id }],
    },
  };
}

/** Откат сейва к версии 9: у статистики нет полей оценок. */
function dropRatingStats(root: { game: { season: { playerStats?: Record<string, unknown>[] } } }): void {
  for (const row of root.game.season.playerStats ?? []) {
    delete row.ratingTotal;
    delete row.ratedMatches;
  }
}

function onRoundDays(game: SaveGame): SaveGame {
  // Почты до версии 9 не было: старый сейв загружается с пустым ящиком.
  const dates = [...new Set(game.season.fixtures.map((one) => one.date))].sort((a, b) => a - b);
  const roundDay = (day: number): number => dates.find((date) => date >= day) ?? day;
  const { transfer } = game.season;
  return {
    ...unrated(game),
    season: {
      ...unrated(game).season,
      mail: EMPTY_MAIL,
      finance: EMPTY_FINANCE,
      transfer: {
        ...transfer,
        incoming: transfer.incoming.map((one) => ({ ...one, day: roundDay(one.day) })),
        deals: transfer.deals.map((one) => ({ ...one, day: roundDay(one.day) })),
      },
    },
  };
}

/** Откат к версии 7: почты не было, предложения и сделки помечались туром, а не днём. */
function transferDaysToRounds(root: OldSave): void {
  delete (root.game.season as { mail?: unknown }).mail;
  dropRatingStats(root as unknown as Parameters<typeof dropRatingStats>[0]);
  const { fixtures, transfer } = root.game.season;
  const roundOf = new Map(fixtures.map((one) => [one.date, one.round]));
  for (const item of [...transfer.incoming, ...transfer.deals]) {
    item.round = roundOf.get(item.day as number);
    delete item.day;
  }
}

describe('миграции', () => {
  const migrations = [
    (data: SaveData): SaveData => ({ ...data, step: 'вторая' }),
    (data: SaveData): SaveData => ({ ...data, step: 'третья' }),
  ];

  it('поднимают сейв до текущей версии по порядку', () => {
    expect(applyMigrations({ step: 'первая' }, 1, migrations)).toEqual({ step: 'третья' });
    expect(applyMigrations({ step: 'вторая' }, 2, migrations)).toEqual({ step: 'третья' });
  });

  it('текущая версия проходит без изменений', () => {
    const data = { step: 'третья' };
    expect(applyMigrations(data, 3, migrations)).toBe(data);
  });

  it('сейв версии 2 получает номер сезона и пустую историю', () => {
    const root = JSON.parse(serializeSave(fresh)) as {
      version: number;
      game: { season: Record<string, unknown> };
    };
    root.version = 2;
    toV14(root);
    delete root.game.season.seasonNo;
    delete root.game.season.history;
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.season.seasonNo).toBe(1);
    expect(loaded.season.history).toEqual([]);
  });

  it('сейв версии 3 получает совет: тренер назначен, доверие стартовое', () => {
    const root = JSON.parse(serializeSave(fresh)) as {
      version: number;
      game: { season: Record<string, unknown> };
    };
    root.version = 3;
    toV14(root);
    delete root.game.season.career;
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.season.career.employed).toBe(true);
    expect(loaded.season.career.trust).toBe(TRUST_START);
    expect(loaded.season.career.objective.clubId).toBe(loaded.season.managedClubId);
    expect(loaded.season.career.events.map((event) => event.kind)).toEqual(['hired']);
  });

  it('сейв версии 4 получает чистую дисциплину и сбалансированные тренировки', () => {
    const root = JSON.parse(serializeSave(fresh)) as {
      version: number;
      game: { season: { league: { clubs: Record<string, unknown>[] } } };
    };
    root.version = 4;
    toV14(root);
    for (const club of root.game.season.league.clubs) {
      delete club.trainingFocus;
      for (const player of club.squad as Record<string, unknown>[]) {
        delete player.yellowCards;
        delete player.suspendedMatches;
      }
    }
    const loaded = parseSave(canonicalJson(root));
    for (const club of loaded.season.world.clubs) {
      expect(club.trainingFocus).toBe('balanced');
      for (const player of club.squad) {
        expect(player.yellowCards).toBe(0);
        expect(player.suspendedMatches).toBe(0);
      }
    }
  });

  it('сейв версии 5 получает тренера по умолчанию', () => {
    const root = JSON.parse(serializeSave(fresh)) as {
      version: number;
      game: { season: { career: Record<string, unknown> } };
    };
    root.version = 5;
    toV14(root);
    delete root.game.season.career.manager;
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.season.career.manager).toEqual(DEFAULT_MANAGER);
  });

  it('сейв версии 6 получает даты матчей и текущий день по номерам туров', () => {
    const game = onRoundDays(midSeason);
    const root = JSON.parse(serializeSave(game)) as {
      version: number;
      game: { season: { date?: number; fixtures: Record<string, unknown>[] } };
    };
    root.version = 6;
    toV14(root);
    transferDaysToRounds(root as OldSave);
    delete root.game.season.date;
    for (const fixture of root.game.season.fixtures) delete fixture.date;
    expect(withoutReassigned(parseSave(canonicalJson(root)))).toEqual(withoutReassigned(game));
  });

  it('сейв версии 7 получает дни предложений и сделок по датам туров', () => {
    // Нужны и сделка, и входящее предложение: играем, пока рынок не даст оба.
    let season = fresh.season;
    while (
      (season.transfer.incoming.length === 0 || season.transfer.deals.length === 0) &&
      season.nextRound <= 25
    ) {
      season = playRound(season);
    }
    const game = onRoundDays({ ...fresh, season });
    expect(season.transfer.deals.length).toBeGreaterThan(0);
    expect(season.transfer.incoming.length).toBeGreaterThan(0);
    const root = JSON.parse(serializeSave(game)) as OldSave;
    root.version = 7;
    toV14(root);
    transferDaysToRounds(root);
    // Игроки успели перейти между клубами: миграция раздаёт черты и номера в
    // порядке составов, поэтому они другие, а всё остальное — прежнее.
    const loaded = parseSave(canonicalJson(root));
    expect(withoutReassigned(loaded)).toEqual(withoutReassigned(game));
    expect(loaded.season.world.clubs.every((club) => club.squad.every((player) => player.traits.length <= 3))).toBe(true);
  });

  it('сейв версии 8 получает пустую почту', () => {
    const root = JSON.parse(serializeSave(midSeason)) as {
      version: number;
      game: { season: Record<string, unknown> };
    };
    root.version = 8;
    toV14(root);
    delete root.game.season.mail;
    dropRatingStats(root as unknown as Parameters<typeof dropRatingStats>[0]);
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.season.mail).toEqual(EMPTY_MAIL);
    const expected = unrated(midSeason);
    expect(withoutReassigned(loaded)).toEqual(
      withoutReassigned({ ...expected, season: { ...expected.season, mail: EMPTY_MAIL } }),
    );
  });

  it('сейв версии 9 получает статистику без оценок, оценки копятся с новых матчей', () => {
    const root = JSON.parse(serializeSave(midSeason)) as {
      version: number;
      game: { season: { playerStats?: Record<string, unknown>[] } };
    };
    root.version = 9;
    toV14(root);
    dropRatingStats(root);
    const loaded = parseSave(canonicalJson(root));
    expect(withoutReassigned(loaded)).toEqual(withoutReassigned(unrated(midSeason)));
    const next = playRound(loaded.season);
    expect(next.playerStats.some((row) => row.ratedMatches === 1 && row.matches >= 2)).toBe(true);
  });

  it('почта сохраняется и загружается без потерь', () => {
    expect(midSeason.season.mail.letters.length).toBeGreaterThan(0);
    expect(parseSave(serializeSave(midSeason)).season.mail).toEqual(midSeason.season.mail);
  });

  it('неизвестный код письма отвергается', () => {
    const root = JSON.parse(serializeSave(midSeason)) as {
      game: { season: { mail: { letters: Record<string, unknown>[] } } };
    };
    (root.game.season.mail.letters[0] as Record<string, unknown>).kind = 'нет-такого';
    expect(() => parseSave(canonicalJson(root))).toThrow(/mail\.letters\[0\]\.kind/);
  });

  it('неизвестный стиль тренера отвергается', () => {
    const root = JSON.parse(serializeSave(fresh)) as {
      game: { season: { career: { manager: Record<string, unknown> } } };
    };
    root.game.season.career.manager.style = 'нет-такого';
    expect(() => parseSave(canonicalJson(root))).toThrow(/manager\.style/);
  });

  it('версия вне диапазона отвергается', () => {
    expect(() => applyMigrations({}, 0, migrations)).toThrow(/ожидается 1\.\.3/);
    expect(() => applyMigrations({}, 4, migrations)).toThrow(/ожидается 1\.\.3/);
  });
});

describe('мир в сейве', () => {
  type WorldRoot = {
    version: number;
    game: { season: { world: { clubs: { id: string }[]; countries: { divisions: { clubIds: string[] }[] }[] } } };
  };
  const rootOf = (game: SaveGame) => JSON.parse(serializeSave(game)) as WorldRoot;
  const division = (root: WorldRoot) => root.game.season.world.countries[0]!.divisions[0]!;

  it('сейв версии 14 становится миром из одной страны и играется как раньше', () => {
    const root = rootOf(midSeason);
    root.version = 14;
    toV14(root);
    const loaded = parseSave(canonicalJson(root));
    expect(withoutReassigned(loaded)).toEqual(withoutReassigned(midSeason));
    expect(loaded.season.world.countries).toHaveLength(1);
    expect(loaded.season.world.countries[0]!.divisions[0]).toMatchObject({
      id: league.id,
      tier: 1,
      promote: 0,
      relegate: 0,
      playoff: false,
    });
    expect(loaded.season.fixtures.every((fixture) => fixture.competitionId === league.id)).toBe(true);
    expect(playRound(loaded.season)).toEqual(playRound(traitsFrom(midSeason, loaded).season));
  });

  it('сейв версии 17 получает кубки страны и играется как раньше', () => {
    const root = rootOf(midSeason);
    root.version = 17;
    toV17(root);
    const loaded = parseSave(canonicalJson(root));
    expect(withoutReassigned(loaded)).toEqual(withoutReassigned(midSeason));
    expect(loaded.season.cups.map((cup) => [cup.countryId, cup.kind])).toEqual([[league.id, 'cup']]);
    expect(playRound(loaded.season)).toEqual(playRound(traitsFrom(midSeason, loaded).season));
  });

  it('кубок неизвестной страны отвергается', () => {
    const root = rootOf(fresh) as unknown as { game: { season: { cups: { countryId: string }[] } } };
    root.game.season.cups[0]!.countryId = 'nowhere';
    expect(() => parseSave(canonicalJson(root))).toThrow(/неизвестную страну nowhere/);
  });

  it('клуб вне дивизионов, клуб в двух дивизионах и неизвестный клуб отвергаются', () => {
    const outside = rootOf(fresh);
    division(outside).clubIds.pop();
    expect(() => parseSave(canonicalJson(outside))).toThrow(/ровно в одном дивизионе/);

    const twice = rootOf(fresh);
    division(twice).clubIds.push(division(twice).clubIds[0]!);
    expect(() => parseSave(canonicalJson(twice))).toThrow(/ровно в одном дивизионе/);

    const unknown = rootOf(fresh);
    division(unknown).clubIds[0] = 'нет-такого';
    expect(() => parseSave(canonicalJson(unknown))).toThrow(/неизвестный клуб нет-такого/);
  });
});

describe('датасет лиги в сейве', () => {
  const custom = parseLeagueDataset({
    ...datasetJson,
    id: 'custom',
    clubs: datasetJson.clubs.map((club, index) =>
      index === 0
        ? { ...club, players: [{ name: 'Ivan Petrov', position: 'ST', overall: 82 }] }
        : club,
    ),
  });
  const customLeague = generateLeague(custom, 7);
  const customGame: SaveGame = {
    seed: 7,
    clubId: customLeague.clubs[0]!.id,
    season: createSeason(customLeague, 7),
    dataset: custom,
  };

  it('пользовательский датасет переживает запись и загрузку', () => {
    const text = serializeSave(customGame);
    expect(parseSave(text)).toEqual(customGame);
    expect(serializeSave(parseSave(text))).toBe(text);
  });

  it('сейв версии 13 грузится без датасета — это встроенная лига', () => {
    const root = JSON.parse(serializeSave(midSeason)) as { version: number };
    root.version = 13;
    toV14(root);
    const loaded = parseSave(canonicalJson(root));
    expect(loaded.dataset).toBeUndefined();
    expect(withoutReassigned(loaded)).toEqual(withoutReassigned(midSeason));
  });

  it('датасет другой лиги отвергается', () => {
    const text = serializeSave({ ...customGame, dataset: { ...custom, id: 'other' } });
    expect(() => parseSave(text)).toThrow(/не совпадает с лигой custom/);
  });

  it('повреждённый датасет отвергается с путём к полю', () => {
    const root = JSON.parse(serializeSave(customGame)) as {
      game: { dataset: { clubs: Record<string, unknown>[] } };
    };
    root.game.dataset.clubs[0]!.reputation = 500;
    expect(() => parseSave(canonicalJson(root))).toThrow(/clubs\[0\]\.reputation/);
  });
});

/**
 * Сейв текущей версии в форме версии 14: одна лига вместо мира, матчи без
 * турнира. Старые миграции ждут именно её, поэтому тесты, которые понижают
 * версию сейва, сначала понижают и форму.
 */
function toV14(root: unknown): void {
  toV17(root);
  const season = (root as { game: { season: Record<string, unknown> } }).game.season;
  const world = season.world as Record<string, unknown>;
  const league: Record<string, unknown> = { ...world };
  delete league.countries;
  season.league = league;
  delete season.world;
  season.fixtures = (season.fixtures as Record<string, unknown>[]).map((fixture) => {
    const old = { ...fixture };
    delete old.competitionId;
    return old;
  });
}

function parseJsonVersion(text: string): number {
  return (JSON.parse(text) as { version: number }).version;
}

/**
 * Черты и номера игроков — из другого сейва. Миграции до версий 19 и 20 раздают
 * их по нынешним составам, а за два тура ИИ-клубы успевают купить игроков,
 * поэтому сравнение «играется как раньше» ведётся при тех же чертах и номерах.
 */
function traitsFrom(game: SaveGame, source: SaveGame): SaveGame {
  const byId = new Map(source.season.world.clubs.flatMap((club) => club.squad).map((player) => [player.id, player]));
  const world = game.season.world;
  const clubs = world.clubs.map((club) => ({
    ...club,
    squad: club.squad.map((player) => {
      const from = byId.get(player.id);
      return from === undefined ? player : { ...player, traits: from.traits, number: from.number };
    }),
  }));
  return { ...game, season: { ...game.season, world: { ...world, clubs } } };
}

/** Сейв без черт и номеров игроков: для сравнения, когда миграция раздаёт их заново. */
function withoutReassigned(game: SaveGame): unknown {
  const world = game.season.world;
  return {
    ...game,
    season: {
      ...game.season,
      world: { ...world, clubs: world.clubs.map((club) => ({ ...club, squad: club.squad.map((player) => ({ ...player, traits: [], number: 0 })) })) },
    },
  };
}
