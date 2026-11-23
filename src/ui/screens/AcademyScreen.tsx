/** Академия: молодёжные скауты и их миссии, отчёты с находками, игроки академии. */
import { useMemo, useState } from 'react';
import type { Club, MissionMonths, Prospect, ScoutGroup, YouthScout } from '@core/index';
import {
  ACADEMY_CAPACITY,
  academyPlayers,
  clubHomeNations,
  MAX_SCOUTS,
  MISSION_MONTHS,
  nationIds,
  onMission,
  PROMOTE_AGE,
  REPORT_LIFETIME_DAYS,
  SCOUT_GROUPS,
  scoutFee,
  scoutReports,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Stat, Tile } from '../components/index.tsx';
import { PlayerName } from '../components/PlayerLink.tsx';
import { nationFlags } from '../flag.ts';
import { dayMonth, money, plural, positionLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';

const GROUP_LABELS: Record<ScoutGroup, string> = {
  any: 'любая линия',
  goalkeepers: 'вратари',
  defence: 'защита',
  midfield: 'полузащита',
  attack: 'атака',
};

const LEVELS = [1, 2, 3, 4, 5] as const;

/** Уровень 1–5 звёздами: привычнее, чем голая цифра. */
function stars(level: number): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

function potentialText(prospect: Prospect): string {
  return prospect.potentialLow === prospect.potentialHigh
    ? String(prospect.potentialLow)
    : `${prospect.potentialLow}–${prospect.potentialHigh}`;
}

function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
}): React.JSX.Element {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select
        className="field__control"
        value={String(value)}
        onChange={(event) => {
          const found = options.find((option) => String(option.value) === event.target.value);
          if (found !== undefined) {
            onChange(found.value);
          }
        }}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AcademyScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { season, clubId, dataset } = game;
  const club = season.world.clubs.find((item) => item.id === clubId) as Club;
  const academy = season.academy;
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world]);
  const nations = useMemo(() => nationIds(dataset), [dataset]);
  const home = clubHomeNations(dataset).get(club.shortName.toLowerCase()) ?? nations[0] ?? '';
  const nationOptions = nations.map((id) => ({ value: id, label: flags.get(id)?.name ?? id }));

  const [experience, setExperience] = useState(3);
  const [judgement, setJudgement] = useState(3);
  const [nation, setNation] = useState(home);
  const [group, setGroup] = useState<ScoutGroup>('any');
  const [months, setMonths] = useState<MissionMonths>(3);

  const reports = scoutReports(academy);
  const players = academyPlayers(academy);
  const fee = scoutFee(experience, judgement);
  const scoutName = new Map(academy.scouts.map((scout) => [scout.id, scout.name]));

  const scoutColumns: readonly Column<YouthScout>[] = [
    {
      key: 'name',
      title: 'Скаут',
      text: true,
      render: (scout) => <PlayerName name={scout.name} nationality={scout.nationality} />,
    },
    { key: 'exp', title: 'Опыт', text: true, render: (scout) => stars(scout.experience) },
    { key: 'judge', title: 'Чутьё', text: true, render: (scout) => stars(scout.judgement) },
    {
      key: 'mission',
      title: 'Миссия',
      text: true,
      render: (scout) =>
        scout.mission !== undefined && onMission(scout, season.date) ? (
          <Badge tone="draw">
            {flags.get(scout.mission.nation)?.name ?? scout.mission.nation}, {GROUP_LABELS[scout.mission.group]}, до{' '}
            {dayMonth(scout.mission.endDay)}
          </Badge>
        ) : (
          <Badge>свободен</Badge>
        ),
    },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (scout) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={onMission(scout, season.date)}
            onClick={() => game.youth({ kind: 'send', scoutId: scout.id, nation, group, months })}
          >
            Отправить
          </Button>
          <Button onClick={() => game.youth({ kind: 'fire', scoutId: scout.id })}>Уволить</Button>
        </span>
      ),
    },
  ];

  const baseColumns: readonly Column<Prospect>[] = [
    { key: 'pos', title: 'Поз.', render: (one) => positionLabel(one.player.position) },
    {
      key: 'name',
      title: 'Игрок',
      text: true,
      render: (one) => <PlayerName name={one.player.name} nationality={one.player.nationality} />,
    },
    { key: 'age', title: 'Возраст', render: (one) => one.player.age },
    { key: 'overall', title: 'OVR', render: (one) => one.player.overall },
    { key: 'potential', title: 'Потенциал', render: (one) => potentialText(one) },
  ];

  const reportColumns: readonly Column<Prospect>[] = [
    ...baseColumns,
    { key: 'scout', title: 'Скаут', text: true, render: (one) => scoutName.get(one.scoutId) ?? '—' },
    { key: 'until', title: 'Решить до', text: true, render: (one) => dayMonth(one.reportDay + REPORT_LIFETIME_DAYS) },
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (one) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={players.length >= ACADEMY_CAPACITY}
            onClick={() => game.youth({ kind: 'sign', playerId: one.player.id })}
          >
            Подписать
          </Button>
          <Button onClick={() => game.youth({ kind: 'release', playerId: one.player.id })}>Отказаться</Button>
        </span>
      ),
    },
  ];

  const academyColumns: readonly Column<Prospect>[] = [
    ...baseColumns,
    {
      key: 'actions',
      title: 'Действия',
      text: true,
      render: (one) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={one.player.age < PROMOTE_AGE}
            onClick={() => game.youth({ kind: 'promote', playerId: one.player.id })}
          >
            В основу
          </Button>
          <Button onClick={() => game.youth({ kind: 'release', playerId: one.player.id })}>Отчислить</Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <ScreenHeader
        title="Академия"
        note={`${club.name} · скаутов ${academy.scouts.length} из ${MAX_SCOUTS} · в академии ${players.length} из ${ACADEMY_CAPACITY}`}
      />

      <div className="grid">
        <Tile title="Нанять скаута">
          <Select
            label="Опыт — потенциал находок"
            value={experience}
            options={LEVELS.map((value) => ({ value, label: stars(value) }))}
            onChange={setExperience}
          />
          <Select
            label="Чутьё — точность оценки"
            value={judgement}
            options={LEVELS.map((value) => ({ value, label: stars(value) }))}
            onChange={setJudgement}
          />
          <Stat label="Плата" value={money(fee)} />
          <Stat label="Трансферный бюджет" value={money(club.budget.transfer)} />
          <Button
            variant="primary"
            disabled={academy.scouts.length >= MAX_SCOUTS || club.budget.transfer < fee}
            onClick={() => game.youth({ kind: 'hire', nationality: home, experience, judgement })}
          >
            Нанять
          </Button>
        </Tile>

        <Tile title="Миссия">
          <Select label="Где искать" value={nation} options={nationOptions} onChange={setNation} />
          <Select
            label="Линия"
            value={group}
            options={SCOUT_GROUPS.map((value) => ({ value, label: GROUP_LABELS[value] }))}
            onChange={setGroup}
          />
          <Select
            label="Срок"
            value={months}
            options={MISSION_MONTHS.map((value) => ({
              value,
              label: `${value} ${plural(value, 'месяц', 'месяца', 'месяцев')}`,
            }))}
            onChange={setMonths}
          />
          <p className="field__label">Отчёт приходит раз в месяц: одна-две находки 14–16 лет.</p>
        </Tile>
      </div>

      <p className="screen-header__note" data-testid="youth-note">
        {game.youthNote === '' ? 'Выберите условия миссии и отправьте свободного скаута' : game.youthNote}
      </p>

      <Section title="Скауты">
        <DataTable
          caption="Молодёжные скауты клуба"
          columns={scoutColumns}
          items={academy.scouts}
          rowKey={(scout) => scout.id}
          emptyNote="Скаутов нет: наймите первого, чтобы искать таланты"
        />
      </Section>

      <Section title="Отчёты скаутов">
        <DataTable
          caption="Находки, ждущие решения"
          columns={reportColumns}
          items={reports}
          rowKey={(one) => one.player.id}
          emptyNote="Новых находок нет"
        />
      </Section>

      <Section title="Игроки академии">
        <DataTable
          caption="Игроки академии"
          columns={academyColumns}
          items={players}
          rowKey={(one) => one.player.id}
          emptyNote={`Академия пуста. В основу переводят с ${PROMOTE_AGE} лет, в 19 неподнятые уходят`}
        />
      </Section>
    </>
  );
}
