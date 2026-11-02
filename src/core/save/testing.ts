/** Помощники тестов сейва: понижение формы сейва для проверки миграций. */

/**
 * Сейв текущей версии в форме версии 17: кубок страны и кубок лиги — отдельные
 * поля, без страны.
 */
export function toV17(root: unknown): void {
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
