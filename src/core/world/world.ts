/**
 * Мир карьеры: страны → дивизионы → ссылки на клубы из общего списка.
 * Здесь только навигация по структуре; правила сезона живут в season/.
 */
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
  const found = world.countries.find((country) =>
    country.divisions.some((division) => division.clubIds.includes(clubId)),
  );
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
    throw new Error('Мир: каждый клуб должен играть ровно в одном дивизионе');
  }
  const countryIds = world.countries.map((country) => country.id);
  if (countryIds.length === 0 || new Set(countryIds).size !== countryIds.length) {
    throw new Error('Мир: нужна хотя бы одна страна, id стран не повторяются');
  }
  const divisionIds = allDivisions(world).map((division) => division.id);
  if (new Set(divisionIds).size !== divisionIds.length) {
    throw new Error('Мир: id дивизионов не повторяются во всём мире');
  }
  for (const country of world.countries) {
    const divisions = country.divisions;
    divisions.forEach((division, index) => {
      const where = `${country.name}, ${division.name}`;
      if (division.tier !== index + 1) {
        throw new Error(`Мир: ${where} — уровни дивизионов должны идти подряд с 1`);
      }
      const size = division.clubIds.length;
      if (size < 2 || size % 2 !== 0) {
        throw new Error(`Мир: ${where} — нужно чётное число клубов, не меньше 2`);
      }
      const upper = divisions[index - 1];
      const lower = divisions[index + 1];
      const goingUp = division.promote + (division.playoff ? 1 : 0);
      if (upper === undefined && goingUp > 0) {
        throw new Error(`Мир: ${where} — из высшего дивизиона некуда подниматься`);
      }
      if (lower === undefined && division.relegate > 0) {
        throw new Error(`Мир: ${where} — из низшего дивизиона некуда вылетать`);
      }
      if (lower !== undefined && division.relegate !== lower.promote + (lower.playoff ? 1 : 0)) {
        throw new Error(
          `Мир: ${where} — вылетают ${division.relegate}, а из дивизиона ниже поднимаются ${lower.promote + (lower.playoff ? 1 : 0)}`,
        );
      }
      const used = division.promote + (division.playoff ? PLAYOFF_PLACES : 0) + division.relegate;
      if (used > size) {
        throw new Error(`Мир: ${where} — мест повышения, плей-офф и вылета больше, чем клубов`);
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
