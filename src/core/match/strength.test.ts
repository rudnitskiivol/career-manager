import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { Club, Player } from '../model/types.ts';
import { formationById, SLOTS_PER_LINEUP } from '../tactics/formations.ts';
import { resolveBench } from '../tactics/lineup.ts';
import { effectiveRating } from '../tactics/rating.ts';
import { lineupStrength, selectLineup, teamStrength } from './strength.ts';

const league = generateLeague(parseLeagueDataset(datasetJson), 2024);
const byReputation = [...league.clubs].sort((a, b) => b.reputation - a.reputation);
const strongest = byReputation[0] as Club;
const weakest = byReputation[byReputation.length - 1] as Club;

describe('selectLineup', () => {
  it('ставит 11 разных игроков', () => {
    const lineup = selectLineup(strongest);
    expect(lineup).toHaveLength(SLOTS_PER_LINEUP);
    expect(new Set(lineup.map((player) => player.id)).size).toBe(SLOTS_PER_LINEUP);
  });

  it('вратарский слот закрыт вратарём', () => {
    for (const club of league.clubs) {
      expect((selectLineup(club)[0] as Player).position, club.id).toBe('GK');
    }
  });

  it('на каждом слоте нет игрока слабее запасного', () => {
    for (const club of league.clubs) {
      const lineup = selectLineup(club);
      const bench = resolveBench(club, lineup);
      formationById(club.tactics.formation).slots.forEach((position, index) => {
        const chosen = effectiveRating(lineup[index] as Player, position);
        for (const spare of bench) {
          expect(effectiveRating(spare, position), `${club.id}: слот ${position}`).toBeLessThanOrEqual(
            chosen,
          );
        }
      });
    }
  });

  it('выбирает сильнейшего вратаря из здоровых', () => {
    const goalkeepers = strongest.squad.filter((player) => player.position === 'GK');
    const best = goalkeepers.reduce((top, player) => (player.overall > top.overall ? player : top));
    expect((selectLineup(strongest)[0] as Player).id).toBe(best.id);

    const injured: Club = {
      ...strongest,
      squad: strongest.squad.map((player) =>
        player.id === best.id ? { ...player, injuryDaysLeft: 5 } : player,
      ),
    };
    expect((selectLineup(injured)[0] as Player).id).not.toBe(best.id);
  });

  it('требует достаточного числа здоровых игроков', () => {
    const short: Club = { ...strongest, squad: strongest.squad.slice(0, 10) };
    expect(() => selectLineup(short)).toThrow(/не хватает/);
  });
});

describe('teamStrength', () => {
  it('все линии в пределах 1..99', () => {
    for (const club of league.clubs) {
      const strength = teamStrength(club);
      for (const [line, value] of Object.entries(strength)) {
        expect(value, `${club.id}.${line}`).toBeGreaterThan(0);
        expect(value, `${club.id}.${line}`).toBeLessThan(100);
      }
    }
  });

  it('репутация клуба отражается в силе линий', () => {
    const top = teamStrength(strongest);
    const bottom = teamStrength(weakest);
    expect(top.attack).toBeGreaterThan(bottom.attack);
    expect(top.midfield).toBeGreaterThan(bottom.midfield);
    expect(top.defence).toBeGreaterThan(bottom.defence);
  });

  it('требует ровно 11 игроков', () => {
    const formation = formationById(strongest.tactics.formation);
    expect(() => lineupStrength(selectLineup(strongest).slice(0, 10), formation)).toThrow(
      /11 игроков/,
    );
  });
});
