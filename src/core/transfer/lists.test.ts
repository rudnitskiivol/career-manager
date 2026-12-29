import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Player } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { createRng } from '../random/rng.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV36 } from '../save/testing.ts';
import { setManagedClub } from '../season/board.ts';
import { simToEvent, playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { acceptIncoming, setListed, setOffersBlocked } from '../season/transfers.ts';
import { LISTED_DAYS, LISTED_OFFERS_MAX, runMarketDay } from './ai.ts';
import type { TransferKind } from './types.ts';
import { canRelease, LISTED_FEE_MAX_PCT, LISTED_FEE_MIN_PCT, loanFee } from './value.ts';

const dataset = parseLeagueDataset(datasetJson);
const fresh = createSeason(generateLeague(dataset, 1), 1);

const clubOf = (state: SeasonState) => state.world.clubs.find((club) => club.id === state.managedClubId)!;

/** Запасной, которого клуб может отпустить: сам рынок к таким почти не приходит. */
const spare = [...clubOf(fresh).squad]
  .filter((player) => canRelease(clubOf(fresh), player) && !clubOf(fresh).tactics.lineup.includes(player.id))
  .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1))[0] as Player;

/** Предложения по игроку за `days` независимых дней окна. */
function visits(state: SeasonState, playerId: string, days = 300) {
  const rng = createRng(7);
  return Array.from({ length: days }, () => runMarketDay(state.world, state.transfer, 1, rng, state.managedClubId))
    .flatMap((day) => day.transfer.incoming)
    .filter((offer) => offer.playerId === playerId);
}

/** Окно подряд, без ответов тренера. */
function windowOf(state: SeasonState, days: number) {
  const rng = createRng(3);
  let market = { world: state.world, transfer: state.transfer };
  for (let day = 1; day <= days; day += 1) {
    market = runMarketDay(market.world, market.transfer, day, rng, state.managedClubId);
  }
  return market;
}

describe('списки на продажу и в аренду', () => {
  it('за выставленным приходят заметно чаще, вид предложения — по списку', () => {
    const quiet = visits(fresh, spare.id).length;
    const count = (kind: TransferKind) =>
      visits(setListed(fresh, spare.id, kind === 'buy' ? 'sale' : 'loan', true), spare.id).filter((one) => one.kind === kind)
        .length;
    // Среднее — раз в LISTED_DAYS дней; коридор широкий, выборка — 300 дней.
    for (const kind of ['buy', 'loan'] as const) {
      expect(count(kind)).toBeGreaterThan(quiet + 300 / LISTED_DAYS / 2);
      expect(count(kind)).toBeLessThan(quiet + (300 / LISTED_DAYS) * 2);
    }
  });

  it('сумма за выставленного — около стоимости, без наценки владельца; аренда — обычная плата', () => {
    const buys = visits(setListed(fresh, spare.id, 'sale', true), spare.id).filter((one) => one.kind === 'buy');
    for (const offer of buys) {
      expect(offer.fee).toBeGreaterThanOrEqual(Math.trunc((spare.value * LISTED_FEE_MIN_PCT) / 100) - 25_000);
      expect(offer.fee).toBeLessThanOrEqual(Math.trunc((spare.value * LISTED_FEE_MAX_PCT) / 100));
    }
    const loans = visits(setListed(fresh, spare.id, 'loan', true), spare.id).filter((one) => one.kind === 'loan');
    expect(loans.every((offer) => offer.fee === loanFee(spare))).toBe(true);
  });

  it('пустые списки не трогают PRNG, с ними день детерминирован', () => {
    const run = (state: SeasonState) => {
      const rng = createRng(5);
      return { market: runMarketDay(state.world, state.transfer, 1, rng, state.managedClubId), rng: rng.getState() };
    };
    const listed = setListed(fresh, spare.id, 'sale', true);
    expect(run(listed)).toEqual(run(listed));
    // Снятый со списка — то же состояние, что и до выставления.
    expect(setListed(listed, spare.id, 'sale', false)).toEqual(fresh);
  });

  it('ждут ответа не больше LISTED_OFFERS_MAX предложений, от разных клубов', () => {
    const { incoming } = windowOf(setListed(fresh, spare.id, 'sale', true), 28).transfer;
    const mine = incoming.filter((one) => one.playerId === spare.id);
    expect(mine.length).toBeGreaterThan(1);
    expect(mine.length).toBeLessThanOrEqual(LISTED_OFFERS_MAX);
    expect(new Set(mine.map((one) => one.toClubId)).size).toBe(mine.length);
  });

  it('продажа снимает остальные предложения и убирает игрока из списков', () => {
    const listed = setListed(setListed(fresh, spare.id, 'sale', true), spare.id, 'loan', true);
    const transfer = windowOf(listed, 28).transfer;
    const mine = transfer.incoming.filter((one) => one.playerId === spare.id);
    const state: SeasonState = { ...listed, date: 28, transfer };
    const sold = acceptIncoming(state, mine[0]!.id);
    expect(clubOf(sold).squad.some((one) => one.id === spare.id)).toBe(false);
    expect(sold.transfer.incoming.some((one) => one.playerId === spare.id)).toBe(false);
    expect(sold.transfer.saleList).toEqual([]);
    expect(sold.transfer.loanList).toEqual([]);
  });

  it('список и запрет исключают друг друга', () => {
    const listed = setListed(setOffersBlocked(fresh, spare.id, true), spare.id, 'sale', true);
    expect(listed.transfer.blocked).toEqual([]);
    const both = setListed(listed, spare.id, 'loan', true);
    expect(both.transfer.saleList).toEqual([spare.id]);
    expect(both.transfer.loanList).toEqual([spare.id]);
    const blocked = setOffersBlocked(both, spare.id, true);
    expect(blocked.transfer).toMatchObject({ blocked: [spare.id], saleList: [], loanList: [] });
  });

  it('чужого не выставить', () => {
    const other = fresh.world.clubs.find((club) => club.id !== fresh.managedClubId)?.squad[0] as Player;
    expect(setListed(fresh, other.id, 'sale', true)).toBe(fresh);
  });

  it('последнего на минимальном составе никто не зовёт', () => {
    const small: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id === fresh.managedClubId
            ? { ...club, squad: [spare, ...club.squad.filter((one) => one.id !== spare.id)].slice(0, 20) }
            : club,
        ),
      },
    };
    expect(visits(setListed(small, spare.id, 'sale', true), spare.id)).toEqual([]);
  });

  it('«До события» встаёт на предложении по выставленному запасному', () => {
    let state = setListed(fresh, spare.id, 'sale', true);
    for (let step = 0; step < 40 && !state.transfer.incoming.some((one) => one.playerId === spare.id); step += 1) {
      const next = simToEvent(state);
      if (next.season.transfer.incoming.some((one) => one.playerId === spare.id)) {
        expect(next.stop).toBe('mail');
      }
      state = next.season;
    }
    expect(state.transfer.incoming.some((one) => one.playerId === spare.id)).toBe(true);
  });

  it('списки переживают межсезонье для оставшихся и снимаются со сменой клуба', () => {
    const all = clubOf(fresh).squad.reduce((state, one) => setListed(state, one.id, 'loan', true), fresh);
    const next = runOffseason(playSeason(all), dataset);
    const squad = new Set(clubOf(next).squad.map((one) => one.id));
    expect(next.transfer.loanList.length).toBeGreaterThan(0);
    expect(next.transfer.loanList.every((id) => squad.has(id))).toBe(true);
    const other = fresh.world.clubs.find((club) => club.id !== fresh.managedClubId)?.id as string;
    expect(setManagedClub(all, other).transfer.loanList).toEqual([]);
  });

  it('сейв хранит списки, сейв версии 36 начинает с пустых', () => {
    const season = setListed(setListed(fresh, spare.id, 'sale', true), spare.id, 'loan', true);
    const text = serializeSave({ seed: 1, clubId: season.managedClubId, season, dataset });
    expect(parseSave(text).season).toEqual(season);
    const root = JSON.parse(text) as { version: number };
    root.version = 36;
    toV36(root);
    expect(parseSave(canonicalJson(root)).season).toEqual(fresh);
  });
});
