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
import { clubEuroCup, euroNames, stageLabel } from '../europe.ts';
import { dataName, t } from '../i18n/index.ts';
import { managerName } from '../format.ts';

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
    { key: 'season', title: t('career.col.season'), render: (row) => row.seasonNo },
    {
      key: 'club',
      title: t('table.col.club'),
      text: true,
      render: (row) => <ClubName club={clubs.find((item) => item.id === row.clubId)} short />,
    },
    {
      key: 'kind',
      title: t('career.col.decision'),
      text: true,
      render: (row) => (
        <Badge tone={row.kind === 'fired' || row.kind === 'warned' ? 'loss' : 'neutral'}>
          {careerEventLabel(row.kind)}
        </Badge>
      ),
    },
    { key: 'trust', title: t('career.col.trust'), render: (row) => row.trust },
  ];

  const offerColumns: readonly Column<JobOffer>[] = [
    {
      key: 'club',
      title: t('table.col.club'),
      text: true,
      render: (row) => <ClubName club={clubs.find((item) => item.id === row.clubId)} />,
    },
    {
      key: 'division',
      title: t('career.col.division'),
      text: true,
      render: (row) => {
        const division = divisionOf(season.world, row.clubId);
        return dataName('division', division.id, division.name);
      },
    },
    {
      key: 'reputation',
      title: t('career.col.reputation'),
      render: (row) => clubs.find((item) => item.id === row.clubId)?.reputation ?? '—',
    },
    { key: 'season', title: t('career.col.season'), render: (row) => row.seasonNo },
    {
      key: 'target',
      title: t('career.col.target'),
      text: true,
      render: (row) => objectiveText(row.targetPlace, divisionOf(season.world, row.clubId)),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (row) => (
        <span className="screen-header__actions">
          <Button variant="primary" onClick={() => game.takeJob(row.id)}>
            {t('career.accept')}
          </Button>
          <Button onClick={() => game.declineJob(row.id)}>{t('career.decline')}</Button>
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
      : euroStage === 'playoff'
        ? t('career.euroPlayoff', { competition: euroNames(game.dataset)[euroCup.kind] })
        : t('career.euroStage', { competition: euroNames(game.dataset)[euroCup.kind], stage: stageLabel(euroStage) });
  const defaultNote = career.employed ? t('career.seasonGoal', { objective }) : t('career.chooseOffer');

  return (
    <>
      <ScreenHeader
        title={t('career.title')}
        note={
          career.employed
            ? t('career.noteEmployed', { club: club.name, season: season.seasonNo, trust: trustText(career.trust) })
            : t('career.noteFree', { club: club.name })
        }
      />

      <p className="screen-header__note" data-testid="career-note">
        {game.careerNote === '' ? defaultNote : game.careerNote}
      </p>

      <div className="grid">
        <Tile title={t('career.manager')}>
          <Stat
            big
            label={t('career.managerLabel', {
              avatar: avatarGlyph(manager.avatar),
              nationality: nationalityLabel(manager.nationality),
            })}
            value={managerName(manager.name)}
          />
          <Stat label={t('career.age')} value={manager.age} />
          <Stat
            label={t('career.style')}
            value={
              <select
                className="field__control field__control--inline"
                aria-label={t('career.styleLabel')}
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

        <Tile title={t('career.trust')}>
          <Stat
            big
            label={t('career.trustOf', { max: TRUST_MAX })}
            value={<Badge tone={trustTone(career.trust)}>{career.trust}</Badge>}
          />
          <Stat label={t('career.status')} value={career.employed ? t('career.employed') : t('career.free')} />
          <Stat label={t('career.reputation')} value={career.reputation} />
        </Tile>

        <Tile title={t('career.objective')}>
          <Stat big label={t('career.required')} value={objective} />
          <Stat label={t('career.now')} value={place(position, managedDivision(season).clubIds.length)} />
          <Stat
            label={t('career.met')}
            value={
              <Badge tone={position <= career.objective.targetPlace ? 'win' : 'loss'}>
                {position <= career.objective.targetPlace ? t('career.yes') : t('career.no')}
              </Badge>
            }
          />
          {euroGoal !== undefined && euroStage !== undefined && (
            <Stat
              label={euroGoal}
              value={
                <Badge tone={europeGoalMet(season.europe, clubId, euroStage) ? 'win' : 'neutral'}>
                  {europeGoalMet(season.europe, clubId, euroStage) ? t('career.done') : t('career.notYet')}
                </Badge>
              }
            />
          )}
        </Tile>
      </div>

      {career.employed && <GoalsSection season={season} />}

      <FinanceSection game={game} />

      <Section title={t('career.offers')}>
        <DataTable
          caption={t('career.offers')}
          columns={offerColumns}
          items={career.offers}
          rowKey={(row) => row.id}
          emptyNote={t('career.offersEmpty')}
        />
      </Section>

      <Section title={t('career.decisions')}>
        <DataTable
          caption={t('career.decisions')}
          columns={eventColumns}
          items={events}
          rowKey={(row) => String(row.no)}
          emptyNote={t('career.decisionsEmpty')}
        />
      </Section>
    </>
  );
}
