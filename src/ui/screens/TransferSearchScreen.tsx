/**
 * «Поиск игроков» как в FC: фильтры — сетка карточек «◄ значение ►», внизу
 * счётчик подходящих и Y «Найти». Условия живут в `state/search.ts`: их же
 * видят карточка раздела и результаты.
 */
import { useMemo } from 'react';
import type { Position } from '@core/index';
import { nationIds, POSITIONS, scoutedSearch, windowAt } from '@core/index';
import { Flag } from '../components/Identity.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { nationFlags } from '../flag.ts';
import { money, positionLabel, windowLabel } from '../format.ts';
import { dataName, t as tr, useI18n } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import type { SearchState } from '../state/search.ts';
import { freeAgentsFor, marketFilter, resetSearch, SEARCH_STATUSES, setSearch, useSearch } from '../state/search.ts';

/** Возраст парами «от–до»: как готовые диапазоны фильтра FC. */
const AGES: readonly (readonly [number | undefined, number | undefined])[] = [
  [undefined, undefined],
  [undefined, 21],
  [undefined, 23],
  [18, 26],
  [undefined, 28],
  [24, 31],
  [30, undefined],
];
const OVERALLS: readonly (number | undefined)[] = [undefined, 50, 60, 65, 70, 75, 80, 85];
/** Цена: «по бюджету» — фильтр ядра `affordable`, дальше — пределы запроса. */
const PRICES: readonly ('any' | 'budget' | number)[] = ['any', 'budget', 1_000_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000];

function cycle<T>(list: readonly T[], index: number, step: number): T {
  return list[(Math.max(index, 0) + step + list.length) % list.length] as T;
}

/** Карточка фильтра: заголовок, крупный знак, значение со стрелками. */
function FilterCard({
  label,
  glyph,
  value,
  active,
  onStep,
}: {
  readonly label: string;
  readonly glyph: React.ReactNode;
  readonly value: string;
  readonly active: boolean;
  readonly onStep: (step: number) => void;
}): React.JSX.Element {
  const { t } = useI18n();
  return (
    <div className="flt panel" data-active={active ? '' : undefined}>
      <span className="flt__title">{label}</span>
      <span className="flt__glyph" aria-hidden="true">
        {glyph}
      </span>
      <span className="vrow__control flt__control">
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.prevValue', { label })}
          onClick={() => onStep(-1)}
        >
          ◄
        </button>
        <button
          type="button"
          className="flt__value"
          data-stepper=""
          aria-label={t('shell.valueOf', { label })}
          onClick={() => onStep(1)}
        >
          {value}
        </button>
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.nextValue', { label })}
          onClick={() => onStep(1)}
        >
          ►
        </button>
      </span>
    </div>
  );
}

/** Возраст коротко для знака карточки и сводки результатов. */
function ageShort(search: SearchState): string | undefined {
  const { minAge, maxAge } = search;
  return minAge === undefined && maxAge === undefined
    ? undefined
    : minAge === undefined
      ? tr('market.age.upToShort', { age: maxAge ?? 0 })
      : maxAge === undefined
        ? tr('market.age.fromShort', { age: minAge })
        : tr('market.age.range', { from: minAge, to: maxAge });
}

function ageLong(search: SearchState): string {
  const { minAge, maxAge } = search;
  return minAge === undefined && maxAge === undefined
    ? tr('market.any')
    : minAge === undefined
      ? tr('market.age.upTo', { count: maxAge ?? 0 })
      : maxAge === undefined
        ? tr('market.age.from', { count: minAge })
        : tr('market.age.between', { from: minAge, count: maxAge });
}

/** Сводка активных фильтров для шапки результатов: «ЦЗ · 18–26 · 75+ · до 40 млн €». */
export function filterSummary(search: SearchState): string[] {
  const age = ageShort(search);
  return [
    ...(search.status === 'willing' ? [] : [tr(`market.status.${search.status}`)]),
    ...(search.position === undefined ? [] : [positionLabel(search.position)]),
    ...(age === undefined ? [] : [age]),
    ...(search.minOverall === undefined ? [] : [tr('market.overallSummary', { value: search.minOverall })]),
    ...(search.affordable ? [tr('market.withinBudget')] : []),
    ...(search.maxPrice === undefined ? [] : [tr('market.priceSummary', { amount: money(search.maxPrice) })]),
    ...(search.name === '' ? [] : [tr('market.nameSummary', { name: search.name })]),
  ];
}

/** Подсчёт подходящих: рынок ядра или пул свободных агентов. */
export function searchCount(game: GameApi, search: SearchState): number {
  return search.status === 'free'
    ? freeAgentsFor(game.season, search).length
    : scoutedSearch(game.season, marketFilter(search)).filter((entry) =>
        search.name === '' ? true : entry.player.name.toLowerCase().includes(search.name.toLowerCase()),
      ).length;
}

export function TransferSearchScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t, locale } = useI18n();
  const search = useSearch();
  const { season, dataset } = game;
  const club = season.world.clubs.find((item) => item.id === game.clubId);
  // Язык — в зависимостях: названия наций встроенного мира переводятся.
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world, locale]);
  const nations = useMemo(() => nationIds(dataset), [dataset]);
  const countries = season.world.countries;
  const count = searchCount(game, search);
  const find = () => game.openScreen('results');

  useScreenActions([
    padAction('Y', 'search:find', t('market.find'), find),
    padAction('X', 'search:reset', t('market.reset'), resetSearch),
  ]);

  const positions: readonly (Position | undefined)[] = [undefined, ...POSITIONS];
  const ageIndex = AGES.findIndex(([min, max]) => min === search.minAge && max === search.maxAge);
  const price = search.affordable ? 'budget' : (search.maxPrice ?? 'any');
  const nationList: readonly (string | undefined)[] = [undefined, ...nations];
  const countryList: readonly (string | undefined)[] = [undefined, ...countries.map((one) => one.id)];
  const country = countries.find((one) => one.id === search.countryId);
  return (
    <div className="market">
      <ScreenHeader
        screen="search"
        onSection={() => game.openScreen('transfers')}
        right={
          club === undefined ? undefined : (
            <span className="mut">
              {t('market.budgetLine', {
                transfer: money(club.budget.transfer),
                wage: money(club.budget.wage),
              })}
            </span>
          )
        }
      />
      <section className="flts" aria-label={t('market.filters')}>
        <div className="flt panel" data-active={search.name === '' ? undefined : ''}>
          <span className="flt__title">{t('market.filter.name')}</span>
          <span className="flt__glyph" aria-hidden="true">
            Aa
          </span>
          <input
            className="flt__input"
            type="search"
            value={search.name}
            placeholder={t('market.any')}
            aria-label={t('market.filter.name')}
            onChange={(event) => setSearch({ name: event.target.value })}
          />
        </div>
        <FilterCard
          label={t('market.filter.position')}
          glyph={search.position === undefined ? '—' : positionLabel(search.position)}
          value={search.position === undefined ? t('market.anyFemale') : t(`market.position.${search.position}`)}
          active={search.position !== undefined}
          onStep={(step) => setSearch({ position: cycle(positions, positions.indexOf(search.position), step) })}
        />
        <FilterCard
          label={t('market.filter.age')}
          glyph={ageShort(search) ?? '—'}
          value={ageLong(search)}
          active={search.minAge !== undefined || search.maxAge !== undefined}
          onStep={(step) => {
            const [min, max] = cycle(AGES, ageIndex, step);
            setSearch({ minAge: min, maxAge: max });
          }}
        />
        <FilterCard
          label={t('market.filter.overall')}
          glyph={search.minOverall === undefined ? '—' : t('market.overallShort', { value: search.minOverall })}
          value={search.minOverall === undefined ? t('market.anyFemale') : t('market.overallFrom', { value: search.minOverall })}
          active={search.minOverall !== undefined}
          onStep={(step) => setSearch({ minOverall: cycle(OVERALLS, OVERALLS.indexOf(search.minOverall), step) })}
        />
        <FilterCard
          label={t('market.filter.nation')}
          glyph={search.nationality === undefined ? '⚑' : <Flag nationality={search.nationality} size={40} />}
          value={search.nationality === undefined ? t('market.anyFemale') : (flags.get(search.nationality)?.name ?? search.nationality)}
          active={search.nationality !== undefined}
          onStep={(step) => setSearch({ nationality: cycle(nationList, nationList.indexOf(search.nationality), step) })}
        />
        <FilterCard
          label={t('market.filter.country')}
          glyph="◆"
          value={country === undefined ? t('market.anyFemale') : dataName('country', country.id, country.name)}
          active={country !== undefined}
          onStep={(step) => setSearch({ countryId: cycle(countryList, countryList.indexOf(search.countryId), step) })}
        />
        <FilterCard
          label={t('market.filter.price')}
          glyph="€"
          value={price === 'any' ? t('market.anyFemale') : price === 'budget' ? t('market.withinBudget') : money(price)}
          active={price !== 'any'}
          onStep={(step) => {
            const next = cycle(PRICES, PRICES.indexOf(price), step);
            setSearch({
              affordable: next === 'budget',
              maxPrice: typeof next === 'number' ? next : undefined,
            });
          }}
        />
        <FilterCard
          label={t('market.filter.status')}
          glyph="⇄"
          value={t(`market.status.${search.status}`)}
          active={search.status !== 'willing'}
          onStep={(step) => setSearch({ status: cycle(SEARCH_STATUSES, SEARCH_STATUSES.indexOf(search.status), step) })}
        />
      </section>
      <div className="market__bar">
        <span>
          {t('market.found')} <b data-testid="search-count">{count}</b>
          <span className="mut"> · {windowLabel(windowAt(season.date))}</span>
        </span>
        <span className="pills">
          <Pill pad="X" alt onClick={resetSearch}>
            {t('market.reset')}
          </Pill>
          <Pill pad="Y" primary onClick={find}>
            {t('market.find')}
          </Pill>
        </span>
      </div>
    </div>
  );
}
