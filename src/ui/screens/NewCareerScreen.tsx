/**
 * Новая карьера в два шага, как в FC: «Клуб» — страны и дивизионы слева,
 * эмблемы клубов сеткой, справа карточка выбранного клуба с задачей совета и
 * сложностью; «Тренер» — строки «название — ◄ значение ►» и «Начать карьеру».
 * Клубы дивизиона идут по убыванию репутации: выбор клуба и есть выбор сложности.
 */
import { useMemo, useRef, useState } from 'react';
import type { Club, Division, ManagerAvatar, ManagerNationality, ManagerStyle } from '@core/index';
import {
  allDivisions,
  clubsByReputation,
  countryOf,
  DEFAULT_MANAGER,
  divisionClubs,
  divisionOf,
  divisionTarget,
  MANAGER_AGE_MAX,
  MANAGER_AGE_MIN,
  MANAGER_AVATARS,
  MANAGER_NAME_MAX,
  MANAGER_NATIONALITIES,
  MANAGER_STYLES,
} from '@core/index';
import { Crest } from '../components/Crest.tsx';
import { ChoiceTabs } from '../components/DivisionTabs.tsx';
import { Pill, ScreenHeader, ValueRow } from '../components/Shell.tsx';
import { clubLines, halfStars, Stars } from '../components/Stars.tsx';
import {
  avatarGlyph,
  avatarLabel,
  difficultyLabel,
  managerName,
  managerStyleLabel,
  money,
  nationalityLabel,
  objectiveDifficulty,
  objectiveText,
} from '../format.ts';
import { dataName, t, useI18n } from '../i18n/index.ts';
import type { Locale } from '../i18n/locales.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { BUILTIN_DATASET } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import type { LeaguesApi } from '../state/leagues.ts';

type Step = 'club' | 'manager';

/** Гражданство тренера по умолчанию — страна языка игры. Коды языка и страны разные: `ar` — арабский, но Аргентина. */
const HOME_NATIONALITY: Partial<Record<Locale, ManagerNationality>> = {
  ru: 'ru',
  de: 'de',
  es: 'es',
  it: 'it',
  fr: 'fr',
  nl: 'nl',
  'pt-PT': 'pt',
  'pt-BR': 'br',
};

function divisionNameOf(division: { readonly id: string; readonly name: string }): string {
  return dataName('division', division.id, division.name);
}

/** Следующее значение списка по кругу: стрелки строки идут в обе стороны. */
function cycle<T>(list: readonly T[], value: T, step: number): T {
  const index = list.indexOf(value);
  return list[(index + step + list.length) % list.length] as T;
}

interface LeagueRow {
  readonly id: string;
  readonly name: string;
  readonly clubCount: number;
  readonly builtin: boolean;
}

export interface NewCareerScreenProps {
  readonly game: GameApi;
  readonly leagues: LeaguesApi;
}

export function NewCareerScreen({ game, leagues }: NewCareerScreenProps): React.JSX.Element {
  const { locale } = useI18n();
  const world = game.season.world;
  const clubs = world.clubs;
  const divisions = allDivisions(world);
  // Клубы по дивизионам сверху вниз, внутри дивизиона — по репутации.
  const ordered = divisions.flatMap((division) => clubsByReputation(divisionClubs(world, division)));
  const leagueId = game.dataset.id;
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('club');
  const [confirmRemove, setConfirmRemove] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [nationality, setNationality] = useState<ManagerNationality>(HOME_NATIONALITY[locale] ?? 'en');
  const [avatar, setAvatar] = useState<ManagerAvatar>(DEFAULT_MANAGER.avatar);
  const [age, setAge] = useState(DEFAULT_MANAGER.age);
  const [style, setStyle] = useState<ManagerStyle>(DEFAULT_MANAGER.style);
  const [chosenClub, setClubId] = useState(ordered[0]?.id ?? '');
  // После смены лиги прежний выбор указывает в пустоту: берётся сильнейший клуб высшего дивизиона.
  const clubId = clubs.some((club) => club.id === chosenClub) ? chosenClub : (ordered[0]?.id ?? '');
  const club = clubs.find((one) => one.id === clubId);
  const [chosenCountry, setCountryId] = useState<string | undefined>(undefined);
  const [chosenDivision, setDivisionId] = useState<string | undefined>(undefined);
  // Пока страна и дивизион не выбраны вручную, показываются страна и дивизион
  // выбранного клуба; в другой стране — её высший дивизион.
  const clubCountry = clubId === '' ? world.countries[0] : countryOf(world, clubId);
  const shownCountry = world.countries.find((country) => country.id === chosenCountry) ?? clubCountry;
  const countryDivisions = shownCountry?.divisions ?? divisions;
  const shownDivision =
    countryDivisions.find((division) => division.id === chosenDivision) ??
    (clubId !== '' && shownCountry === clubCountry ? divisionOf(world, clubId) : countryDivisions[0]);
  // Справа всегда клуб из показанного списка: выбор страны или дивизиона берёт его сильнейший клуб.
  const chooseDivision = (division: Division | undefined) => {
    setDivisionId(division?.id);
    if (division !== undefined && !division.clubIds.includes(clubId)) {
      setClubId(clubsByReputation(divisionClubs(world, division))[0]?.id ?? clubId);
    }
  };
  const chooseCountry = (id: string) => {
    setCountryId(id);
    const country = world.countries.find((one) => one.id === id);
    if (country !== undefined && country !== clubCountry) {
      chooseDivision(country.divisions[0]);
    } else {
      setDivisionId(undefined);
    }
  };
  const shownClubs = shownDivision === undefined ? [] : clubsByReputation(divisionClubs(world, shownDivision));

  // Звёзды — по силе основы среди всех клубов мира.
  const lines = useMemo(() => new Map(clubs.map((one) => [one.id, clubLines(one)])), [clubs]);
  const overalls = [...lines.values()].map((line) => line.overall);
  const low = Math.min(...overalls);
  const high = Math.max(...overalls);
  const starsOf = (one: Club) => halfStars(lines.get(one.id)?.overall ?? low, low, high);

  const chooseBuiltin = () => game.chooseLeague(BUILTIN_DATASET);
  const choosePack = (id: string) => {
    void leagues.open(id).then((dataset) => {
      if (dataset !== undefined) {
        game.chooseLeague(dataset);
      }
    });
  };
  const upload = (file: File | undefined) => {
    if (file === undefined) {
      return;
    }
    void leagues.importFile(file).then((dataset) => {
      if (dataset !== undefined) {
        game.chooseLeague(dataset);
      }
    });
  };
  const remove = (id: string) => {
    setConfirmRemove(undefined);
    if (id === leagueId) {
      chooseBuiltin();
    }
    leagues.remove(id);
  };
  const begin = () => clubId !== '' && game.beginCareer({ name, nationality, avatar, age, style }, clubId);
  const back = () => (step === 'manager' ? setStep('club') : game.openMenu());

  useScreenActions([
    padAction('B', 'new:back', t('newCareer.back'), back),
    ...(step === 'club'
      ? [padAction('X', 'new:upload', t('newCareer.upload'), () => fileInput.current?.click())]
      : // Кнопка «Начать карьеру» уже на экране со значком Y: в полосе подсказок она не повторяется.
        [padAction('Y', 'new:start', t('newCareer.start'), begin, clubId !== '', false)]),
  ]);

  const leagueRows: readonly LeagueRow[] = [
    {
      id: BUILTIN_DATASET.id,
      name: dataName('world', BUILTIN_DATASET.id, BUILTIN_DATASET.name),
      clubCount: BUILTIN_DATASET.clubs.length,
      builtin: true,
    },
    ...leagues.packs.map((pack) => ({ ...pack, builtin: false })),
  ];

  const header = (
    <ScreenHeader
      section={t('menu.title')}
      title={t('newCareer.title')}
      tabs={[
        { id: 'club', label: t('newCareer.club') },
        { id: 'manager', label: t('newCareer.manager') },
      ]}
      tab={step}
      onTab={(id) => setStep(id as Step)}
      onSection={game.openMenu}
      right={<span className="mut">{t('newCareer.step', { step: step === 'club' ? 1 : 2 })}</span>}
    />
  );

  if (step === 'manager') {
    const shownName = name.trim() === '' ? managerName(DEFAULT_MANAGER.name) : name;
    return (
      <div className="newc">
        {header}
        <div className="newc__manager">
          <section className="panel newc__avatar" aria-label={t('newCareer.preview')}>
            <span className="newc__glyph" aria-hidden="true">
              {avatarGlyph(avatar)}
            </span>
            <span className="hx">{shownName}</span>
            <span className="mut">
              {nationalityLabel(nationality)} · {t('newCareer.years', { count: age })}
            </span>
            {club !== undefined && (
              <span className="newc__avatarClub">
                <Crest club={club} size={28} />
                <span>{club.name}</span>
              </span>
            )}
          </section>
          <section className="newc__rows" aria-label={t('newCareer.manager')}>
            <label className="vrow newc__name">
              <span className="vrow__label">{t('newCareer.name')}</span>
              <input
                className="newc__input"
                type="text"
                maxLength={MANAGER_NAME_MAX}
                value={name}
                placeholder={managerName(DEFAULT_MANAGER.name)}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <ValueRow
              label={t('newCareer.nationality')}
              value={nationalityLabel(nationality)}
              onPrev={() => setNationality(cycle(MANAGER_NATIONALITIES, nationality, -1))}
              onNext={() => setNationality(cycle(MANAGER_NATIONALITIES, nationality, 1))}
            />
            <ValueRow
              label={t('newCareer.age')}
              value={age}
              onPrev={() => setAge(age <= MANAGER_AGE_MIN ? MANAGER_AGE_MAX : age - 1)}
              onNext={() => setAge(age >= MANAGER_AGE_MAX ? MANAGER_AGE_MIN : age + 1)}
            />
            <ValueRow
              label={t('newCareer.avatarRow')}
              value={avatarLabel(avatar)}
              onPrev={() => setAvatar(cycle(MANAGER_AVATARS, avatar, -1))}
              onNext={() => setAvatar(cycle(MANAGER_AVATARS, avatar, 1))}
            />
            <ValueRow
              label={t('newCareer.style')}
              value={managerStyleLabel(style)}
              onPrev={() => setStyle(cycle(MANAGER_STYLES, style, -1))}
              onNext={() => setStyle(cycle(MANAGER_STYLES, style, 1))}
            />
            <div className="pills">
              <Pill pad="Y" primary onClick={begin} disabled={clubId === ''}>
                {t('newCareer.start')}
              </Pill>
            </div>
          </section>
          <aside className="panel newc__help">
            <span className="h">{t('newCareer.style')}</span>
            <p className="mut">{t('newCareer.note')}</p>
          </aside>
        </div>
      </div>
    );
  }

  const target = club === undefined ? undefined : divisionTarget(world, club.id);
  const clubDivision = club === undefined ? undefined : divisionOf(world, club.id);
  const clubLine = club === undefined ? undefined : lines.get(club.id);

  return (
    <div className="newc">
      {header}
      <div className="newc__club">
        <aside className="panel newc__leagues" aria-label={t('newCareer.world')}>
          <ChoiceTabs
            label={t('common.countries')}
            items={world.countries}
            value={shownCountry?.id ?? ''}
            onChange={chooseCountry}
            kind="country"
          />
          <div className="newc__divisions" role="group" aria-label={t('common.divisions')}>
            {countryDivisions.map((division) => (
              <button
                key={division.id}
                type="button"
                className="newc__division"
                aria-pressed={division.id === shownDivision?.id}
                onClick={() => chooseDivision(division)}
              >
                <span>{divisionNameOf(division)}</span>
                <span className="dim">
                  {shownCountry === undefined ? '' : `${dataName('country', shownCountry.id, shownCountry.name)} · `}
                  {t('newCareer.clubCount', { count: division.clubIds.length })}
                </span>
              </button>
            ))}
          </div>
          <div className="newc__packs">
            <span className="h">{t('newCareer.leagues')}</span>
            <table className="hub-table newc__packTable">
              <caption className="sr-only">{t('newCareer.leagues')}</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">{t('newCareer.league')}</th>
                  <th scope="col">{t('newCareer.clubs')}</th>
                </tr>
              </thead>
              <tbody>
                {leagueRows.map((row) => (
                  <tr key={row.id} data-selected={row.id === leagueId ? '' : undefined}>
                    <td>
                      <b>{row.name}</b>
                      <span className="dim newc__packKind">
                        {row.builtin ? t('newCareer.builtin') : t('newCareer.pack')}
                      </span>
                      {/* Действия под названием: в узкой колонке лиг отдельному столбцу места нет. */}
                      <span className="chip-actions">
                        <button
                          type="button"
                          className="chip"
                          onClick={() => (row.builtin ? chooseBuiltin() : choosePack(row.id))}
                          disabled={row.id === leagueId}
                        >
                          {row.id === leagueId ? t('newCareer.chosenLeague') : t('newCareer.choose')}
                        </button>
                        {!row.builtin &&
                          (confirmRemove === row.id ? (
                            <>
                              <button type="button" className="chip" data-tone="loss" onClick={() => remove(row.id)}>
                                {t('newCareer.confirmRemove')}
                              </button>
                              <button type="button" className="chip" onClick={() => setConfirmRemove(undefined)}>
                                {t('common.cancel')}
                              </button>
                            </>
                          ) : (
                            <button type="button" className="chip" onClick={() => setConfirmRemove(row.id)}>
                              {t('common.delete')}
                            </button>
                          ))}
                      </span>
                    </td>
                    <td className="dim">{row.clubCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="dim newc__note" data-testid="league-note" role="status">
              {leagues.note === '' ? t('newCareer.leagueNote') : leagues.note}
            </p>
            <Pill pad="X" alt onClick={() => fileInput.current?.click()}>
              {t('newCareer.upload')}
            </Pill>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              data-testid="league-file"
              onChange={(event) => {
                upload(event.target.files?.[0]);
                // Сброс значения: тот же файл можно загрузить ещё раз после правки.
                event.target.value = '';
              }}
            />
          </div>
        </aside>

        <section className="newc__grid" role="group" aria-label={t('newCareer.clubsCaption')}>
          {shownClubs.map((one) => (
            <button
              key={one.id}
              type="button"
              className="newc__crest"
              aria-pressed={one.id === clubId}
              aria-label={one.name}
              onClick={() => setClubId(one.id)}
            >
              <Crest club={one} size={56} />
              <span className="newc__crestName">{one.name}</span>
              <Stars halves={starsOf(one)} />
            </button>
          ))}
        </section>

        {club !== undefined && clubDivision !== undefined && target !== undefined && (
          <aside className="panel newc__card" aria-label={t('newCareer.chosen')}>
            <span className="newc__cardHead">
              <Crest club={club} size={72} />
              <span className="hx">{club.name}</span>
              <Stars halves={starsOf(club)} />
            </span>
            <span className="newc__lines">
              {(['att', 'mid', 'def'] as const).map((line) => (
                <span key={line}>
                  <span className="mut">{t(`newCareer.line.${line}`)}</span>
                  <b className="hx">{clubLine?.[line] ?? '—'}</b>
                </span>
              ))}
            </span>
            <span className="prow">
              <span className="mut">{t('newCareer.budget')}</span>
              <b>{money(club.budget.transfer)}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('newCareer.objective')}</span>
              <b>{objectiveText(target, clubDivision)}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('newCareer.difficulty')}</span>
              <b>{difficultyLabel(objectiveDifficulty(target, clubDivision.clubIds.length))}</b>
            </span>
            <p className="dim newc__note" data-testid="club-note">
              {t(
                world.countries.length > 1 && clubCountry !== undefined ? 'newCareer.yourClubCountry' : 'newCareer.yourClub',
                {
                  club: club.name,
                  division: divisionNameOf(clubDivision),
                  country: clubCountry === undefined ? '' : dataName('country', clubCountry.id, clubCountry.name),
                },
              )}
            </p>
            <Pill pad="A" primary onClick={() => setStep('manager')}>
              {t('newCareer.pickClub')}
            </Pill>
          </aside>
        )}
      </div>
    </div>
  );
}
