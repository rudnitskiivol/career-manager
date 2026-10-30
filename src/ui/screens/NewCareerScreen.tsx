/**
 * Создание карьеры: тренер и клуб. Клубы идут по убыванию репутации, у каждого
 * видно задачу совета и её сложность — выбор клуба и есть выбор сложности.
 */
import { useState } from 'react';
import type { Club, ManagerAvatar, ManagerNationality, ManagerStyle } from '@core/index';
import {
  clubsByReputation,
  DEFAULT_MANAGER,
  MANAGER_AGE_MAX,
  MANAGER_AGE_MIN,
  MANAGER_AVATARS,
  MANAGER_NAME_MAX,
  MANAGER_NATIONALITIES,
  MANAGER_STYLES,
  targetPlace,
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
import { ClubName } from '../components/Crest.tsx';

export function NewCareerScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const clubs = game.season.league.clubs;
  const [name, setName] = useState('');
  const [nationality, setNationality] = useState<ManagerNationality>(DEFAULT_MANAGER.nationality);
  const [avatar, setAvatar] = useState<ManagerAvatar>(DEFAULT_MANAGER.avatar);
  const [age, setAge] = useState(DEFAULT_MANAGER.age);
  const [style, setStyle] = useState<ManagerStyle>(DEFAULT_MANAGER.style);
  const [clubId, setClubId] = useState(clubsByReputation(clubs)[0]?.id ?? '');

  const columns: readonly Column<Club>[] = [
    { key: 'name', title: 'Клуб', text: true, render: (club) => <ClubName club={club} /> },
    { key: 'reputation', title: 'Репутация', render: (club) => club.reputation },
    {
      key: 'objective',
      title: 'Задача совета',
      text: true,
      render: (club) => objectiveText(targetPlace(clubs, club.id), clubs.length),
    },
    {
      key: 'difficulty',
      title: 'Сложность',
      text: true,
      render: (club) => {
        const difficulty = objectiveDifficulty(targetPlace(clubs, club.id), clubs.length);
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

      <Section title="Клуб">
        <DataTable
          caption="Клубы лиги"
          columns={columns}
          items={clubsByReputation(clubs)}
          rowKey={(club) => club.id}
          highlight={(club) => club.id === clubId}
        />
      </Section>
    </>
  );
}
