/**
 * Совет, вакансии и рынок в пирамиде: задача не ниже зоны вылета, репутация
 * тренера растёт с повышением, игроки неохотно идут вниз по дивизионам.
 */
import { describe, expect, it } from 'vitest';
import type { Club, World } from '../model/types.ts';
import { createRng } from '../random/rng.ts';
import { createSeason } from '../season/season.ts';
import { playSeason } from '../season/day.ts';
import { runOffseason } from '../offseason/offseason.ts';
import { respondToOffer } from '../transfer/offer.ts';
import { STEP_DOWN_GAP, STEP_DOWN_LOAN_AGE, willJoin } from '../transfer/value.ts';
import { allDivisions, divisionOf, peersOf } from '../world/world.ts';
import { pyramidDataset, pyramidWorld, secondTierClub } from '../world/testing.ts';
import { clubsByReputation, OBJECTIVE_SLACK, reputationRank } from './objective.ts';
import { divisionTarget, jobOffers, MOVE_MANAGER_REPUTATION, settleCareer, startCareer } from './job.ts';

const world = pyramidWorld(21);
const divisions = world.countries[0]!.divisions;
const clubsOf = (index: number) => peersOf(world, divisions[index]!.clubIds[0] as string);

describe('задача совета в пирамиде', () => {
  it('в дивизионе с вылетом задача не опускается в зону вылета', () => {
    const top = clubsOf(0);
    const weakest = clubsByReputation(top)[top.length - 1] as Club;
    expect(divisionTarget(world, weakest.id)).toBe(top.length - 3);
  });

  it('в низшем дивизионе вылета нет: последнему клубу хватает любого места', () => {
    const bottom = clubsOf(2);
    const weakest = clubsByReputation(bottom)[bottom.length - 1] as Club;
    expect(divisionTarget(world, weakest.id)).toBe(bottom.length);
  });

  it('фавориту второго дивизиона ставят место в зоне плей-офф, считая только соседей по дивизиону', () => {
    const second = clubsOf(1);
    const favourite = clubsByReputation(second)[0] as Club;
    expect(reputationRank(second, favourite.id)).toBe(1);
    expect(divisionTarget(world, favourite.id)).toBe(1 + OBJECTIVE_SLACK);
  });
});

describe('репутация тренера и вакансии', () => {
  const clubId = secondTierClub(world);
  const career = startCareer(world, clubId);

  it('повышение прибавляет, вылет отнимает репутацию сверх итога по месту', () => {
    const plain = settleCareer(career, world, 3, 2, createRng(1));
    const promoted = settleCareer(career, world, 3, 2, createRng(1), 'playoff');
    const relegated = settleCareer(career, world, 3, 2, createRng(1), 'relegated');
    expect(promoted.reputation - plain.reputation).toBe(MOVE_MANAGER_REPUTATION.playoff);
    expect(relegated.reputation - plain.reputation).toBe(MOVE_MANAGER_REPUTATION.relegated);
  });

  it('вакансии приходят из всех дивизионов, задача — по дивизиону вакансии', () => {
    const famous = { ...career, reputation: 80 };
    const tiers = new Set<number>();
    for (let seed = 1; seed <= 30; seed += 1) {
      for (const offer of jobOffers(famous, world, 2, createRng(seed), clubId)) {
        tiers.add(divisionOf(world, offer.clubId).tier);
        expect(offer.targetPlace).toBe(divisionTarget(world, offer.clubId));
      }
    }
    expect(tiers.size).toBeGreaterThan(1);
  });
});

describe('переходы вниз по пирамиде', () => {
  const star = clubsByReputation(clubsOf(0))[0] as Club;
  const lowly = clubsByReputation(clubsOf(2))[0] as Club;
  const peer = clubsByReputation(clubsOf(0))[1] as Club;
  const veteran = star.squad.find((player) => player.age > STEP_DOWN_LOAN_AGE)!;
  const youngster = star.squad.find((player) => player.age <= STEP_DOWN_LOAN_AGE);

  it('в клуб с репутацией сильно ниже из дивизиона пониже игрок не идёт', () => {
    expect(star.reputation - lowly.reputation).toBeGreaterThan(STEP_DOWN_GAP);
    expect(willJoin(world, star, lowly, veteran, 'buy')).toBe(false);
    expect(willJoin(world, star, lowly, veteran, 'loan')).toBe(false);
  });

  it('внутри дивизиона и вверх ограничений нет, молодые идут вниз в аренду', () => {
    expect(willJoin(world, star, peer, veteran, 'buy')).toBe(true);
    expect(willJoin(world, lowly, star, lowly.squad[0]!, 'buy')).toBe(true);
    if (youngster !== undefined) {
      expect(willJoin(world, star, lowly, youngster, 'loan')).toBe(true);
    }
  });

  it('предложение вниз по пирамиде отклоняется с причиной step-down', () => {
    const rich: World = {
      ...world,
      clubs: world.clubs.map((club) =>
        club.id === lowly.id ? { ...club, budget: { transfer: 500_000_000, wage: 5_000_000 } } : club,
      ),
    };
    const verdict = respondToOffer(rich, {
      id: 'o',
      kind: 'buy',
      playerId: veteran.id,
      fromClubId: star.id,
      toClubId: lowly.id,
      fee: 400_000_000,
      wage: 4_000_000,
      day: 10,
    });
    expect(verdict).toEqual({ status: 'rejected', reason: 'step-down' });
  });

  it('за три сезона ИИ не покупает игроков вниз по пирамиде вопреки их воле', () => {
    let season = createSeason(world, 21, secondTierClub(world));
    let checked = 0;
    for (let year = 0; year < 3; year += 1) {
      const finished = playSeason(season);
      const before = season.world;
      for (const deal of finished.transfer.deals) {
        const from = divisionOf(before, deal.fromClubId);
        const to = divisionOf(before, deal.toClubId);
        if (to.tier > from.tier) {
          const seller = before.clubs.find((club) => club.id === deal.fromClubId)!;
          const buyer = before.clubs.find((club) => club.id === deal.toClubId)!;
          checked += 1;
          expect(deal.kind === 'loan' || buyer.reputation + STEP_DOWN_GAP >= seller.reputation).toBe(true);
        }
      }
      expect(allDivisions(finished.world).length).toBe(3);
      season = runOffseason(finished, pyramidDataset);
    }
    // Переходы вниз по пирамиде случаются — иначе проверка выше ничего бы не доказывала.
    expect(checked).toBeGreaterThan(0);
  });
});
