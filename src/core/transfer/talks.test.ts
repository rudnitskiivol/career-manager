import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/builtin.json';
import { parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, League, Player } from '../model/types.ts';
import { parseSave, serializeSave } from '../save/save.ts';
import { toV23 } from '../save/testing.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { bidToOwner, cancelTalk, offerTerms, talkFor } from '../season/transfers.ts';
import { dayLetters } from '../season/mail.ts';
import { createRng } from '../random/rng.ts';
import { runMarketDay } from './ai.ts';
import { applyDeal } from './apply.ts';
import type { MarketEntry } from './market.ts';
import { searchMarket } from './market.ts';
import type { ContractOffer } from './talks.ts';
import { bonusNeeded, clubAsk, expectedRole, playerDemand, TALK_BLOCK_DAYS, TALK_PATIENCE } from './talks.ts';
import { askingPrice, joinLevel } from './value.ts';

const dataset = parseLeagueDataset(datasetJson);
const world = worldOfDataset(dataset, generateLeague(dataset, 2026));
const fresh = createSeason(world, 2026);
const buyerId = fresh.managedClubId;

const clubOf = (league: League, id: string): Club => league.clubs.find((club) => club.id === id) as Club;
const buyer = clubOf(fresh.world, buyerId);

/** Цель по карману, которая пойдёт в клуб тренера и ждёт роль ротации или выше. */
const target = searchMarket(fresh.world, buyerId, { affordable: true, sort: 'overall' }).find(
  (entry) => expectedRole(entry.player, buyer) === 'rotation' && entry.price * 2 < buyer.budget.transfer,
) as MarketEntry;
const seller = clubOf(fresh.world, target.clubId);
const player = target.player;
const ask = clubAsk('buy', player, seller, 0);

/** Сезон, где клуб уже согласился на запрос. */
function agreed(state: SeasonState = fresh, sellOnPct = 0): SeasonState {
  const outcome = bidToOwner(state, player.id, 'buy', clubAsk('buy', player, seller, sellOnPct), sellOnPct);
  expect(outcome.reply.kind).toBe('agreed');
  return outcome.season;
}

function terms(extra: Partial<ContractOffer> = {}): ContractOffer {
  const role = extra.role ?? 'rotation';
  return {
    wage: playerDemand(player, role, extra.releaseClause !== undefined),
    years: 3,
    role,
    bonus: 0,
    ...extra,
  };
}

function totalMoney(league: League): number {
  return league.clubs.reduce((sum, club) => sum + club.budget.transfer, 0);
}

describe('переговоры с клубом', () => {
  it('ставка не ниже запроса принимается сразу', () => {
    expect(askingPrice(player, seller)).toBe(ask);
    const outcome = bidToOwner(fresh, player.id, 'buy', ask, 0);
    expect(outcome.reply).toEqual({ kind: 'agreed', amount: ask });
    expect(talkFor(outcome.season, player.id)?.stage).toBe('player');
    // Ставка на рынке не двигает PRNG сезона.
    expect(outcome.season.rngState).toBe(fresh.rngState);
  });

  it('торг: встречное посередине, ставка на встречное принимается', () => {
    const low = Math.ceil((ask * 80) / 100 / 25_000) * 25_000;
    const first = bidToOwner(fresh, player.id, 'buy', low, 0);
    expect(first.reply.kind).toBe('countered');
    const counter = first.reply.amount as number;
    expect(counter).toBeGreaterThan(low);
    expect(counter).toBeLessThan(ask);
    expect(bidToOwner(first.season, player.id, 'buy', counter, 0).reply.kind).toBe('agreed');
    expect(bidToOwner(fresh, player.id, 'buy', low, 0)).toEqual(first);
  });

  it('терпение: после трёх слабых ставок переговоры срываются на неделю', () => {
    const insult = Math.trunc(ask / 2);
    let state = fresh;
    const replies: string[] = [];
    for (let round = 0; round < TALK_PATIENCE; round += 1) {
      const outcome = bidToOwner(state, player.id, 'buy', insult, 0);
      replies.push(outcome.reply.kind);
      state = outcome.season;
    }
    expect(replies).toEqual(['rejected', 'rejected', 'walked-away']);
    expect(bidToOwner(state, player.id, 'buy', ask, 0).reply.kind).toBe('blocked');
    expect(cancelTalk(state, talkFor(state, player.id)?.id as string)).toBe(state);
    const later = { ...state, date: state.date + TALK_BLOCK_DAYS };
    expect(bidToOwner(later, player.id, 'buy', ask, 0).reply.kind).toBe('agreed');
  });

  it('прервать и начать заново: терпение не возвращается, переговоры срываются', () => {
    const insult = Math.trunc(ask / 2);
    const once = bidToOwner(fresh, player.id, 'buy', insult, 0).season;
    const cancelled = cancelTalk(once, talkFor(once, player.id)?.id as string);
    expect(talkFor(cancelled, player.id)?.stage).toBe('failed');
    expect(bidToOwner(cancelled, player.id, 'buy', ask, 0).reply.kind).toBe('blocked');
    const later = { ...cancelled, date: cancelled.date + TALK_BLOCK_DAYS };
    expect(bidToOwner(later, player.id, 'buy', ask, 0).reply.kind).toBe('agreed');
  });

  it('прерванные после согласия клуба тоже срываются, неизвестные — без изменений', () => {
    const opened = bidToOwner(fresh, player.id, 'buy', ask, 0).season;
    expect(talkFor(cancelTalk(opened, talkFor(opened, player.id)?.id as string), player.id)?.stage).toBe('failed');
    expect(cancelTalk(fresh, 'нет-такого')).toBe(fresh);
  });

  it('смена покупки на аренду не возвращает клубу терпение', () => {
    // Игрок, которого и продадут, и отдадут в аренду.
    const both = searchMarket(fresh.world, buyerId, { loan: true, sort: 'overall' }).find(
      (entry) => joinLevel(fresh.world, clubOf(fresh.world, entry.clubId), buyer, entry.player) === 'any',
    ) as MarketEntry;
    let state = fresh;
    for (let round = 0; round < TALK_PATIENCE - 1; round += 1) {
      state = bidToOwner(state, both.player.id, 'buy', Math.trunc(both.price / 2), 0).season;
    }
    expect(bidToOwner(state, both.player.id, 'loan', 0, 0).reply.kind).toBe('walked-away');
  });

  it('процент от перепродажи снижает запрос: 20% — на 10%', () => {
    const withSellOn = clubAsk('buy', player, seller, 20);
    expect(withSellOn).toBeLessThan(ask);
    expect(withSellOn).toBeGreaterThanOrEqual(Math.trunc((ask * 90) / 100));
    expect(bidToOwner(fresh, player.id, 'buy', withSellOn, 20).reply.kind).toBe('agreed');
    expect(bidToOwner(fresh, player.id, 'buy', withSellOn, 0).reply.kind).not.toBe('agreed');
  });

  it('формальные отказы: нет денег, закрыто окно', () => {
    const poor = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) => (club.id === buyerId ? { ...club, budget: { ...club.budget, transfer: 0 } } : club)),
      },
    };
    expect(bidToOwner(poor, player.id, 'buy', ask, 0).reply).toEqual({ kind: 'rejected', reason: 'budget' });
    const closed = { ...fresh, date: fresh.date + 120 };
    expect(bidToOwner(closed, player.id, 'buy', ask, 0).reply).toEqual({ kind: 'rejected', reason: 'window' });
  });
});

describe('переговоры с игроком', () => {
  it('роль ниже ожидаемой — отказ, запрос растёт с ролью', () => {
    const state = agreed();
    const talk = talkFor(state, player.id)?.id as string;
    expect(offerTerms(state, talk, terms({ role: 'sporadic' })).reply.reason).toBe('role');
    expect(playerDemand(player, 'crucial', false)).toBeGreaterThan(playerDemand(player, 'rotation', false));
    expect(playerDemand(player, 'rotation', true)).toBeLessThan(playerDemand(player, 'rotation', false));
  });

  it('мало зарплаты — отказ с запросом; подъёмные закрывают до 10%', () => {
    const state = agreed();
    const talk = talkFor(state, player.id)?.id as string;
    const demand = playerDemand(player, 'rotation', false);
    const short = Math.ceil((demand * 92) / 100 / 500) * 500;
    const refused = offerTerms(state, talk, terms({ wage: short }));
    expect(refused.reply).toEqual({ kind: 'rejected', reason: 'salary', amount: demand });
    const bonus = bonusNeeded(demand, short, 3);
    expect(offerTerms(refused.season, talk, terms({ wage: short, bonus })).reply.kind).toBe('signed');
    const tooShort = Math.trunc((demand * 80) / 100);
    expect(offerTerms(state, talk, terms({ wage: tooShort, bonus: 1_000_000_000 })).reply.kind).not.toBe('signed');
  });

  it('согласие исполняет сделку с условиями, деньги сходятся с подъёмными', () => {
    const state = agreed();
    const talk = talkFor(state, player.id)?.id as string;
    const clause = player.value * 2;
    const done = offerTerms(state, talk, terms({ role: 'important', releaseClause: clause, bonus: 100_000, years: 4 }));
    expect(done.reply.kind).toBe('signed');
    const signed = clubOf(done.season.world, buyerId).squad.find((one) => one.id === player.id) as Player;
    expect(signed.contract).toEqual({
      wage: playerDemand(player, 'important', true),
      untilSeason: fresh.seasonNo + 4,
      role: 'important',
      releaseClause: clause,
    });
    expect(clubOf(done.season.world, buyerId).budget.transfer).toBe(buyer.budget.transfer - ask - 100_000);
    expect(clubOf(done.season.world, seller.id).budget.transfer).toBe(seller.budget.transfer + ask);
    expect(totalMoney(done.season.world)).toBe(totalMoney(fresh.world) - 100_000);
    expect(done.season.transfer.talks).toHaveLength(0);
    expect(done.season.transfer.deals.at(-1)?.terms?.role).toBe('important');
  });

  it('отступные ниже стоимости и срок вне 1–5 не принимаются', () => {
    const state = agreed();
    const talk = talkFor(state, player.id)?.id as string;
    expect(offerTerms(state, talk, terms({ releaseClause: player.value - 1 })).reply.reason).toBe('clause');
    expect(offerTerms(state, talk, terms({ years: 6 })).reply.reason).toBe('years');
  });

  it('процент от перепродажи: при следующей продаже доля уходит прежнему клубу', () => {
    const state = agreed(fresh, 20);
    const talk = talkFor(state, player.id)?.id as string;
    const done = offerTerms(state, talk, terms()).season;
    const signed = clubOf(done.world, buyerId).squad.find((one) => one.id === player.id) as Player;
    expect(signed.sellOn).toEqual({ clubId: seller.id, pct: 20 });
    const third = done.world.clubs.find((club) => club.id !== buyerId && club.id !== seller.id) as Club;
    const before = totalMoney(done.world);
    const resold = applyDeal(done.world, {
      day: done.date,
      kind: 'buy',
      playerId: player.id,
      playerName: player.name,
      fromClubId: buyerId,
      toClubId: third.id,
      fee: 10_000_000,
      wage: signed.contract.wage,
    });
    expect(clubOf(resold, seller.id).budget.transfer - clubOf(done.world, seller.id).budget.transfer).toBe(2_000_000);
    expect(clubOf(resold, buyerId).budget.transfer - clubOf(done.world, buyerId).budget.transfer).toBe(8_000_000);
    expect(totalMoney(resold)).toBe(before);
    const moved = clubOf(resold, third.id).squad.find((one) => one.id === player.id) as Player;
    expect(moved.sellOn).toBeUndefined();
    expect(moved.contract.role).toBeUndefined();
  });
});

describe('сейв', () => {
  it('переговоры и условия контракта переживают сохранение', () => {
    const state = agreed(fresh, 10);
    const talk = talkFor(state, player.id)?.id as string;
    const done = offerTerms(state, talk, terms({ releaseClause: player.value * 3 })).season;
    const halfway = bidToOwner(done, searchMarket(done.world, buyerId)[5]?.player.id as string, 'buy', 1, 0).season;
    const game = { seed: 2026, clubId: buyerId, season: halfway, dataset };
    expect(parseSave(serializeSave(game))).toEqual(game);
    const root = JSON.parse(serializeSave(game)) as { version: number };
    toV23(root);
    root.version = 23;
    expect(parseSave(JSON.stringify(root)).season.transfer.talks).toEqual([]);
  });
});

describe('отступные в рынке ИИ', () => {
  it('ИИ-клуб платит отступные и забирает игрока без вопроса, приходит письмо', () => {
    const star = [...buyer.squad].sort((a, b) => b.overall - a.overall)[0] as Player;
    // Отступные вдвое ниже стоимости. Покупатель на такте рынка выбирается PRNG
    // из всей лиги, поэтому такт повторяется с разными seed, пока ИИ не выйдет
    // на звезду: тест проверяет сделку по отступным, а не удачу seed.
    const clause = Math.trunc(star.value / 2);
    const before: SeasonState = {
      ...fresh,
      world: {
        ...fresh.world,
        clubs: fresh.world.clubs.map((club) =>
          club.id !== buyerId
            ? club
            : {
                ...club,
                squad: club.squad.map((one) =>
                  one.id === star.id ? { ...one, contract: { ...one.contract, releaseClause: clause } } : one,
                ),
              },
        ),
      },
    };
    let state = before;
    for (let seed = 1; seed <= 2000 && clubOf(state.world, buyerId).squad.some((one) => one.id === star.id); seed += 1) {
      const market = runMarketDay(before.world, before.transfer, before.date, createRng(seed), buyerId);
      state = { ...before, world: market.world, transfer: market.transfer };
    }
    expect(clubOf(state.world, buyerId).squad.some((one) => one.id === star.id)).toBe(false);
    const deal = state.transfer.deals.find((one) => one.playerId === star.id);
    expect(deal?.fee).toBe(clause);
    expect(dayLetters(before, state).some((letter) => letter.kind === 'release-clause' && letter.playerId === star.id)).toBe(
      true,
    );
    expect(state.transfer.incoming.some((offer) => offer.playerId === star.id)).toBe(false);
  });
});
