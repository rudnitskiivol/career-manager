import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV22 } from '../save/testing.ts';
import { playSeason } from '../season/day.ts';
import { createSeason } from '../season/season.ts';
import { bidToOwner, toggleShortlist } from '../season/transfers.ts';
import { marketEntries, searchMarket } from './market.ts';
import { expectedRole, playerDemand } from './talks.ts';
import { joinLevel, willJoin } from './value.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const buyerId = fresh.managedClubId;
const buyer = fresh.world.clubs.find((club) => club.id === buyerId) as Club;

describe('поиск по рынку', () => {
  it('без условий совпадает с рынком', () => {
    expect(searchMarket(fresh.world, buyerId)).toEqual(marketEntries(fresh.world, buyerId));
  });

  it('каждый фильтр оставляет только подходящих', () => {
    const country = fresh.world.countries[1]?.id as string;
    const nation = marketEntries(fresh.world, buyerId)[0]?.player.nationality as string;
    const found = searchMarket(fresh.world, buyerId, {
      position: 'ST',
      minAge: 20,
      maxAge: 26,
      minOverall: 60,
      minPotential: 70,
      maxPrice: 40_000_000,
    });
    expect(found.length).toBeGreaterThan(0);
    for (const entry of found) {
      expect(entry.player.position).toBe('ST');
      expect(entry.player.age).toBeGreaterThanOrEqual(20);
      expect(entry.player.age).toBeLessThanOrEqual(26);
      expect(entry.player.overall).toBeGreaterThanOrEqual(60);
      expect(entry.player.potential).toBeGreaterThanOrEqual(70);
      expect(entry.price).toBeLessThanOrEqual(40_000_000);
    }
    const abroad = searchMarket(fresh.world, buyerId, { countryId: country });
    const ids = new Set(fresh.world.countries[1]?.divisions.flatMap((division) => division.clubIds));
    expect(abroad.length).toBeGreaterThan(0);
    expect(abroad.every((entry) => ids.has(entry.clubId))).toBe(true);
    expect(searchMarket(fresh.world, buyerId, { nationality: nation }).every((entry) => entry.player.nationality === nation)).toBe(true);
    const affordable = searchMarket(fresh.world, buyerId, { affordable: true });
    expect(affordable.length).toBeGreaterThan(0);
    expect(affordable.every((entry) => entry.price <= buyer.budget.transfer)).toBe(true);
    // Зарплата — запрос по роли, который назовут переговоры.
    expect(
      affordable.every((entry) => playerDemand(entry.player, expectedRole(entry.player, buyer), false) <= buyer.budget.wage),
    ).toBe(true);
  });

  it('готовые перейти: выдача совпадает с тем, что скажут переговоры', () => {
    // Клуб второго дивизиона: игроки сильных клубов выше к нему не идут.
    const small = fresh.world.countries[0]?.divisions[1]?.clubIds.at(-1) as string;
    const club = fresh.world.clubs.find((one) => one.id === small) as Club;
    const all = searchMarket(fresh.world, small);
    const willing = new Set(searchMarket(fresh.world, small, { willing: true }).map((entry) => entry.player.id));
    expect(willing.size).toBeGreaterThan(0);
    expect(willing.size).toBeLessThan(all.length);
    for (const entry of all) {
      const seller = fresh.world.clubs.find((one) => one.id === entry.clubId) as Club;
      const level = joinLevel(fresh.world, seller, club, entry.player);
      expect(willing.has(entry.player.id)).toBe(level !== 'none');
      expect(level === 'any').toBe(willJoin(fresh.world, seller, club, entry.player, 'buy'));
    }
    const managed = createSeason(world, 2026, small);
    const refused = all.find((entry) => !willing.has(entry.player.id))?.player.id as string;
    const outcome = bidToOwner(managed, refused, 'buy', 1_000_000, 0);
    expect(outcome.reply.reason).toBe('step-down');
    // Отказ из принципа не оставляет пустых переговоров.
    expect(outcome.season).toBe(managed);
  });

  it('сортировка устойчива и идёт по ключу', () => {
    for (const sort of ['overall', 'potential', 'price', 'age'] as const) {
      const sorted = searchMarket(fresh.world, buyerId, { sort });
      expect(searchMarket(fresh.world, buyerId, { sort })).toEqual(sorted);
      const key = (index: number) => {
        const entry = sorted[index];
        if (entry === undefined) return 0;
        return sort === 'overall' ? -entry.player.overall : sort === 'potential' ? -entry.player.potential : sort === 'price' ? entry.price : entry.player.age;
      };
      for (let index = 1; index < Math.min(sorted.length, 200); index += 1) {
        expect(key(index)).toBeGreaterThanOrEqual(key(index - 1));
      }
    }
  });
});

describe('шортлист', () => {
  const target = marketEntries(fresh.world, buyerId)[0]?.player.id as string;

  it('звёздочка добавляет и убирает, неизвестный игрок не добавляется', () => {
    const listed = toggleShortlist(fresh, target);
    expect(listed.shortlist).toEqual([target]);
    expect(toggleShortlist(listed, target).shortlist).toEqual([]);
    expect(toggleShortlist(fresh, 'нет-такого')).toBe(fresh);
  });

  it('переживает межсезонье и сохранение', () => {
    const listed = toggleShortlist(fresh, target);
    const next = runOffseason(playSeason(listed), dataset);
    const alive = next.world.clubs.some((club) => club.squad.some((one) => one.id === target));
    expect(next.shortlist).toEqual(alive ? [target] : []);
    const game = { seed: 2026, clubId: buyerId, season: listed, dataset };
    expect(parseSave(serializeSave(game)).season.shortlist).toEqual([target]);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV22(root);
    root.version = 22;
    expect(parseSave(JSON.stringify(root)).season.shortlist).toEqual([]);
  });
});
