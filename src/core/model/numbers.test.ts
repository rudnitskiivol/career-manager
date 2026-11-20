import { describe, expect, it } from 'vitest';
import defaultJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason, setShirtNumber } from '../season/season.ts';
import { formationById } from '../tactics/formations.ts';
import { applyDeal } from '../transfer/apply.ts';
import { generateLeague } from './generate.ts';
import { numbersValid, withNumber } from './numbers.ts';
import type { Club } from './types.ts';

const dataset = parseLeagueDataset(defaultJson);
const league = generateLeague(dataset, 21);

describe('номера при генерации', () => {
  it('у каждого клуба номера 1–99 без повторов, вратарь основы — 1, основа — 1–11', () => {
    for (const club of league.clubs) {
      expect(numbersValid(club)).toBe(true);
      const slots = formationById(club.tactics.formation).slots;
      const lineup = club.tactics.lineup.map((id) => club.squad.find((player) => player.id === id)!);
      expect(lineup[slots.indexOf('GK')]!.number).toBe(1);
      expect(lineup.map((player) => player.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      // Запасные — от 12 подряд.
      const reserves = club.squad.filter((player) => !club.tactics.lineup.includes(player.id)).map((player) => player.number);
      expect(Math.min(...reserves)).toBe(12);
    }
  });
});

describe('номер при переходе', () => {
  const [seller, buyer] = league.clubs as [Club, Club];
  const deal = (playerId: string) => ({
    day: 1,
    kind: 'buy' as const,
    playerId,
    playerName: '',
    fromClubId: seller.id,
    toClubId: buyer.id,
    fee: 0,
    wage: 1,
  });
  const after = (playerId: string) =>
    applyDeal(league, deal(playerId)).clubs.find((club) => club.id === buyer.id)!.squad.find((one) => one.id === playerId)!;

  it('свободный номер игрок сохраняет, занятый — меняет на первый свободный от 12', () => {
    const used = new Set(buyer.squad.map((player) => player.number));
    const keeps = seller.squad.find((player) => !used.has(player.number));
    if (keeps !== undefined) {
      expect(after(keeps.id).number).toBe(keeps.number);
    }
    const clash = seller.squad.find((player) => player.number === 9)!;
    let free = 12;
    while (used.has(free)) free += 1;
    expect(after(clash.id).number).toBe(free);
  });
});

describe('смена номера', () => {
  const club = league.clubs[0]!;
  const [first, second] = club.squad as [Club['squad'][number], Club['squad'][number]];

  it('свободный номер берётся, занятый переходит обменом', () => {
    expect(withNumber(club, first.id, 77).squad[0]!.number).toBe(77);
    const swapped = withNumber(club, first.id, second.number);
    expect(swapped.squad[0]!.number).toBe(second.number);
    expect(swapped.squad[1]!.number).toBe(first.number);
    expect(numbersValid(swapped)).toBe(true);
  });

  it('номер вне 1–99 и чужой игрок — ошибки; смена — только в клубе тренера', () => {
    expect(() => withNumber(club, first.id, 0)).toThrow(/от 1 до 99/);
    expect(() => withNumber(club, first.id, 100)).toThrow(/от 1 до 99/);
    expect(() => withNumber(club, 'nobody', 5)).toThrow(/нет в клубе/);
    const season = createSeason(league, 21, club.id);
    const changed = setShirtNumber(season, first.id, 88);
    expect(changed.world.clubs[0]!.squad[0]!.number).toBe(88);
    expect(changed.world.clubs.slice(1)).toEqual(season.world.clubs.slice(1));
  });
});

describe('номера за 10 сезонов', () => {
  it('после переходов, аренд и молодёжи номера в каждом клубе уникальны', () => {
    let season: SeasonState = createSeason(league, 21);
    let moved = 0;
    for (let year = 0; year < 10; year += 1) {
      const done = playSeason(season);
      moved += done.transfer.deals.length;
      for (const club of done.world.clubs) {
        expect(numbersValid(club), `${club.id}, сезон ${done.seasonNo}`).toBe(true);
      }
      season = runOffseason(done, dataset);
      for (const club of season.world.clubs) {
        expect(numbersValid(club), `${club.id}, межсезонье ${season.seasonNo}`).toBe(true);
      }
    }
    expect(moved).toBeGreaterThan(50);
  });
});
