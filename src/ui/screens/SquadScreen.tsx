/** Состав и тактика: формация, расстановка по слотам, автосостав, готовность. */
import type { Club, FormationId, Player, Position } from '@core/index';
import {
  dressingRoom,
  expiringPlayers,
  isExpiring,
  preContractOf,
  integrationOf,
  lineupIntegrationPct,
  averageRating,
  formationById,
  FORMATION_IDS,
  positionRating,
  resolveBench,
  resolveLineup,
  effectiveRating,
  squadStrength,
  teamStrength,
} from '@core/index';
import type { Column } from '../components/index.tsx';
import { Badge, Button, DataTable, ScreenHeader, Section, Stat, Tile } from '../components/index.tsx';
import { integrationPct, integrationTone, moraleTone, money, positionLabel, ratingText, signed } from '../format.ts';
import { slotPoints } from '../pitch.ts';
import type { GameApi } from '../state/game.ts';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { ShirtNumber } from '../components/Identity.tsx';
import { t } from '../i18n/index.ts';

interface Slot {
  readonly index: number;
  readonly position: Position;
  readonly player: Player;
}

export function SquadScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const club = game.season.world.clubs.find((item) => item.id === game.clubId) as Club;
  const formation = formationById(club.tactics.formation);
  const starters = resolveLineup(club);
  const lineup = new Set(starters.map((player) => player.id));
  const bench = new Set(resolveBench(club, starters).map((player) => player.id));
  const strength = teamStrength(club);
  const players = [...club.squad].sort((a, b) => b.overall - a.overall);
  const stats = new Map(game.season.playerStats.map((row) => [row.playerId, row]));
  const available = club.squad.filter(
    (player) => player.injuryDaysLeft === 0 && player.suspendedMatches === 0,
  );

  const slots: readonly Slot[] = starters.map((player, index) => ({
    index,
    position: formation.slots[index] as Position,
    player,
  }));
  const points = slotPoints(formation.slots);

  const columns: readonly Column<Player>[] = [
    {
      key: 'slot',
      title: t('squad.role'),
      render: (player) => {
        if (lineup.has(player.id)) {
          return <Badge tone="win">{t('squad.starter')}</Badge>;
        }
        return bench.has(player.id) ? <Badge tone="draw">{t('squad.sub')}</Badge> : '';
      },
    },
    { key: 'number', title: t('squad.number'), render: (player) => <ShirtNumber number={player.number} /> },
    { key: 'pos', title: t('table.col.position'), render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (player) => (
        <PlayerLink
          name={player.name}
          nationality={player.nationality}
          face={{ id: player.id, club }}
          onOpen={() => game.openPlayer(player.id)}
        />
      ),
    },
    {
      key: 'status',
      title: t('table.col.status'),
      text: true,
      render: (player) => {
        if (player.injuryDaysLeft > 0) {
          return <Badge tone="loss">{t('squad.injured')}</Badge>;
        }
        if (player.suspendedMatches > 0) {
          return <Badge tone="loss">{t('squad.suspended')}</Badge>;
        }
        return player.retiring === true ? <Badge tone="draw">{t('squad.retiring')}</Badge> : '';
      },
    },
    { key: 'age', title: t('table.col.age'), render: (player) => player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (player) => player.overall },
    { key: 'potential', title: t('squad.potential'), render: (player) => player.potential },
    { key: 'form', title: t('squad.form'), render: (player) => signed(player.form) },
    { key: 'fitness', title: t('squad.fitness'), render: (player) => t('squad.percent', { value: player.fitness }) },
    {
      key: 'chemistry',
      title: t('squad.chemistry'),
      render: (player) => (
        <Badge tone={integrationTone(integrationOf(player))}>
          {t('squad.percent', { value: integrationPct(integrationOf(player)) })}
        </Badge>
      ),
    },
    {
      key: 'morale',
      title: t('squad.morale'),
      render: (player) => <Badge tone={moraleTone(player.morale)}>{player.morale}</Badge>,
    },
    { key: 'matches', title: t('squad.matches'), render: (player) => stats.get(player.id)?.matches ?? 0 },
    { key: 'goals', title: t('squad.goals'), render: (player) => stats.get(player.id)?.goals ?? 0 },
    { key: 'assists', title: t('squad.assists'), render: (player) => stats.get(player.id)?.assists ?? 0 },
    {
      key: 'rating',
      title: t('squad.rating'),
      render: (player) => {
        const row = stats.get(player.id);
        const average = row === undefined ? undefined : averageRating(row);
        return average === undefined ? '—' : ratingText(average);
      },
    },
    { key: 'value', title: t('squad.value'), render: (player) => money(player.value) },
    {
      key: 'wage',
      title: t('squad.wage'),
      render: (player) => t('squad.perWeek', { amount: money(player.contract.wage) }),
    },
    {
      key: 'contract',
      title: t('squad.contract'),
      text: true,
      render: (player) => {
        const pre = preContractOf(game.season, player.id);
        if (pre !== undefined) {
          return <Badge tone="loss">{t('squad.leaving')}</Badge>;
        }
        return isExpiring(player, game.season.seasonNo) ? (
          <Badge tone="draw">{t('squad.expiring')}</Badge>
        ) : (
          t('squad.until', { season: String(player.contract.untilSeason) })
        );
      },
    },
  ];

  const expiring = expiringPlayers(game.season);
  const expiringColumns: readonly Column<Player>[] = [
    { key: 'pos', title: t('table.col.position'), render: (player) => positionLabel(player.position) },
    {
      key: 'name',
      title: t('table.col.player'),
      text: true,
      render: (player) => <PlayerLink name={player.name} nationality={player.nationality} onOpen={() => game.openPlayer(player.id)} />,
    },
    { key: 'age', title: t('table.col.age'), render: (player) => player.age },
    { key: 'overall', title: t('table.col.ovr'), render: (player) => player.overall },
    {
      key: 'wage',
      title: t('squad.wage'),
      render: (player) => t('squad.perWeek', { amount: money(player.contract.wage) }),
    },
    {
      key: 'renew',
      title: t('menu.slots.actions'),
      text: true,
      render: (player) => <Button onClick={() => game.openContract(player.id, 'renew')}>{t('squad.renew')}</Button>,
    },
  ];

  return (
    <>
      <ScreenHeader
        title={t('squad.title')}
        note={t('squad.note', {
          club: club.name,
          count: club.squad.length,
          strength: squadStrength(club),
          mood: dressingRoom(club),
        })}
        actions={
          <Button variant="primary" onClick={game.autoLineup}>
            {t('squad.auto')}
          </Button>
        }
      />

      <div className="grid">
        <Tile title={t('squad.tactics')}>
          <label className="field">
            <span className="field__label">{t('squad.formation')}</span>
            <select
              className="field__control"
              value={club.tactics.formation}
              onChange={(event) => game.changeFormation(event.target.value as FormationId)}
            >
              {FORMATION_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <Stat label={t('squad.attack')} value={strength.attack} />
          <Stat label={t('squad.midfield')} value={strength.midfield} />
          <Stat label={t('squad.defence')} value={strength.defence} />
          <Stat
            label={t('squad.lineupChemistry')}
            value={
              <span data-testid="squad-chemistry">
                {t('squad.percent', { value: lineupIntegrationPct(resolveLineup(club)) })}
              </span>
            }
          />
        </Tile>
      </div>

      <section className="pitch" aria-label={t('squad.pitch', { club: club.name })}>
        <div className="pitch__lines" aria-hidden="true" />
        {slots.map((slot) => {
          const point = points[slot.index] ?? { x: 50, y: 50 };
          const inSlot = effectiveRating(slot.player, slot.position);
          return (
            <div
              key={slot.index}
              className="pitch__slot"
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              data-offposition={slot.player.position !== slot.position}
            >
              <span className="pitch__position">
                <ShirtNumber number={slot.player.number} />
                {positionLabel(slot.position)}
              </span>
              <select
                className="pitch__select"
                aria-label={t('squad.slot', { slot: slot.index + 1, position: positionLabel(slot.position) })}
                value={slot.player.id}
                onChange={(event) => game.putInSlot(slot.index, event.target.value)}
              >
                {available.map((player) => (
                  <option key={player.id} value={player.id}>
                    {t('squad.option', {
                      name: player.name,
                      position: positionLabel(player.position),
                      rating: positionRating(player, slot.position),
                    })}
                  </option>
                ))}
              </select>
              <span className="pitch__meta">
                <b>{inSlot}</b> {t('squad.slotMeta', { fitness: slot.player.fitness, form: signed(slot.player.form) })}
              </span>
            </div>
          );
        })}
      </section>

      <DataTable
        caption={t('squad.caption', { club: club.name })}
        columns={columns}
        items={players}
        rowKey={(player) => player.id}
        highlight={(player) => lineup.has(player.id)}
      />
      <Section title={t('squad.expiringTitle')}>
        <p className="screen-header__note">{t('squad.expiringNote')}</p>
        <DataTable
          caption={t('squad.expiringTitle')}
          columns={expiringColumns}
          items={expiring}
          rowKey={(player) => player.id}
          emptyNote={t('squad.expiringEmpty')}
        />
      </Section>
    </>
  );
}
