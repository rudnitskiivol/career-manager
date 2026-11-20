/**
 * Создание карьеры: лига, тренер, страна, дивизион и клуб. Клубы дивизиона идут по
 * убыванию репутации, у каждого видно задачу совета и её сложность — выбор
 * клуба и есть выбор сложности.
 */
import { useRef, useState } from 'react';
import type { Club, ManagerAvatar, ManagerNationality, ManagerStyle } from '@core/index';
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
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Tile } from '../components/index.tsx';
import {
  avatarGlyph,
  avatarLabel,
  difficultyLabel,
  difficultyTone,
  managerStyleLabel,
  nationalityLabel,
  objectiveDifficulty,
  objectiveText,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { BUILTIN_DATASET } from '../state/game.ts';
import type { LeaguesApi } from '../state/leagues.ts';
import { ClubName } from '../components/Crest.tsx';
import { CountryTabs, DivisionTabs } from '../components/DivisionTabs.tsx';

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
  const world = game.season.world;
  const clubs = world.clubs;
  const divisions = allDivisions(world);
  // Клубы по дивизионам сверху вниз, внутри дивизиона — по репутации.
  const ordered = divisions.flatMap((division) => clubsByReputation(divisionClubs(world, division)));
  const sizeOf = (clubId: string) => divisionOf(world, clubId).clubIds.length;
  const leagueId = game.dataset.id;
  const fileInput = useRef<HTMLInputElement>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [nationality, setNationality] = useState<ManagerNationality>(DEFAULT_MANAGER.nationality);
  const [avatar, setAvatar] = useState<ManagerAvatar>(DEFAULT_MANAGER.avatar);
  const [age, setAge] = useState(DEFAULT_MANAGER.age);
  const [style, setStyle] = useState<ManagerStyle>(DEFAULT_MANAGER.style);
  const [chosenClub, setClubId] = useState(ordered[0]?.id ?? '');
  // После смены лиги прежний выбор указывает в пустоту: берётся сильнейший клуб высшего дивизиона.
  const clubId = clubs.some((club) => club.id === chosenClub) ? chosenClub : (ordered[0]?.id ?? '');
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
  const chooseCountry = (id: string) => {
    setCountryId(id);
    setDivisionId(undefined);
  };
  const shownClubs = shownDivision === undefined ? [] : clubsByReputation(divisionClubs(world, shownDivision));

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

  const leagueRows: readonly LeagueRow[] = [
    {
      id: BUILTIN_DATASET.id,
      name: BUILTIN_DATASET.name,
      clubCount: BUILTIN_DATASET.clubs.length,
      builtin: true,
    },
    ...leagues.packs.map((pack) => ({ ...pack, builtin: false })),
  ];

  const leagueColumns: readonly Column<LeagueRow>[] = [
    { key: 'name', title: 'Лига', text: true, render: (row) => row.name },
    { key: 'clubs', title: 'Клубов', render: (row) => row.clubCount },
    {
      key: 'source',
      title: 'Источник',
      text: true,
      render: (row) => <Badge>{row.builtin ? 'Встроенная' : 'Пакет'}</Badge>,
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (row) => (
        <span className="screen-header__actions">
          <Button
            onClick={() => (row.builtin ? chooseBuiltin() : choosePack(row.id))}
            disabled={row.id === leagueId}
          >
            {row.id === leagueId ? 'Выбрана' : 'Выбрать'}
          </Button>
          {!row.builtin &&
            (confirmRemove === row.id ? (
              <>
                <Button variant="primary" onClick={() => remove(row.id)}>
                  Точно удалить
                </Button>
                <Button onClick={() => setConfirmRemove(undefined)}>Отмена</Button>
              </>
            ) : (
              <Button onClick={() => setConfirmRemove(row.id)}>Удалить</Button>
            ))}
        </span>
      ),
    },
  ];

  const columns: readonly Column<Club>[] = [
    { key: 'name', title: 'Клуб', text: true, render: (club) => <ClubName club={club} /> },
    { key: 'reputation', title: 'Репутация', render: (club) => club.reputation },
    {
      key: 'objective',
      title: 'Задача совета',
      text: true,
      render: (club) => objectiveText(divisionTarget(world, club.id), divisionOf(world, club.id)),
    },
    {
      key: 'difficulty',
      title: 'Сложность',
      text: true,
      render: (club) => {
        const difficulty = objectiveDifficulty(divisionTarget(world, club.id), sizeOf(club.id));
        return <Badge tone={difficultyTone(difficulty)}>{difficultyLabel(difficulty)}</Badge>;
      },
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (club) => (
        <Button onClick={() => setClubId(club.id)} disabled={club.id === clubId}>
          {club.id === clubId ? 'Выбран' : 'Выбрать'}
        </Button>
      ),
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Новая карьера"
        note="Стиль задаёт стартовую формацию и акцент тренировок, его можно сменить по ходу карьеры"
        actions={
          <>
            <Button
              variant="primary"
              onClick={() => game.beginCareer({ name, nationality, avatar, age, style }, clubId)}
              disabled={clubId === ''}
            >
              Начать карьеру
            </Button>
            <Button onClick={game.openMenu}>Назад</Button>
          </>
        }
      />

      <div className="grid">
        <Tile title="Тренер">
          <label className="field">
            <span className="field__label">Имя</span>
            <input
              className="field__control"
              type="text"
              maxLength={MANAGER_NAME_MAX}
              value={name}
              placeholder={DEFAULT_MANAGER.name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field__label">Возраст</span>
            <input
              className="field__control"
              type="number"
              min={MANAGER_AGE_MIN}
              max={MANAGER_AGE_MAX}
              value={age}
              onChange={(event) => setAge(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span className="field__label">Национальность</span>
            <select
              className="field__control"
              value={nationality}
              onChange={(event) => setNationality(event.target.value as ManagerNationality)}
            >
              {MANAGER_NATIONALITIES.map((code) => (
                <option key={code} value={code}>
                  {nationalityLabel(code)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{`Аватар ${avatarGlyph(avatar)}`}</span>
            <select
              className="field__control"
              value={avatar}
              onChange={(event) => setAvatar(event.target.value as ManagerAvatar)}
            >
              {MANAGER_AVATARS.map((code) => (
                <option key={code} value={code}>
                  {avatarLabel(code)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Стиль</span>
            <select
              className="field__control"
              value={style}
              onChange={(event) => setStyle(event.target.value as ManagerStyle)}
            >
              {MANAGER_STYLES.map((code) => (
                <option key={code} value={code}>
                  {managerStyleLabel(code)}
                </option>
              ))}
            </select>
          </label>
        </Tile>
      </div>

      <Section title="Лига">
        <p className="screen-header__note" data-testid="league-note">
          {leagues.note === ''
            ? 'Своя лига загружается zip-пакетом: league.json, необязательные папки squads/, logos/ и photos/'
            : leagues.note}
        </p>
        <span className="screen-header__actions">
          <Button onClick={() => fileInput.current?.click()}>Загрузить лигу (.zip)</Button>
        </span>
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
        <DataTable
          caption="Лиги"
          columns={leagueColumns}
          items={leagueRows}
          rowKey={(row) => row.id}
          highlight={(row) => row.id === leagueId}
        />
      </Section>

      <Section title="Клуб">
        <p className="screen-header__note" data-testid="club-note">
          {`Ваш клуб: ${clubs.find((club) => club.id === clubId)?.name ?? '—'} · ${clubId === '' ? '' : divisionOf(world, clubId).name}${
            world.countries.length > 1 && clubCountry !== undefined ? ` · ${clubCountry.name}` : ''
          }`}
        </p>
        <CountryTabs countries={world.countries} value={shownCountry?.id ?? ''} onChange={chooseCountry} />
        <DivisionTabs
          divisions={countryDivisions}
          value={shownDivision?.id ?? ''}
          onChange={setDivisionId}
        />
        <DataTable
          caption="Клубы лиги"
          columns={columns}
          items={shownClubs}
          rowKey={(club) => club.id}
          highlight={(club) => club.id === clubId}
        />
      </Section>
    </>
  );
}
