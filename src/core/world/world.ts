/**
 * Мир карьеры: страны → дивизионы → ссылки на клубы из общего списка.
 * Здесь только навигация по структуре; правила сезона живут в season/.
 */
import { CodedError } from '../errors.ts';
import type { Club, ClubId, Country, Division, League, World } from '../model/types.ts';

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

/** Страна, в которой играет клуб. */
export function countryOf(world: World, clubId: ClubId): Country {
  const found = countryIndex(world).get(clubId);
  if (found === undefined) {
    throw new Error(`Клуб ${clubId} не играет ни в одной стране`);
  }
  return found;
}

/**
 * Клубы страны в порядке общего списка мира, а не дивизионов: от порядка
 * зависит жребий кубка, и у мира из одной страны он прежний.
 */
export function countryClubIds(world: World, country: Country): ClubId[] {
  const members = new Set(country.divisions.flatMap((division) => division.clubIds));
  return world.clubs.filter((club) => members.has(club.id)).map((club) => club.id);
}

/** Репутация страны: средняя репутация клубов её высшего дивизиона. */
export function countryReputation(world: World, country: Country): number {
  const top = country.divisions[0];
  if (top === undefined || top.clubIds.length === 0) {
    return 0;
  }
  const clubs = divisionClubs(world, top);
  return Math.trunc(clubs.reduce((sum, club) => sum + club.reputation, 0) / clubs.length);
}

// Вес клубов считается по миру один раз: мир неизменяем, а рынок спрашивает
// вес на каждой проверке перехода.
const prestigeCache = new WeakMap<World, ReadonlyMap<ClubId, number>>();

/**
 * Вес клуба для игроков и тренеров из других стран: репутация клуба плюс
 * половина разницы между репутацией его страны и средней по миру. В мире из
 * одной страны это просто репутация клуба.
 */
export function clubPrestige(world: World, clubId: ClubId): number {
  let weights = prestigeCache.get(world);
  if (weights === undefined) {
    const countries = world.countries.map((country) => ({ country, reputation: countryReputation(world, country) }));
    const average = Math.trunc(countries.reduce((sum, one) => sum + one.reputation, 0) / countries.length);
    const shift = new Map<ClubId, number>();
    for (const { country, reputation } of countries) {
      for (const division of country.divisions) {
        for (const id of division.clubIds) {
          shift.set(id, world.countries.length < 2 ? 0 : Math.trunc((reputation - average) / 2));
        }
      }
    }
    weights = new Map(world.clubs.map((club) => [club.id, club.reputation + (shift.get(club.id) ?? 0)]));
    prestigeCache.set(world, weights);
  }
  const weight = weights.get(clubId);
  if (weight === undefined) {
    throw new Error(`Клуб ${clubId} вне мира`);
  }
  return weight;
}

const countryCache = new WeakMap<readonly Country[], ReadonlyMap<ClubId, Country>>();

/** Страна клуба по кэшу на список стран: он меняется только в межсезонье. */
function countryIndex(world: World): ReadonlyMap<ClubId, Country> {
  let index = countryCache.get(world.countries);
  if (index === undefined) {
    index = new Map(
      world.countries.flatMap((country) =>
        country.divisions.flatMap((division) => division.clubIds.map((id) => [id, country] as const)),
      ),
    );
    countryCache.set(world.countries, index);
  }
  return index;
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

/** Клубы дивизиона, в котором играет клуб: соперники по таблице и задаче совета. */
export function peersOf(world: World, clubId: ClubId): Club[] {
  return divisionClubs(world, divisionOf(world, clubId));
}

/** Сколько мест сразу за прямым повышением разыгрывают ещё одну путёвку наверх. */
export const PLAYOFF_PLACES = 4;

/**
 * Пирамида должна сохранять размеры дивизионов: из верхнего вылетает ровно
 * столько, сколько поднимается из нижнего (с победителем плей-офф). Высший
 * дивизион не повышается, низший не вылетает. Ошибка — с понятным текстом.
 */
export function checkWorld(world: World): void {
  const known = new Set(world.clubs.map((club) => club.id));
  const placed = allDivisions(world).flatMap((division) => division.clubIds);
  if (new Set(placed).size !== placed.length || placed.length !== known.size || placed.some((id) => !known.has(id))) {
    throw new CodedError('world.club-division', {}, 'Мир: каждый клуб должен играть ровно в одном дивизионе');
  }
  const countryIds = world.countries.map((country) => country.id);
  if (countryIds.length === 0 || new Set(countryIds).size !== countryIds.length) {
    throw new CodedError('world.countries', {}, 'Мир: нужна хотя бы одна страна, id стран не повторяются');
  }
  const divisionIds = allDivisions(world).map((division) => division.id);
  if (new Set(divisionIds).size !== divisionIds.length) {
    throw new CodedError('world.division-ids', {}, 'Мир: id дивизионов не повторяются во всём мире');
  }
  for (const country of world.countries) {
    const divisions = country.divisions;
    divisions.forEach((division, index) => {
      const where = `${country.name}, ${division.name}`;
      const at = { country: country.name, division: division.name };
      if (division.tier !== index + 1) {
        throw new CodedError('world.tiers', at, `Мир: ${where} — уровни дивизионов должны идти подряд с 1`);
      }
      const size = division.clubIds.length;
      if (size < 2 || size % 2 !== 0) {
        throw new CodedError('world.even', at, `Мир: ${where} — нужно чётное число клубов, не меньше 2`);
      }
      const upper = divisions[index - 1];
      const lower = divisions[index + 1];
      const goingUp = division.promote + (division.playoff ? 1 : 0);
      if (upper === undefined && goingUp > 0) {
        throw new CodedError('world.top-promote', at, `Мир: ${where} — из высшего дивизиона некуда подниматься`);
      }
      if (lower === undefined && division.relegate > 0) {
        throw new CodedError('world.bottom-relegate', at, `Мир: ${where} — из низшего дивизиона некуда вылетать`);
      }
      if (lower !== undefined && division.relegate !== lower.promote + (lower.playoff ? 1 : 0)) {
        const promote = lower.promote + (lower.playoff ? 1 : 0);
        throw new CodedError(
          'world.balance',
          { ...at, relegate: division.relegate, promote },
          `Мир: ${where} — вылетают ${division.relegate}, а из дивизиона ниже поднимаются ${promote}`,
        );
      }
      const used = division.promote + (division.playoff ? PLAYOFF_PLACES : 0) + division.relegate;
      if (used > size) {
        throw new CodedError('world.places', at, `Мир: ${where} — мест повышения, плей-офф и вылета больше, чем клубов`);
      }
    });
  }
}

/** Пары соседних дивизионов страны: верхний и тот, что под ним. */
export function relegationPairs(world: World): { readonly upper: Division; readonly lower: Division }[] {
  return world.countries.flatMap((country) =>
    country.divisions.slice(1).map((lower, index) => ({
      upper: country.divisions[index] as Division,
      lower,
    })),
  );
}

/** Мир, где клубы `up` поднялись из `lower` в `upper`, а `down` — опустились. */
export function moveClubs(
  world: World,
  upperId: string,
  lowerId: string,
  up: readonly ClubId[],
  down: readonly ClubId[],
): World {
  return {
    ...world,
    countries: world.countries.map((country) => ({
      ...country,
      divisions: country.divisions.map((division) => {
        if (division.id === upperId) {
          return { ...division, clubIds: [...division.clubIds.filter((id) => !down.includes(id)), ...up] };
        }
        if (division.id === lowerId) {
          return { ...division, clubIds: [...down, ...division.clubIds.filter((id) => !up.includes(id))] };
        }
        return division;
      }),
    })),
  };
}
