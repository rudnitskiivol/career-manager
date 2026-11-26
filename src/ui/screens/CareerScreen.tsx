/** Совет: задача на сезон, доверие, финансы клуба, лента решений и предложения работы. */
import type { CareerEvent, Club, JobOffer, ManagerStyle } from '@core/index';
import {
  divisionOf,
  europeGoalMet,
  managedDivision,
  MANAGER_STYLES,
  seasonTable,
  tablePosition,
  TRUST_MAX,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Stat, Tile } from '../components/index.tsx';
import {
  avatarGlyph,
  careerEventLabel,
  managerStyleLabel,
  nationalityLabel,
  objectiveText,
  place,
  trustText,
  trustTone,
} from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { ClubName } from '../components/Crest.tsx';
import { FinanceSection } from '../components/FinanceSection.tsx';
import { GoalsSection } from '../components/GoalsSection.tsx';
import { clubEuroCup, euroNames, STAGE_LABELS } from '../europe.ts';

interface EventRow extends CareerEvent {
  readonly no: number;
}

export function CareerScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((item) => item.id === clubId) as Club;
  const career = season.career;
  const manager = career.manager;
  const table = seasonTable(season);
  const position = tablePosition(table, clubId);

  // Номер нужен ключом строки: событий одного вида за сезон бывает несколько.
  const events: readonly EventRow[] = career.events
    .map((event, index) => ({ ...event, no: index + 1 }))
    .reverse();

  const eventColumns: readonly Column<EventRow>[] = [
    { key: 'season', title: 'Сезон', render: (row) => row.seasonNo },
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (row) => <ClubName club={clubs.find((item) => item.id === row.clubId)} short />,
    },
    {
      key: 'kind',
      title: 'Решение',
      text: true,
      render: (row) => (
        <Badge tone={row.kind === 'fired' || row.kind === 'warned' ? 'loss' : 'neutral'}>
          {careerEventLabel(row.kind)}
        </Badge>
      ),
    },
    { key: 'trust', title: 'Доверие', render: (row) => row.trust },
  ];

  const offerColumns: readonly Column<JobOffer>[] = [
    {
      key: 'club',
      title: 'Клуб',
      text: true,
      render: (row) => <ClubName club={clubs.find((item) => item.id === row.clubId)} />,
    },
    {
      key: 'division',
      title: 'Дивизион',
      text: true,
      render: (row) => divisionOf(season.world, row.clubId).name,
    },
    {
      key: 'reputation',
      title: 'Репутация',
      render: (row) => clubs.find((item) => item.id === row.clubId)?.reputation ?? '—',
    },
    { key: 'season', title: 'Сезон', render: (row) => row.seasonNo },
    {
      key: 'target',
      title: 'Задача',
      text: true,
      render: (row) => objectiveText(row.targetPlace, divisionOf(season.world, row.clubId)),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (row) => (
        <span className="screen-header__actions">
          <Button variant="primary" onClick={() => game.takeJob(row.id)}>
            Принять
          </Button>
          <Button onClick={() => game.declineJob(row.id)}>Отказаться</Button>
        </span>
      ),
    },
  ];

  const objective = objectiveText(career.objective.targetPlace, managedDivision(season));
  const euroStage = career.objective.europeStage;
  const euroCup = clubEuroCup(season.europe, clubId);
  const euroGoal =
    euroStage === undefined || euroCup === undefined
      ? undefined
      : `${euroNames(game.dataset)[euroCup.kind]}: ${euroStage === 'playoff' ? 'выйти в плей-офф' : `дойти до стадии «${STAGE_LABELS[euroStage]}»`}`;
  const defaultNote = career.employed
    ? `Задача сезона: ${objective}`
    : 'Выберите клуб из предложений работы';

  return (
    <>
      <ScreenHeader
        title="Совет"
        note={
          career.employed
            ? `${club.name} · сезон ${season.seasonNo} · ${trustText(career.trust)}`
            : `${club.name} · тренер свободен: сезоны идут только после нового назначения`
        }
      />

      <p className="screen-header__note" data-testid="career-note">
        {game.careerNote === '' ? defaultNote : game.careerNote}
      </p>

      <div className="grid">
        <Tile title="Тренер">
          <Stat
            big
            label={`${avatarGlyph(manager.avatar)} ${nationalityLabel(manager.nationality)}`}
            value={manager.name}
          />
          <Stat label="Возраст" value={manager.age} />
          <Stat
            label="Стиль"
            value={
              <select
                className="field__control field__control--inline"
                aria-label="Стиль тренера"
                value={manager.style}
                onChange={(event) => game.changeStyle(event.target.value as ManagerStyle)}
              >
                {MANAGER_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {managerStyleLabel(style)}
                  </option>
                ))}
              </select>
            }
          />
        </Tile>

        <Tile title="Доверие совета">
          <Stat
            big
            label={`из ${TRUST_MAX}`}
            value={<Badge tone={trustTone(career.trust)}>{career.trust}</Badge>}
          />
          <Stat label="Состояние" value={career.employed ? 'в должности' : 'свободен'} />
          <Stat label="Репутация тренера" value={career.reputation} />
        </Tile>

        <Tile title="Задача">
          <Stat big label="Требуется" value={objective} />
          <Stat label="Сейчас" value={place(position, managedDivision(season).clubIds.length)} />
          <Stat
            label="Выполняется"
            value={
              <Badge tone={position <= career.objective.targetPlace ? 'win' : 'loss'}>
                {position <= career.objective.targetPlace ? 'да' : 'нет'}
              </Badge>
            }
          />
          {euroGoal !== undefined && euroStage !== undefined && (
            <Stat
              label={euroGoal}
              value={
                <Badge tone={europeGoalMet(season.europe, clubId, euroStage) ? 'win' : 'neutral'}>
                  {europeGoalMet(season.europe, clubId, euroStage) ? 'выполнено' : 'пока нет'}
                </Badge>
              }
            />
          )}
        </Tile>
      </div>

      {career.employed && <GoalsSection season={season} />}

      <FinanceSection game={game} />

      <Section title="Предложения работы">
        <DataTable
          caption="Предложения работы"
          columns={offerColumns}
          items={career.offers}
          rowKey={(row) => row.id}
          emptyNote="Других клубов тренер пока не интересует"
        />
      </Section>

      <Section title="Решения совета">
        <DataTable
          caption="Решения совета"
          columns={eventColumns}
          items={events}
          rowKey={(row) => String(row.no)}
          emptyNote="Совет ещё не высказывался"
        />
      </Section>
    </>
  );
}
