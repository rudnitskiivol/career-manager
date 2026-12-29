/** Помощники тестов сейва: понижение формы сейва для проверки миграций. */

/**
 * Сейв текущей версии в форме версии 17: кубок страны и кубок лиги — отдельные
 * поля, без страны.
 */
export function toV17(root: unknown): void {
  toV18(root);
  const season = (root as { game: { season: Record<string, unknown> } }).game.season;
  const [cup, leagueCup] = (season.cups as Record<string, unknown>[]).map((one) => {
    const old = { ...one };
    delete old.countryId;
    return old;
  });
  season.cup = cup;
  if (leagueCup !== undefined) {
    season.leagueCup = leagueCup;
  }
  delete season.cups;
}

/** Сейв текущей версии в форме версии 18: у игроков нет национальности. */
export function toV18(root: unknown): void {
  toV19(root);
  const world = (root as { game: { season: { world: { clubs: { squad: Record<string, unknown>[] }[] } } } }).game.season
    .world;
  for (const club of world.clubs) {
    for (const player of club.squad) {
      delete player.nationality;
    }
  }
}

/** Сейв текущей версии в форме версии 19: у игроков нет черт. */
export function toV19(root: unknown): void {
  toV20(root);
  const world = (root as { game: { season: { world: { clubs: { squad: Record<string, unknown>[] }[] } } } }).game.season
    .world;
  for (const club of world.clubs) {
    for (const player of club.squad) {
      delete player.traits;
    }
  }
}

/** Сейв текущей версии в форме версии 20: у игроков нет номеров. */
export function toV20(root: unknown): void {
  toV21(root);
  const world = (root as { game: { season: { world: { clubs: { squad: Record<string, unknown>[] }[] } } } }).game.season
    .world;
  for (const club of world.clubs) {
    for (const player of club.squad) {
      delete player.number;
    }
  }
}

/** Сейв текущей версии в форме версии 21: академии нет. */
export function toV21(root: unknown): void {
  toV22(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.academy;
}

/** Сейв текущей версии в форме версии 22: шортлиста нет. */
export function toV22(root: unknown): void {
  toV23(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.shortlist;
}

/** Сейв текущей версии в форме версии 23: переговоров нет. */
export function toV23(root: unknown): void {
  toV24(root);
  delete (root as { game: { season: { transfer: Record<string, unknown> } } }).game.season.transfer.talks;
}

/** Сейв текущей версии в форме версии 24: скаутской сети нет. */
export function toV24(root: unknown): void {
  toV25(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.scouting;
}

/** Сейв текущей версии в форме версии 25: планов развития нет. */
export function toV25(root: unknown): void {
  toV28(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.development;
}

/** Сейв текущей версии в форме версии 28: продлений и предконтрактов нет. */
export function toV28(root: unknown): void {
  toV29(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.contracts;
}

/** Сейв текущей версии в форме версии 29: свободных агентов нет. */
export function toV29(root: unknown): void {
  toV30(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.freeAgents;
}

/** Сейв текущей версии в форме версии 30: журнала денег нет. */
export function toV30(root: unknown): void {
  toV32(root);
  delete (root as { game: { season: Record<string, unknown> } }).game.season.finance;
}

/** Сейв текущей версии в форме версии 32: закрытых для предложений игроков нет. */
export function toV32(root: unknown): void {
  toV36(root);
  delete (root as { game: { season: { transfer: Record<string, unknown> } } }).game.season.transfer.blocked;
}

/** Сейв текущей версии в форме версии 36: списков на продажу и в аренду нет. */
export function toV36(root: unknown): void {
  const { transfer } = (root as { game: { season: { transfer: Record<string, unknown> } } }).game.season;
  delete transfer.saleList;
  delete transfer.loanList;
}
