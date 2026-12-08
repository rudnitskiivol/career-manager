import { describe, expect, it } from 'vitest';
import { gateEarnings } from '../season/finance.ts';
import builtinJson from '../../../data/leagues/builtin.json';
import datasetJson from '../../../data/leagues/default.json';
import { datasetCoefficients, parseLeagueDataset, worldOfDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, League, Player } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import type { SeasonState } from '../season/season.ts';
import { createSeason } from '../season/season.ts';
import { playSeason } from '../season/day.ts';
import { acceptIncoming, makeOffer, rejectIncoming } from '../season/transfers.ts';
import { applyDeal } from './apply.ts';
import { runMarketDay } from './ai.ts';
import { marketEntries } from './market.ts';
import { checkOffer, dealOfOffer, respondToOffer } from './offer.ts';
import type { TransferOffer } from './types.ts';
import { EMPTY_TRANSFER_STATE } from './types.ts';
import { askingPrice, canRelease, loanFee, MAX_SQUAD_SIZE, wageDemand } from './value.ts';
import { dayOf } from '../time/date.ts';
import { OFFER_LIFETIME_DAYS } from './ai.ts';
import { daysLeftInWindow, isWindowOpen, windowAt } from './window.ts';

const on = (year: number, month: number, day: number): number => dayOf({ year, month, day });
const OCTOBER = on(2026, 10, 10);

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const managedId = (league.clubs[0] as Club).id;

function clubById(current: League, id: string): Club {
  return current.clubs.find((club) => club.id === id) as Club;
}

/** Сумма трансферных бюджетов и зарплатных ведомостей всей лиги. */
function totals(current: League): { transfer: number; wage: number } {
  let transfer = 0;
  let wage = 0;
  for (const club of current.clubs) {
    transfer += club.budget.transfer;
    wage += club.budget.wage;
  }
  return { transfer, wage };
}

/** Первая цель, доступная клубу игрока: сильнейший из отпускаемых по карману. */
function firstAffordable(current: League, buyer: Club): TransferOffer {
  const entry = marketEntries(current, buyer.id).find(
    (one) => one.price <= buyer.budget.transfer && one.wage <= buyer.budget.wage,
  );
  if (entry === undefined) {
    throw new Error('В лиге нет цели по карману');
  }
  return {
    id: 'offer-test',
    kind: 'buy',
    playerId: entry.player.id,
    fromClubId: entry.clubId,
    toClubId: buyer.id,
    fee: entry.price,
    wage: entry.wage,
    day: 0,
  };
}

describe('окна', () => {
  it('летнее — по 31 августа, зимнее — январь, между ними закрыто', () => {
    expect(windowAt(on(2026, 8, 1))).toBe('summer');
    expect(windowAt(on(2026, 8, 31))).toBe('summer');
    expect(windowAt(on(2026, 9, 1))).toBe('closed');
    expect(windowAt(on(2026, 12, 31))).toBe('closed');
    expect(windowAt(on(2027, 1, 1))).toBe('winter');
    expect(windowAt(on(2027, 1, 31))).toBe('winter');
    expect(windowAt(on(2027, 2, 1))).toBe('closed');
    expect(isWindowOpen(on(2027, 5, 29))).toBe(false);
    // Межсезонье: рынок открыт с июня.
    expect(windowAt(on(2027, 6, 1))).toBe('summer');
  });

  it('дни до дедлайна считают сегодняшний', () => {
    expect(daysLeftInWindow(on(2026, 8, 31))).toBe(1);
    expect(daysLeftInWindow(on(2026, 8, 1))).toBe(31);
    expect(daysLeftInWindow(on(2027, 6, 1))).toBe(92);
    expect(daysLeftInWindow(on(2027, 1, 20))).toBe(12);
    expect(daysLeftInWindow(on(2026, 9, 1))).toBe(0);
  });
});

describe('оценка', () => {
  it('цена выше стоимости, аренда дешевле покупки', () => {
    const club = clubById(league, managedId);
    for (const player of club.squad) {
      expect(askingPrice(player, club)).toBeGreaterThan(player.value);
      expect(loanFee(player)).toBeLessThan(askingPrice(player, club));
      expect(wageDemand(player)).toBeGreaterThanOrEqual(player.contract.wage);
    }
  });

  it('цена и зарплата целые', () => {
    const club = clubById(league, managedId);
    const player = club.squad[0] as Player;
    expect(Number.isInteger(askingPrice(player, club))).toBe(true);
    expect(Number.isInteger(wageDemand(player))).toBe(true);
  });
});

describe('переговоры', () => {
  it('запрошенная сумма принимается, заметно меньшая отвергается', () => {
    const buyer = clubById(league, managedId);
    const offer = firstAffordable(league, buyer);
    expect(respondToOffer(league, offer).status).toBe('accepted');
    expect(respondToOffer(league, { ...offer, fee: 1 }).status).toBe('rejected');
  });

  it('небольшая недоплата приводит к встречной цене', () => {
    const buyer = clubById(league, managedId);
    const offer = firstAffordable(league, buyer);
    const verdict = respondToOffer(league, { ...offer, fee: Math.trunc(offer.fee * 0.8) });
    expect(verdict.status).toBe('countered');
    expect(verdict.counterFee).toBe(offer.fee);
  });

  it('вне окна, без денег и без зарплаты — отказ с причиной', () => {
    const buyer = clubById(league, managedId);
    const offer = firstAffordable(league, buyer);
    expect(checkOffer(league, { ...offer, day: OCTOBER })).toBe('window');
    expect(checkOffer(league, { ...offer, fee: buyer.budget.transfer + 1 })).toBe('budget');
    expect(checkOffer(league, { ...offer, wage: 1 })).toBe('salary');
    expect(checkOffer(league, { ...offer, playerId: 'нет-такого' })).toBe('missing');
  });
});

describe('исполнение сделки', () => {
  const buyer = clubById(league, managedId);
  const offer = firstAffordable(league, buyer);
  const deal = dealOfOffer(league, offer) as ReturnType<typeof dealOfOffer> & object;
  const after = applyDeal(league, deal);

  it('игрок сменил клуб, составы сошлись', () => {
    expect(clubById(after, offer.toClubId).squad.some((one) => one.id === offer.playerId)).toBe(
      true,
    );
    expect(clubById(after, offer.fromClubId).squad.some((one) => one.id === offer.playerId)).toBe(
      false,
    );
  });

  // Отступные переходят из бюджета в бюджет, поэтому их сумма по лиге неизменна.
  // Ведомость не сохраняется: новый клуб платит больше прежнего, это надбавка игроку.
  it('отступные переходят из бюджета в бюджет', () => {
    expect(totals(after).transfer).toBe(totals(league).transfer);
    expect(totals(after).wage).toBeLessThanOrEqual(totals(league).wage);
  });

  it('вход не меняется', () => {
    expect(clubById(league, offer.fromClubId).squad.some((one) => one.id === offer.playerId)).toBe(
      true,
    );
  });

  it('состав покупателя не превышает лимит', () => {
    expect(clubById(after, offer.toClubId).squad.length).toBeLessThanOrEqual(MAX_SQUAD_SIZE);
  });

  it('арендованный игрок помечен владельцем', () => {
    const loaned = applyDeal(league, { ...deal, kind: 'loan' });
    const player = clubById(loaned, offer.toClubId).squad.find(
      (one) => one.id === offer.playerId,
    ) as Player;
    expect(player.loan?.fromClubId).toBe(offer.fromClubId);
    expect(canRelease(clubById(loaned, offer.toClubId), player)).toBe(false);
  });
});

describe('рынок ИИ', () => {
  const fresh = createSeason(league, 2026, managedId);

  it('детерминирован по seed', () => {
    const once = runMarketDay(league, EMPTY_TRANSFER_STATE, 1, createRng(7), managedId);
    const twice = runMarketDay(league, EMPTY_TRANSFER_STATE, 1, createRng(7), managedId);
    expect(once).toEqual(twice);
  });

  it('вне окна сделок нет, входящие снимаются', () => {
    const closed = runMarketDay(league, EMPTY_TRANSFER_STATE, OCTOBER, createRng(7), managedId);
    expect(closed.world).toBe(league);
    expect(closed.transfer.deals).toHaveLength(0);
    expect(closed.transfer.incoming).toHaveLength(0);
  });

  it('за сезон рынок совершает сделки и трансферные деньги сходятся', () => {
    const played = playSeason(fresh);
    expect(played.transfer.deals.length).toBeGreaterThan(0);
    // Деньги переходят между клубами, а приходят извне только как выручка матчей лиги.
    const gate = [...gateEarnings(played.world, played.fixtures.filter((fixture) => fixture.result !== undefined)).values()].reduce(
      (sum, amount) => sum + amount,
      0,
    );
    expect(gate).toBeGreaterThan(0);
    expect(totals(played.world).transfer).toBe(totals(league).transfer + gate);
    for (const club of played.world.clubs) {
      expect(club.budget.transfer, club.id).toBeGreaterThanOrEqual(0);
      expect(club.budget.wage, club.id).toBeGreaterThanOrEqual(0);
    }
  });

  it('клуб игрока сам не покупает, его игроки уходят только через входящие', () => {
    const played = playSeason(fresh);
    for (const deal of played.transfer.deals) {
      expect(deal.toClubId).not.toBe(managedId);
      expect(deal.fromClubId).not.toBe(managedId);
    }
  });

  it('в мире из многих стран ИИ присматривается к составу тренера: предложения приходят каждый сезон', () => {
    const builtin = parseLeagueDataset(builtinJson);
    const counts: number[] = [];
    for (const seed of [1, 2, 3]) {
      const generated = generateLeague(builtin, seed);
      const club = generated.clubs.find((one) => one.name === 'Hollowbrook FC') as Club;
      const start = createSeason(worldOfDataset(builtin, generated), seed, club.id, 1, undefined, datasetCoefficients(builtin));
      const played = playSeason(start);
      const own = new Set(
        [start, played].flatMap((state) => clubById(state.world, club.id).squad.map((player) => player.id)),
      );
      const offers = played.mail.letters.filter((letter) => letter.kind === 'offer-received');
      expect(offers.every((letter) => letter.playerId !== undefined && own.has(letter.playerId))).toBe(true);
      counts.push(offers.length);
    }
    // До интереса к составу тренера в мире из 244 клубов — 0–1 предложение за сезон.
    // Калибровка: seed 1–3 — от 2 до 6.
    expect(Math.min(...counts), counts.join()).toBeGreaterThanOrEqual(1);
    expect(Math.max(...counts), counts.join()).toBeLessThanOrEqual(12);
  }, 60_000);

  it('в мире из многих стран рынок на клуб оживлён, как в одной лиге, и детерминирован', () => {
    const builtin = parseLeagueDataset(builtinJson);
    const perClub100: number[] = [];
    for (const seed of [1, 2]) {
      const world = worldOfDataset(builtin, generateLeague(builtin, seed));
      const start = createSeason(world, seed, undefined, 1, undefined, datasetCoefficients(builtin));
      const played = playSeason(start);
      perClub100.push(Math.trunc((played.transfer.deals.length * 100) / world.clubs.length));
      // Один жребий на 20 клубов: в окно мира бывают дни с несколькими сделками.
      const byDay = new Map<number, number>();
      for (const deal of played.transfer.deals) byDay.set(deal.day, (byDay.get(deal.day) ?? 0) + 1);
      expect(Math.max(...byDay.values())).toBeGreaterThan(1);
      if (seed === 1) {
        const day = start.date + 1;
        const once = runMarketDay(world, EMPTY_TRANSFER_STATE, day, createRng(7), start.managedClubId);
        expect(runMarketDay(world, EMPTY_TRANSFER_STATE, day, createRng(7), start.managedClubId)).toEqual(once);
      }
    }
    // С одним жребием на весь мир было около 0,1 сделки на клуб за сезон (~25 на 244 клуба).
    // Калибровка: seed 1–2 — 1,09 и 1,01 сделки на клуб.
    expect(Math.min(...perClub100), perClub100.join()).toBeGreaterThanOrEqual(60);
    expect(Math.max(...perClub100), perClub100.join()).toBeLessThanOrEqual(150);
  }, 60_000);

  it('составы всех клубов остаются в допустимых границах', () => {
    const played = playSeason(fresh);
    for (const club of played.world.clubs) {
      expect(club.squad.length, club.id).toBeLessThanOrEqual(MAX_SQUAD_SIZE);
      expect(club.tactics.lineup).toHaveLength(11);
      for (const id of club.tactics.lineup) {
        expect(club.squad.some((one) => one.id === id), `${club.id}:${id}`).toBe(true);
      }
    }
  });
});

/**
 * Сезон с входящим предложением. Покупатель на такте рынка выбирается PRNG из
 * всей лиги, поэтому такт повторяется с разными seed, пока ИИ не выйдет на
 * игрока клуба тренера: тест проверяет ответ на предложение, а не удачу seed.
 */
function withIncoming(season: SeasonState): SeasonState {
  for (let seed = 1; seed <= 500; seed += 1) {
    const market = runMarketDay(season.world, season.transfer, season.date, createRng(seed), managedId);
    if (market.transfer.incoming.length > 0) {
      return { ...season, world: market.world, transfer: market.transfer };
    }
  }
  throw new Error('За 500 тактов рынка ни одного предложения клубу тренера');
}

describe('действия игрока', () => {
  const fresh = createSeason(league, 2026, managedId);

  it('покупка по запросу владельца проходит и меняет бюджет', () => {
    const buyer = clubById(league, managedId);
    const target = firstAffordable(league, buyer);
    const outcome = makeOffer(fresh, target.playerId, 'buy');
    expect(outcome.verdict.status).toBe('accepted');
    expect(outcome.season.transfer.deals).toHaveLength(1);
    expect(clubById(outcome.season.world, managedId).budget.transfer).toBe(
      buyer.budget.transfer - target.fee,
    );
  });

  it('предложение по своему же игроку отвергается', () => {
    const own = (clubById(league, managedId).squad[0] as Player).id;
    expect(makeOffer(fresh, own, 'buy').verdict.status).toBe('rejected');
  });

  it('входящее предложение принимается и отклоняется', () => {
    const state = withIncoming(fresh);
    const offer = state.transfer.incoming[0] as TransferOffer;
    expect(offer).toBeDefined();
    const accepted = acceptIncoming(state, offer.id);
    expect(accepted.transfer.incoming).toHaveLength(state.transfer.incoming.length - 1);
    expect(accepted.transfer.deals.length).toBe(state.transfer.deals.length + 1);
    expect(
      clubById(accepted.world, managedId).squad.some((one) => one.id === offer.playerId),
    ).toBe(false);
    expect(rejectIncoming(state, offer.id).transfer.deals).toEqual(state.transfer.deals);
  });

  it('после дедлайна входящее не принимается, а снимается', () => {
    const state = withIncoming(fresh);
    const offer = state.transfer.incoming[0] as TransferOffer;
    const late = acceptIncoming({ ...state, date: OCTOBER }, offer.id);
    expect(late.transfer.incoming.some((one) => one.id === offer.id)).toBe(false);
    expect(late.transfer.deals).toEqual(state.transfer.deals);
    expect(late.world).toBe(state.world);
  });

  it('предложение живёт две недели и пропадает с закрытием окна', () => {
    const offer = { ...firstAffordable(league, clubById(league, managedId)), day: on(2026, 8, 1) };
    const transfer = { ...EMPTY_TRANSFER_STATE, incoming: [offer] };
    const alive = (day: number) =>
      runMarketDay(league, transfer, day, createRng(1), managedId).transfer.incoming.some(
        (one) => one.id === offer.id,
      );
    expect(alive(offer.day + OFFER_LIFETIME_DAYS - 1)).toBe(true);
    expect(alive(offer.day + OFFER_LIFETIME_DAYS)).toBe(false);
    expect(alive(on(2026, 9, 1))).toBe(false);
  });

  it('сделки идут в открытое окно по порядку дат', () => {
    const played = playSeason(fresh);
    const days = played.transfer.deals.map((deal) => deal.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    for (const deal of played.transfer.deals) {
      expect(isWindowOpen(deal.day), `сделка ${deal.playerId}`).toBe(true);
    }
  });
});
