import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Player } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { createRng } from '../random/rng.ts';
import { canonicalJson } from '../save/json.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV32 } from '../save/testing.ts';
import { setManagedClub } from '../season/board.ts';
import { advanceDay, playSeason } from '../season/day.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason, isMatchDay, playMatchDay } from '../season/season.ts';
import { setOffersBlocked } from '../season/transfers.ts';
import { runMarketDay } from './ai.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 1);
const fresh = createSeason(league, 1);

const squadOf = (state: SeasonState): readonly Player[] =>
  state.world.clubs.find((club) => club.id === state.managedClubId)?.squad ?? [];

/** Весь состав закрыт для предложений. */
const closeAll = (state: SeasonState): SeasonState =>
  squadOf(state).reduce((current, player) => setOffersBlocked(current, player.id, true), state);

const offers = (state: SeasonState) => state.mail.letters.filter((letter) => letter.kind === 'offer-received');

/** Сезон до первого письма с предложением, на которое ещё можно ответить. */
function withOffer(): SeasonState {
  let current = fresh;
  for (let step = 0; step < 200; step += 1) {
    if (current.transfer.incoming.length > 0) return current;
    current = isMatchDay(current) ? playMatchDay(current) : advanceDay(current).season;
  }
  throw new Error('За 200 шагов ни одного предложения');
}

describe('закрытые для предложений игроки', () => {
  it('по закрытым предложений нет весь сезон, по открытым — есть', () => {
    expect(offers(playSeason(fresh)).length).toBeGreaterThan(0);
    const closed = playSeason(closeAll(fresh));
    expect(offers(closed)).toEqual([]);
    expect(playSeason(closeAll(fresh))).toEqual(closed);
  });

  it('открытому игроку предложения приходят, даже если остальные закрыты', () => {
    // Все, кроме того, кем рынок интересовался первым: интерес ищет цель среди открытых.
    const target = offers(playSeason(fresh))[0]?.playerId as string;
    const season = playSeason(setOffersBlocked(closeAll(fresh), target, false));
    expect(offers(season).every((letter) => letter.playerId === target)).toBe(true);
  });

  it('за купленным в этом сезоне не приходят', () => {
    const bought = squadOf(fresh).map((player) => ({
      day: 0,
      kind: 'buy' as const,
      playerId: player.id,
      playerName: player.name,
      fromClubId: 'x',
      toClubId: fresh.managedClubId,
      fee: 0,
      wage: 0,
    }));
    const visits = (deals: SeasonState['transfer']['deals']) => {
      const rng = createRng(1);
      let count = 0;
      for (let day = 1; day <= 300; day += 1) {
        // Один и тот же день окна: важен только жребий интереса.
        count += runMarketDay(fresh.world, { ...fresh.transfer, deals }, 1, rng, fresh.managedClubId).transfer.incoming.length;
      }
      return count;
    };
    expect(visits([])).toBeGreaterThan(5);
    expect(visits(bought)).toBe(0);
  });

  it('отступные сильнее запрета: заплативший полную сумму забирает игрока', () => {
    const cheap: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id === fresh.managedClubId
            ? { ...club, squad: club.squad.map((one) => ({ ...one, contract: { ...one.contract, releaseClause: 1 } })) }
            : club,
        ),
      },
    };
    const closed = closeAll(cheap);
    let sold = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const market = runMarketDay(closed.world, closed.transfer, closed.date, createRng(seed), closed.managedClubId);
      expect(market.transfer.incoming).toEqual([]);
      sold += market.transfer.deals.filter((deal) => deal.fromClubId === closed.managedClubId).length;
    }
    expect(sold).toBeGreaterThan(0);
  });

  it('закрытие снимает уже пришедшее предложение отказом, повторное ничего не меняет', () => {
    const state = withOffer();
    const offer = state.transfer.incoming[0]!;
    const closed = setOffersBlocked(state, offer.playerId, true);
    expect(closed.transfer.incoming.some((one) => one.playerId === offer.playerId)).toBe(false);
    expect(closed.mail.letters.find((letter) => letter.offerId === offer.id)?.resolution).toBe('rejected');
    expect(setOffersBlocked(closed, offer.playerId, true)).toBe(closed);
    expect(setOffersBlocked(closed, offer.playerId, false).transfer.blocked).toEqual([]);
  });

  it('чужого и арендованного закрыть нельзя', () => {
    const other = fresh.world.clubs.find((club) => club.id !== fresh.managedClubId)?.squad[0] as Player;
    expect(setOffersBlocked(fresh, other.id, true)).toBe(fresh);
    const own = squadOf(fresh)[0] as Player;
    const loaned: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) => ({
          ...club,
          squad: club.squad.map((one) =>
            one.id === own.id ? { ...one, loan: { ownerClubId: other.id, untilSeason: 1 } as unknown as NonNullable<Player['loan']> } : one,
          ),
        })),
      },
    };
    expect(setOffersBlocked(loaned, own.id, true)).toBe(loaned);
  });

  it('запрет переживает межсезонье для оставшихся и снимается со сменой клуба', () => {
    const next = runOffseason(playSeason(closeAll(fresh)), dataset);
    const squad = new Set(squadOf(next).map((player) => player.id));
    expect(next.transfer.blocked.length).toBeGreaterThan(0);
    expect(next.transfer.blocked.every((id) => squad.has(id))).toBe(true);
    const other = fresh.world.clubs.find((club) => club.id !== fresh.managedClubId)?.id as string;
    expect(setManagedClub(closeAll(fresh), other).transfer.blocked).toEqual([]);
  });

  it('сейв хранит запреты, сейв версии 32 открывает всех', () => {
    const closed = closeAll(fresh);
    const save = { seed: 1, clubId: closed.managedClubId, season: closed, dataset };
    const text = serializeSave(save);
    expect(parseSave(text).season).toEqual(closed);
    const root = JSON.parse(text) as { version: number };
    root.version = 32;
    toV32(root);
    expect(parseSave(canonicalJson(root)).season.transfer.blocked).toEqual([]);
  });
});
