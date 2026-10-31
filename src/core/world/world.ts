/**
 * Мир карьеры: страны → дивизионы → ссылки на клубы из общего списка.
 * Здесь только навигация по структуре; правила сезона живут в season/.
 */
import type { Club, ClubId, Division, League, World } from '../model/types.ts';

/**
 * Лига из генератора как мир из одной страны с одним дивизионом без повышения
 * и вылета: так выглядит карьера во встроенной лиге и в пакете формата v1.
 */
export function worldOfLeague(league: League): World {
  return {
    ...league,
    countries: [
      {
        id: league.id,
        name: league.name,
        divisions: [
          {
            id: league.id,
            name: league.name,
            tier: 1,
            clubIds: league.clubs.map((club) => club.id),
            promote: 0,
            relegate: 0,
            playoff: false,
          },
        ],
      },
    ],
  };
}

export function allDivisions(world: World): Division[] {
  return world.countries.flatMap((country) => country.divisions);
}

/** Дивизион, в котором играет клуб. */
export function divisionOf(world: World, clubId: ClubId): Division {
  const found = allDivisions(world).find((division) => division.clubIds.includes(clubId));
  if (found === undefined) {
    throw new Error(`Клуб ${clubId} не играет ни в одном дивизионе`);
  }
  return found;
}

/** Клубы дивизиона в порядке его списка. */
export function divisionClubs(world: World, division: Division): Club[] {
  const byId = new Map(world.clubs.map((club) => [club.id, club]));
  return division.clubIds.map((id) => {
    const club = byId.get(id);
    if (club === undefined) {
      throw new Error(`Дивизион ${division.id} ссылается на неизвестный клуб ${id}`);
    }
    return club;
  });
}
