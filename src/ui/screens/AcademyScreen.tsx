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
import { dayMonth, money, positionLabel } from '../format.ts';
import { t, useI18n } from '../i18n/index.ts';
import type { GameApi } from '../state/game.ts';

function groupLabel(group: ScoutGroup): string {
  return t(`academy.group.${group}`);
}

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
  // Язык — в зависимостях: названия наций встроенного мира переводятся.
  const { locale } = useI18n();
  const flags = useMemo(() => nationFlags(dataset, season.world), [dataset, season.world, locale]);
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
      title: t('academy.scout'),
      text: true,
      render: (scout) => <PlayerName name={scout.name} nationality={scout.nationality} />,
    },
    { key: 'exp', title: t('academy.experience'), text: true, render: (scout) => stars(scout.experience) },
    { key: 'judge', title: t('academy.judgement'), text: true, render: (scout) => stars(scout.judgement) },
    {
      key: 'mission',
      title: t('academy.mission'),
      text: true,
      render: (scout) =>
        scout.mission !== undefined && onMission(scout, season.date) ? (
          <Badge tone="draw">
            {t('academy.missionValue', {
              nation: flags.get(scout.mission.nation)?.name ?? scout.mission.nation,
              group: groupLabel(scout.mission.group),
              date: dayMonth(scout.mission.endDay),
            })}
          </Badge>
        ) : (
          <Badge>{t('academy.free')}</Badge>
        ),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (scout) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={onMission(scout, season.date)}
            onClick={() => game.youth({ kind: 'send', scoutId: scout.id, nation, group, months })}
          >
            {t('academy.send')}
          </Button>
          <Button onClick={() => game.youth({ kind: 'fire', scoutId: scout.id })}>{t('academy.fire')}</Button>
        </span>
      ),
    },
  ];

  const baseColumns: readonly Column<Prospect>[] = [
    { key: 'pos', title: t('table.col.position'), render: (one) => positionLabel(one.player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (one) => <PlayerName name={one.player.name} nationality={one.player.nationality} />,
    },
    { key: 'age', title: t('table.col.age'), render: (one) => one.player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (one) => one.player.overall },
    { key: 'potential', title: t('academy.potential'), render: (one) => potentialText(one) },
  ];

  const reportColumns: readonly Column<Prospect>[] = [
    ...baseColumns,
    { key: 'scout', title: t('academy.scout'), text: true, render: (one) => scoutName.get(one.scoutId) ?? '—' },
    {
      key: 'until',
      title: t('academy.decideBy'),
      text: true,
      render: (one) => dayMonth(one.reportDay + REPORT_LIFETIME_DAYS),
    },
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (one) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={players.length >= ACADEMY_CAPACITY}
            onClick={() => game.youth({ kind: 'sign', playerId: one.player.id })}
          >
            {t('academy.sign')}
          </Button>
          <Button onClick={() => game.youth({ kind: 'release', playerId: one.player.id })}>{t('academy.decline')}</Button>
        </span>
      ),
    },
  ];

  const academyColumns: readonly Column<Prospect>[] = [
    ...baseColumns,
    {
      key: 'actions',
      title: t('menu.slots.actions'),
      text: true,
      render: (one) => (
        <span className="screen-header__actions">
          <Button
            variant="primary"
            disabled={one.player.age < PROMOTE_AGE}
            onClick={() => game.youth({ kind: 'promote', playerId: one.player.id })}
          >
            {t('academy.promote')}
          </Button>
          <Button onClick={() => game.youth({ kind: 'release', playerId: one.player.id })}>{t('academy.release')}</Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <ScreenHeader
        title={t('academy.title')}
        note={t('academy.note', {
          club: club.name,
          scouts: academy.scouts.length,
          maxScouts: MAX_SCOUTS,
          players: players.length,
          capacity: ACADEMY_CAPACITY,
        })}
      />

      <div className="grid">
        <Tile title={t('academy.hire')}>
          <Select
            label={t('academy.experienceLabel')}
            value={experience}
            options={LEVELS.map((value) => ({ value, label: stars(value) }))}
            onChange={setExperience}
          />
          <Select
            label={t('academy.judgementLabel')}
            value={judgement}
            options={LEVELS.map((value) => ({ value, label: stars(value) }))}
            onChange={setJudgement}
          />
          <Stat label={t('academy.fee')} value={money(fee)} />
          <Stat label={t('academy.transferBudget')} value={money(club.budget.transfer)} />
          <Button
            variant="primary"
            disabled={academy.scouts.length >= MAX_SCOUTS || club.budget.transfer < fee}
            onClick={() => game.youth({ kind: 'hire', nationality: home, experience, judgement })}
          >
            {t('academy.hireButton')}
          </Button>
        </Tile>

        <Tile title={t('academy.mission')}>
          <Select label={t('academy.where')} value={nation} options={nationOptions} onChange={setNation} />
          <Select
            label={t('academy.line')}
            value={group}
            options={SCOUT_GROUPS.map((value) => ({ value, label: groupLabel(value) }))}
            onChange={setGroup}
          />
          <Select
            label={t('academy.duration')}
            value={months}
            options={MISSION_MONTHS.map((value) => ({ value, label: t('academy.months', { count: value }) }))}
            onChange={setMonths}
          />
          <p className="field__label">{t('academy.reportNote')}</p>
        </Tile>
      </div>

      <p className="screen-header__note" data-testid="youth-note">
        {game.youthNote === '' ? t('academy.hint') : game.youthNote}
      </p>

      <Section title={t('academy.scouts')}>
        <DataTable
          caption={t('academy.scoutsCaption')}
          columns={scoutColumns}
          items={academy.scouts}
          rowKey={(scout) => scout.id}
          emptyNote={t('academy.scoutsEmpty')}
        />
      </Section>

      <Section title={t('academy.reports')}>
        <DataTable
          caption={t('academy.reportsCaption')}
          columns={reportColumns}
          items={reports}
          rowKey={(one) => one.player.id}
          emptyNote={t('academy.reportsEmpty')}
        />
      </Section>

      <Section title={t('academy.players')}>
        <DataTable
          caption={t('academy.players')}
          columns={academyColumns}
          items={players}
          rowKey={(one) => one.player.id}
          emptyNote={t('academy.playersEmpty', { age: PROMOTE_AGE })}
        />
      </Section>
    </>
  );
}
