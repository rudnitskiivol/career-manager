/**
 * Сыгранность (docs/plan.md, итерация 29): насколько игрок вжился в нынешний
 * клуб, 0–1000 промилле. Новичок стартует по языку, растёт каждый день и за
 * минуты в матчах со скоростью своей адаптивности; пока не сыгрался, теряет
 * рейтинг в слоте. Адаптивность не хранится — она выводится из id игрока.
 */
import type { MatchReport } from '../match/minutes.ts';
import type { Club, ClubId, League, Player, PlayerId, World } from '../model/types.ts';
import { seedFromString } from '../random/rng.ts';

export const FULL_INTEGRATION = 1000;

/** Старт сыгранности по связи игрока с клубом. */
export const START_NATION = 600;
export const START_LANGUAGE = 450;
export const START_FAMILY = 300;
export const START_FOREIGN = 150;
/** Свой выпускник и вернувшийся из аренды: клуб он уже знает. */
export const START_HOMEGROWN = 800;

/** Наибольший штраф к рейтингу в слоте при нулевой сыгранности. */
export const MAX_INTEGRATION_PENALTY = 4;

/** Минут матча на промилле сыгранности. */
export const MINUTES_PER_POINT = 15;

/** Возраст, до которого игрок вживается чуть быстрее. */
export const YOUNG_AGE = 23;

/** Сыгранность игрока; отсутствие поля — полностью свой. */
export function integrationOf(player: Pick<Player, 'integration'>): number {
  return player.integration ?? FULL_INTEGRATION;
}

/** Штраф к рейтингу в слоте: −4 при нуле, 0 при полной сыгранности. */
export function integrationPenalty(player: Pick<Player, 'integration'>): number {
  return Math.trunc(((FULL_INTEGRATION - integrationOf(player)) * MAX_INTEGRATION_PENALTY) / FULL_INTEGRATION);
}

/**
 * Адаптивность 1–5 по хешу id игрока: 10/20/40/20/10%. Постоянна на всю
 * карьеру и не сдвигает PRNG.
 */
export function adaptability(playerId: PlayerId): number {
  const roll = seedFromString(`adapt:${playerId}`) % 100;
  if (roll < 10) return 1;
  if (roll < 30) return 2;
  if (roll < 70) return 3;
  return roll < 90 ? 4 : 5;
}

/** Нация клуба — нация его страны; клуб вне стран — undefined. */
export function clubNation(world: World, clubId: ClubId): string | undefined {
  const country = world.countries.find((one) =>
    one.divisions.some((division) => division.clubIds.includes(clubId)),
  );
  return country === undefined ? undefined : (country.nation ?? country.id);
}

function languageOf(world: World, nation: string): { language: string; family?: string } {
  const found = world.languages?.find((one) => one.nation === nation);
  return found === undefined
    ? { language: nation }
    : { language: found.language, ...(found.family === undefined ? {} : { family: found.family }) };
}

/** Связь нации игрока с клубом: своя нация, язык, родственный язык или чужой. */
export type Bond = 'nation' | 'language' | 'family' | 'foreign';

export function bondOf(world: World, nationality: string, clubId: ClubId): Bond {
  const home = clubNation(world, clubId);
  if (home === undefined || home === nationality) {
    return 'nation';
  }
  const own = languageOf(world, nationality);
  const club = languageOf(world, home);
  if (own.language === club.language) {
    return 'language';
  }
  return own.family !== undefined && own.family === club.family ? 'family' : 'foreign';
}

const START_BY_BOND: Readonly<Record<Bond, number>> = {
  nation: START_NATION,
  language: START_LANGUAGE,
  family: START_FAMILY,
  foreign: START_FOREIGN,
};

/**
 * Сыгранность игрока в момент прихода в клуб. В мире без стран (одна лига
 * в тестах) все свои — сыгранность не сбрасывается.
 */
export function startIntegration(league: League | World, player: Player, clubId: ClubId): number {
  if (!('countries' in league)) {
    return integrationOf(player);
  }
  return START_BY_BOND[bondOf(league, player.nationality, clubId)];
}

/** Есть ли в составе другой игрок, говорящий на языке этого: он ускоряет вживание. */
function hasSpeaker(world: World | undefined, squad: readonly Player[], player: Player): boolean {
  if (world === undefined) {
    return false;
  }
  const language = languageOf(world, player.nationality).language;
  return squad.some(
    (other) => other.id !== player.id && languageOf(world, other.nationality).language === language,
  );
}

/** Промилле сыгранности за день тренировок. */
export function dailyIntegration(player: Player, speaker: boolean): number {
  const base = 1 + 2 * adaptability(player.id) + (player.age <= YOUNG_AGE ? 1 : 0);
  return speaker ? Math.trunc((base * 3) / 2) : base;
}

/** Промилле сыгранности за минуты матча. */
export function matchIntegration(minutes: number, speaker: boolean): number {
  const base = Math.trunc(minutes / MINUTES_PER_POINT);
  return speaker ? Math.trunc((base * 3) / 2) : base;
}

function grownClub(world: World | undefined, club: Club, gain: (player: Player, speaker: boolean) => number): Club {
  if (club.squad.every((player) => integrationOf(player) >= FULL_INTEGRATION)) {
    return club;
  }
  let changed = false;
  const squad = club.squad.map((player) => {
    const current = integrationOf(player);
    if (current >= FULL_INTEGRATION) {
      return player;
    }
    const delta = gain(player, hasSpeaker(world, club.squad, player));
    if (delta <= 0) {
      return player;
    }
    changed = true;
    const next = Math.min(current + delta, FULL_INTEGRATION);
    if (next >= FULL_INTEGRATION) {
      // Полностью сыгранный — без поля: сейв не растёт от бывших новичков.
      const done = { ...player };
      delete (done as { integration?: unknown }).integration;
      return done;
    }
    return { ...player, integration: next };
  });
  return changed ? { ...club, squad } : club;
}

/** День тренировок: все несыгранные игроки всех клубов вживаются на шаг. */
export function integrationDay<T extends League>(league: T): T {
  const world = 'countries' in league ? (league as unknown as World) : undefined;
  return { ...league, clubs: league.clubs.map((club) => grownClub(world, club, dailyIntegration)) };
}

/** Сыгранность после матчей: минуты на поле ускоряют вживание. */
export function applyMatchIntegration<T extends League>(league: T, reports: readonly MatchReport[]): T {
  if (reports.length === 0) {
    return league;
  }
  const minutes = new Map<PlayerId, number>();
  for (const report of reports) {
    for (const row of report.players) {
      minutes.set(row.playerId, (minutes.get(row.playerId) ?? 0) + row.minutes);
    }
  }
  const world = 'countries' in league ? (league as unknown as World) : undefined;
  return {
    ...league,
    clubs: league.clubs.map((club) =>
      grownClub(world, club, (player, speaker) => matchIntegration(minutes.get(player.id) ?? 0, speaker)),
    ),
  };
}

/** Сыгранность стартового состава в процентах: средняя по одиннадцати. */
export function lineupIntegrationPct(lineup: readonly Player[]): number {
  if (lineup.length === 0) {
    return 100;
  }
  const total = lineup.reduce((sum, player) => sum + integrationOf(player), 0);
  return Math.trunc((total * 100) / (FULL_INTEGRATION * lineup.length));
}

/** Дней до полной сыгранности на одних тренировках: верхняя оценка для подсказки в переговорах. */
export function daysToIntegrate(player: Player, start: number, speaker = false): number {
  const daily = dailyIntegration(player, speaker);
  return Math.ceil((FULL_INTEGRATION - start) / daily);
}

/** Игрок с сыгранностью по правилу прихода в клуб. */
export function withStartIntegration(league: League | World, player: Player, clubId: ClubId): Player {
  const start = startIntegration(league, player, clubId);
  if (start >= FULL_INTEGRATION) {
    const done = { ...player };
    delete (done as { integration?: unknown }).integration;
    return done;
  }
  return { ...player, integration: start };
}
