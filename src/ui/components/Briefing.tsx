/**
 * Предматч: сводка своего клуба и соперника в день тура. Данные собирает ядро
 * (`matchBriefing`), здесь только подписи.
 */
import type { Club, MatchBriefing, PlayerId, SideBriefing } from '@core/index';
import { Badge, Stat, Tile } from './index.tsx';
import { dayMonth, outcomeLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import { ClubName } from './Crest.tsx';
import { PlayerLink } from './PlayerLink.tsx';

export interface BriefingProps {
  readonly briefing: MatchBriefing;
  readonly clubs: readonly Club[];
  readonly onSquad: () => void;
  readonly onPlayer: (playerId: PlayerId) => void;
}

/** Строка списка: игрок и пояснение после имени. */
interface Entry {
  readonly playerId: PlayerId;
  readonly note: string;
}

function names(clubs: readonly Club[]): (id: PlayerId) => string {
  const map = new Map(clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)));
  return (id) => map.get(id) ?? id;
}

function nations(clubs: readonly Club[]): (id: PlayerId) => string | undefined {
  const map = new Map(clubs.flatMap((club) => club.squad.map((player) => [player.id, player.nationality] as const)));
  return (id) => map.get(id);
}

const signedForm = (value: number) => (value > 0 ? `+${value}` : String(value));

function Side({
  title,
  club,
  side,
  nameOf,
  nationOf,
  onPlayer,
}: {
  readonly title: string;
  readonly club: Club | undefined;
  readonly side: SideBriefing;
  readonly nameOf: (id: PlayerId) => string;
  readonly nationOf: (id: PlayerId) => string | undefined;
  readonly onPlayer: (playerId: PlayerId) => void;
}): React.JSX.Element {
  const absences: Entry[] = side.absences.map((one) => ({
    playerId: one.playerId,
    note:
      one.reason === 'injury'
        ? t('briefing.injury', { count: one.value })
        : t('briefing.suspension', { count: one.value }),
  }));
  const list = (title: string, items: readonly Entry[], empty?: string) => (
    <BriefingList title={title} items={items} empty={empty} nameOf={nameOf} nationOf={nationOf} onPlayer={onPlayer} />
  );
  return (
    <Tile title={title}>
      {club !== undefined && <ClubName club={club} size={32} />}
      <Stat big label={t('briefing.placeLabel')} value={t('briefing.place', { place: side.place, count: side.points })} />
      <Stat
        label={t('briefing.recent')}
        value={
          side.recent.length === 0 ? (
            '—'
          ) : (
            <span className="briefing__recent">
              {side.recent.map((outcome, index) => (
                <Badge key={index} tone={outcome}>
                  {outcomeLabel(outcome)}
                </Badge>
              ))}
            </span>
          )
        }
      />
      <Stat label={t('briefing.formation')} value={side.formation} />
      <Stat
        label={t('briefing.chemistry')}
        value={<span data-testid="briefing-chemistry">{t('briefing.percent', { value: side.chemistry })}</span>}
      />
      {club !== undefined && (
        <Stat
          label={t('briefing.morale')}
          value={Math.round(club.squad.reduce((sum, player) => sum + player.morale, 0) / club.squad.length)}
        />
      )}
      <Stat
        label={t('briefing.lines')}
        value={`${side.strength.attack} · ${side.strength.midfield} · ${side.strength.defence}`}
      />
      {side.topScorer !== undefined && (
        <Stat
          label={t('briefing.scorer')}
          value={t('briefing.scorerValue', { player: nameOf(side.topScorer.playerId), goals: side.topScorer.value })}
        />
      )}
      {list(t('briefing.absent'), absences, t('briefing.allFit'))}
      {list(
        t('briefing.tired'),
        side.tired.map((one) => ({ playerId: one.playerId, note: t('briefing.percent', { value: one.value }) })),
        t('briefing.fresh'),
      )}
      {list(
        t('briefing.inForm'),
        side.inForm.map((one) => ({ playerId: one.playerId, note: signedForm(one.value) })),
      )}
      {list(
        t('briefing.outOfForm'),
        side.outOfForm.map((one) => ({ playerId: one.playerId, note: signedForm(one.value) })),
      )}
    </Tile>
  );
}

function BriefingList({
  title,
  items,
  empty,
  nameOf,
  nationOf,
  onPlayer,
}: {
  readonly title: string;
  readonly items: readonly Entry[];
  readonly empty: string | undefined;
  readonly nameOf: (id: PlayerId) => string;
  readonly nationOf: (id: PlayerId) => string | undefined;
  readonly onPlayer: (playerId: PlayerId) => void;
}): React.JSX.Element | null {
  if (items.length === 0 && empty === undefined) {
    return null;
  }
  return (
    <div className="briefing__list">
      <span className="stat__label">{title}</span>
      {items.length === 0 ? (
        <span className="briefing__empty">{empty}</span>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.playerId}>
              <PlayerLink
                name={nameOf(item.playerId)}
                nationality={nationOf(item.playerId)}
                onOpen={() => onPlayer(item.playerId)}
              /> —{' '}
              {item.note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Briefing({ briefing, clubs, onSquad, onPlayer }: BriefingProps): React.JSX.Element {
  const nameOf = names(clubs);
  const nationOf = nations(clubs);
  const clubName = (id: string) => clubs.find((club) => club.id === id)?.name ?? id;
  const opponent = clubName(briefing.opponent.clubId);
  return (
    <section className="section briefing" aria-label={t('briefing.title')} data-testid="briefing">
      <h2 className="section__title">
        {t(briefing.home ? 'briefing.heading.home' : 'briefing.heading.away', {
          round: briefing.fixture.round,
          date: dayMonth(briefing.fixture.date),
          opponent,
        })}
      </h2>
      {briefing.replaced.length > 0 && (
        <p className="briefing__warning" role="alert">
          {t('briefing.replaced', { players: briefing.replaced.map(nameOf).join(', ') })}{' '}
          <button type="button" className="briefing__link" onClick={onSquad}>
            {t('briefing.openSquad')}
          </button>
        </p>
      )}
      <div className="grid grid--wide">
        <Side
          title={t('briefing.own')}
          club={clubs.find((club) => club.id === briefing.own.clubId)}
          side={briefing.own}
          nameOf={nameOf} nationOf={nationOf}
          onPlayer={onPlayer}
        />
        <Side
          title={t('briefing.opponent')}
          club={clubs.find((club) => club.id === briefing.opponent.clubId)}
          side={briefing.opponent}
          nameOf={nameOf} nationOf={nationOf}
          onPlayer={onPlayer}
        />
      </div>
    </section>
  );
}
