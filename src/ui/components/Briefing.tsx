/**
 * Предматч: сводка своего клуба и соперника в день тура. Данные собирает ядро
 * (`matchBriefing`), здесь только подписи.
 */
import type { Club, MatchBriefing, PlayerId, SideBriefing } from '@core/index';
import { Badge, Stat, Tile } from './index.tsx';
import { dayMonth, OUTCOME_LABELS, plural } from '../format.ts';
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
        ? `травма, ${one.value} ${plural(one.value, 'день', 'дня', 'дней')}`
        : `дисквалификация, ${one.value} ${plural(one.value, 'матч', 'матча', 'матчей')}`,
  }));
  const list = (title: string, items: readonly Entry[], empty?: string) => (
    <BriefingList title={title} items={items} empty={empty} nameOf={nameOf} nationOf={nationOf} onPlayer={onPlayer} />
  );
  return (
    <Tile title={title}>
      {club !== undefined && <ClubName club={club} size={32} />}
      <Stat big label="Место" value={`${side.place} · ${side.points} ${plural(side.points, 'очко', 'очка', 'очков')}`} />
      <Stat
        label="Последние матчи"
        value={
          side.recent.length === 0 ? (
            '—'
          ) : (
            <span className="briefing__recent">
              {side.recent.map((outcome, index) => (
                <Badge key={index} tone={outcome}>
                  {OUTCOME_LABELS[outcome]}
                </Badge>
              ))}
            </span>
          )
        }
      />
      <Stat label="Схема" value={side.formation} />
      <Stat label="Сыгранность" value={<span data-testid="briefing-chemistry">{side.chemistry}%</span>} />
      {club !== undefined && (
        <Stat
          label="Мораль состава"
          value={Math.round(club.squad.reduce((sum, player) => sum + player.morale, 0) / club.squad.length)}
        />
      )}
      <Stat
        label="Атака · центр · оборона"
        value={`${side.strength.attack} · ${side.strength.midfield} · ${side.strength.defence}`}
      />
      {side.topScorer !== undefined && (
        <Stat label="Бомбардир" value={`${nameOf(side.topScorer.playerId)}, ${side.topScorer.value}`} />
      )}
      {list('Не сыграют', absences, 'все в строю')}
      {list(
        'Устали',
        side.tired.map((one) => ({ playerId: one.playerId, note: `${one.value}%` })),
        'состав свеж',
      )}
      {list(
        'В форме',
        side.inForm.map((one) => ({ playerId: one.playerId, note: signedForm(one.value) })),
      )}
      {list(
        'Без формы',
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
    <section className="section briefing" aria-label="Предматч" data-testid="briefing">
      <h2 className="section__title">
        Предматч · тур {briefing.fixture.round}, {dayMonth(briefing.fixture.date)} ·{' '}
        {briefing.home ? 'дома' : 'в гостях'} против {opponent}
      </h2>
      {briefing.replaced.length > 0 && (
        <p className="briefing__warning" role="alert">
          Из заявленного состава выпадут: {briefing.replaced.map(nameOf).join(', ')} — их заменят
          автоматически.{' '}
          <button type="button" className="briefing__link" onClick={onSquad}>
            Открыть состав
          </button>
        </p>
      )}
      <div className="grid grid--wide">
        <Side
          title="Ваш клуб"
          club={clubs.find((club) => club.id === briefing.own.clubId)}
          side={briefing.own}
          nameOf={nameOf} nationOf={nationOf}
          onPlayer={onPlayer}
        />
        <Side
          title="Соперник"
          club={clubs.find((club) => club.id === briefing.opponent.clubId)}
          side={briefing.opponent}
          nameOf={nameOf} nationOf={nationOf}
          onPlayer={onPlayer}
        />
      </div>
    </section>
  );
}
