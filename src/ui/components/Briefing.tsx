/**
 * Предматч: сводка своего клуба и соперника в день тура. Данные собирает ядро
 * (`matchBriefing`), здесь только подписи.
 */
import type { Club, MatchBriefing, PlayerId, SideBriefing } from '@core/index';
import { Badge, Stat, Tile } from './index.tsx';
import { dayMonth, OUTCOME_LABELS, plural } from '../format.ts';
import { ClubName } from './Crest.tsx';

export interface BriefingProps {
  readonly briefing: MatchBriefing;
  readonly clubs: readonly Club[];
  readonly onSquad: () => void;
}

function names(clubs: readonly Club[]): (id: PlayerId) => string {
  const map = new Map(clubs.flatMap((club) => club.squad.map((player) => [player.id, player.name] as const)));
  return (id) => map.get(id) ?? id;
}

const signedForm = (value: number) => (value > 0 ? `+${value}` : String(value));

function Side({
  title,
  club,
  side,
  nameOf,
}: {
  readonly title: string;
  readonly club: Club | undefined;
  readonly side: SideBriefing;
  readonly nameOf: (id: PlayerId) => string;
}): React.JSX.Element {
  const absences = side.absences.map((one) =>
    one.reason === 'injury'
      ? `${nameOf(one.playerId)} — травма, ${one.value} ${plural(one.value, 'день', 'дня', 'дней')}`
      : `${nameOf(one.playerId)} — дисквалификация, ${one.value} ${plural(one.value, 'матч', 'матча', 'матчей')}`,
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
      <Stat
        label="Атака · центр · оборона"
        value={`${side.strength.attack} · ${side.strength.midfield} · ${side.strength.defence}`}
      />
      {side.topScorer !== undefined && (
        <Stat
          label="Бомбардир"
          value={`${nameOf(side.topScorer.playerId)}, ${side.topScorer.value}`}
        />
      )}
      <BriefingList title="Не сыграют" items={absences} empty="все в строю" />
      <BriefingList
        title="Устали"
        items={side.tired.map((one) => `${nameOf(one.playerId)} — ${one.value}%`)}
        empty="состав свеж"
      />
      <BriefingList
        title="В форме"
        items={side.inForm.map((one) => `${nameOf(one.playerId)} ${signedForm(one.value)}`)}
      />
      <BriefingList
        title="Без формы"
        items={side.outOfForm.map((one) => `${nameOf(one.playerId)} ${signedForm(one.value)}`)}
      />
    </Tile>
  );
}

function BriefingList({
  title,
  items,
  empty,
}: {
  readonly title: string;
  readonly items: readonly string[];
  readonly empty?: string;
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
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Briefing({ briefing, clubs, onSquad }: BriefingProps): React.JSX.Element {
  const nameOf = names(clubs);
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
          nameOf={nameOf}
        />
        <Side
          title="Соперник"
          club={clubs.find((club) => club.id === briefing.opponent.clubId)}
          side={briefing.opponent}
          nameOf={nameOf}
        />
      </div>
    </section>
  );
}
