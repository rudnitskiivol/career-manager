import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { promoteProspect } from '../academy/academy.ts';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague, generateProspect } from '../model/generate.ts';
import type { Club, Player, World } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { createSeason } from '../season/season.ts';
import { ratingWithFitness } from '../tactics/rating.ts';
import { applyDeal } from '../transfer/apply.ts';
import type { TransferDeal } from '../transfer/types.ts';
import {
  adaptability,
  applyMatchIntegration,
  bondOf,
  clubNation,
  dailyIntegration,
  FULL_INTEGRATION,
  integrationDay,
  integrationOf,
  integrationPenalty,
  lineupIntegrationPct,
  matchIntegration,
  START_FAMILY,
  START_FOREIGN,
  START_HOMEGROWN,
  START_LANGUAGE,
  START_NATION,
} from './chemistry.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const english = world.clubs.find((club) => clubNation(world, club.id) === 'ardenia') as Club;
const spanish = world.clubs.find((club) => clubNation(world, club.id) === 'valkaria') as Club;

/** Первый id с нужной адаптивностью: она выводится из id. */
function idWith(level: number): string {
  for (let index = 0; ; index += 1) {
    if (adaptability(`probe-${index}`) === level) return `probe-${index}`;
  }
}

function deal(player: Player, from: Club, to: Club): TransferDeal {
  return {
    day: 1,
    kind: 'buy',
    playerId: player.id,
    playerName: player.name,
    fromClubId: from.id,
    toClubId: to.id,
    fee: 0,
    wage: player.contract.wage,
  };
}

function joined(source: World, player: Player, from: Club, to: Club): Player {
  const after = applyDeal(source, deal(player, from, to));
  return after.clubs.find((club) => club.id === to.id)?.squad.find((one) => one.id === player.id) as Player;
}

describe('адаптивность и языки', () => {
  it('адаптивность 1–5 постоянна и распределена 10/20/40/20/10%', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    for (let index = 0; index < 5000; index += 1) {
      counts[adaptability(`p${index}`)] = (counts[adaptability(`p${index}`)] as number) + 1;
    }
    expect(adaptability('p1')).toBe(adaptability('p1'));
    const pct = counts.map((count) => Math.round((count * 100) / 5000));
    expect(pct[1]).toBeGreaterThanOrEqual(7);
    expect(pct[1]).toBeLessThanOrEqual(13);
    expect(pct[3]).toBeGreaterThanOrEqual(35);
    expect(pct[3]).toBeLessThanOrEqual(45);
    expect(pct[5]).toBeGreaterThanOrEqual(7);
    expect(pct[5]).toBeLessThanOrEqual(13);
  });

  it('связь с клубом: нация, язык, семья языков, чужой', () => {
    expect(bondOf(world, 'ardenia', english.id)).toBe('nation');
    expect(bondOf(world, 'ostmark', english.id)).toBe('family');
    expect(bondOf(world, 'valkaria', english.id)).toBe('foreign');
    const shared: World = {
      ...world,
      languages: [...(world.languages ?? []), { nation: 'overseas', language: 'en' }],
    };
    expect(bondOf(shared, 'overseas', english.id)).toBe('language');
  });

  it('пакет лиги: язык и семья необязательны, пустой язык отвергается', () => {
    const raw = datasetJson as { nations: Record<string, unknown>[] };
    const bare = parseLeagueDataset({
      ...raw,
      nations: raw.nations.map((nation) => {
        const copy = { ...nation };
        delete copy.language;
        delete copy.languageFamily;
        return copy;
      }),
    });
    expect(worldOfDataset(bare, generateLeague(bare, 1)).languages?.[0]).toEqual({ nation: 'ardenia', language: 'ardenia' });
    expect(() =>
      parseLeagueDataset({ ...raw, nations: raw.nations.map((nation) => ({ ...nation, language: '' })) }),
    ).toThrow(/language/);
  });

  it('мир без языков: у каждой нации свой язык', () => {
    const plain: World = { ...world };
    delete (plain as { languages?: unknown }).languages;
    expect(bondOf(plain, 'ostmark', english.id)).toBe('foreign');
  });
});

describe('старт сыгранности', () => {
  it('переход: старт по связи нации игрока с клубом покупателя', () => {
    const buyFrom = (nationality: string) => {
      const player = { ...(spanish.squad[0] as Player), nationality };
      const source: World = {
        ...world,
        clubs: world.clubs.map((club) => (club.id === spanish.id ? { ...club, squad: [player, ...club.squad.slice(1)] } : club)),
      };
      return integrationOf(joined(source, player, spanish, english));
    };
    expect(buyFrom('ardenia')).toBe(START_NATION);
    expect(buyFrom('ostmark')).toBe(START_FAMILY);
    expect(buyFrom('valkaria')).toBe(START_FOREIGN);
    expect(START_LANGUAGE).toBeGreaterThan(START_FAMILY);
    expect(START_LANGUAGE).toBeLessThan(START_NATION);
  });

  it('игроки мира на старте карьеры сыграны полностью', () => {
    expect(world.clubs.every((club) => club.squad.every((player) => integrationOf(player) === FULL_INTEGRATION))).toBe(true);
  });

  it('выпускник академии приходит в основу знакомым с клубом', () => {
    const prospect = generateProspect(createRng(5), dataset, new Set(), 'yth-1', 'CM', 55, 75, 17, 'ardenia');
    const academy = { scouts: [], prospects: [{ player: prospect, status: 'academy' as const, scoutId: 's', reportDay: 0, potentialLow: 60, potentialHigh: 80 }], nextNo: 1 };
    const club = { ...english, squad: english.squad.slice(0, 20) };
    const result = promoteProspect(club, academy, prospect.id, 1);
    if (!result.ok) throw new Error(result.error);
    const promoted = result.value.club.squad.find((one) => one.id === prospect.id) as Player;
    expect(integrationOf(promoted)).toBe(START_HOMEGROWN);
  });
});

describe('рост и влияние на матч', () => {
  it('штраф в слоте: −4 при нуле, 0 при полной сыгранности', () => {
    const player = english.squad[5] as Player;
    expect(integrationPenalty({ integration: 0 })).toBe(4);
    expect(integrationPenalty({ integration: 999 })).toBe(0);
    expect(integrationPenalty({})).toBe(0);
    const full = ratingWithFitness(player, player.position, 100);
    expect(ratingWithFitness({ ...player, integration: 0 }, player.position, 100)).toBe(full - 4);
  });

  it('земляк по языку ускоряет вживание в полтора раза', () => {
    const player = { ...(english.squad[0] as Player), id: idWith(3), age: 26 };
    expect(dailyIntegration(player, false)).toBe(7);
    expect(dailyIntegration(player, true)).toBe(10);
    expect(matchIntegration(90, false)).toBe(6);
    expect(matchIntegration(90, true)).toBe(9);
    expect(dailyIntegration({ ...player, age: 20 }, false)).toBe(8);
  });

  it('калибровка: иностранец в основе сыгрывается за 90–120 дней, адаптивность 5 — за 50–70, 1 — дольше 150', () => {
    // Основной игрок: полный матч раз в четыре дня — тур по субботам и кубки по будням.
    const daysFor = (level: number) => {
      const player = { ...(english.squad[0] as Player), id: idWith(level), age: 26 };
      let integration = START_FOREIGN;
      for (let day = 1; day <= 400; day += 1) {
        integration += dailyIntegration(player, false) + (day % 4 === 0 ? matchIntegration(90, false) : 0);
        if (integration >= FULL_INTEGRATION) return day;
      }
      return 400;
    };
    const average = daysFor(3);
    expect(average).toBeGreaterThanOrEqual(90);
    expect(average).toBeLessThanOrEqual(120);
    expect(daysFor(5)).toBeGreaterThanOrEqual(50);
    expect(daysFor(5)).toBeLessThanOrEqual(70);
    expect(daysFor(1)).toBeGreaterThan(150);
  });

  it('день и матч растят сыгранность, полная убирает поле', () => {
    const player = { ...(english.squad[0] as Player), integration: 995 };
    const league = { ...world, clubs: world.clubs.map((club) => (club.id === english.id ? { ...club, squad: [player, ...club.squad.slice(1)] } : club)) };
    const next = integrationDay(league);
    const grown = next.clubs.find((club) => club.id === english.id)?.squad[0] as Player;
    expect(grown.integration).toBeUndefined();
    const fresh = { ...player, integration: 300 };
    const report = { players: [{ playerId: fresh.id, minutes: 90 }] } as unknown as Parameters<typeof applyMatchIntegration>[1][number];
    const played = applyMatchIntegration(
      { ...world, clubs: [{ ...english, squad: [fresh] }] },
      [report],
    ).clubs[0]?.squad[0] as Player;
    expect(played.integration).toBe(300 + matchIntegration(90, false));
  });

  it('сыгранность состава — средняя по одиннадцати в процентах', () => {
    const eleven = english.squad.slice(0, 11);
    expect(lineupIntegrationPct(eleven)).toBe(100);
    expect(lineupIntegrationPct([{ ...(eleven[0] as Player), integration: 0 }, ...eleven.slice(1)])).toBe(90);
  });

  it('детерминизм: одинаковый день — одинаковый мир', () => {
    const league = {
      ...world,
      clubs: world.clubs.map((club) => ({ ...club, squad: club.squad.map((one) => ({ ...one, integration: 150 })) })),
    };
    expect(integrationDay(league)).toEqual(integrationDay(league));
  });
});

describe('сейв', () => {
  it('сыгранность и языки переживают сохранение', () => {
    const season = createSeason(world, 2026);
    const club = season.world.clubs[0] as Club;
    const marked = {
      ...season,
      world: {
        ...season.world,
        clubs: season.world.clubs.map((one) =>
          one.id === club.id ? { ...one, squad: one.squad.map((player, index) => (index === 0 ? { ...player, integration: 420 } : player)) } : one,
        ),
      },
    };
    const back = parseSave(serializeSave({ seed: 2026, clubId: club.id, season: marked, dataset })).season;
    expect(back.world.clubs[0]?.squad[0]?.integration).toBe(420);
    expect(back.world.languages).toEqual(marked.world.languages);
    expect(back.world.countries.map((country) => country.nation)).toEqual(marked.world.countries.map((country) => country.nation));
  });
});
