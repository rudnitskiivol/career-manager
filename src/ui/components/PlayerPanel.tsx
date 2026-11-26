/**
 * Экран игрока поверх раздела: карточка, атрибуты, сезон, контракт и оценки
 * последних матчей. Открывается по имени игрока из состава, матча и предматча.
 * Номер игрока своего клуба меняется здесь же.
 */
import type { Club, Estimate, Player, SeasonState } from '@core/index';
import { adaptability, ATTRIBUTE_KEYS, averageRating, FULL_KNOWLEDGE, integrationOf, moraleReasons, playerEstimate } from '@core/index';
import type { MoraleReasonKind } from '@core/index';
import { Badge, Button, Stat, Tile } from './index.tsx';
import { ClubName } from './Crest.tsx';
import { Flag, Portrait, ShirtNumber, useFlag } from './Identity.tsx';
import { DevPlanTile } from './DevPlanTile.tsx';
import type { DevAction } from '../state/game.ts';
import {
  adaptStars,
  ATTRIBUTE_LABELS,
  dayMonth,
  integrationPct,
  money,
  moneyRange,
  moraleTone,
  plural,
  positionLabel,
  rangeText,
  ratingText,
  ratingTone,
  signed,
  TRAIT_EFFECTS,
  TRAIT_LABELS,
} from '../format.ts';

/** Причины морали словами игрока. */
const REASON_TEXT: Record<MoraleReasonKind, string> = {
  results: 'последние результаты команды',
  playtime: 'регулярно играет',
  bench: 'сидит на скамейке, хотя рассчитывал на игру',
  leaders: 'настроение лидеров раздевалки',
  contract: 'контракт истекает, а продления нет',
  rival: 'клуб купил конкурента на его позицию',
  'wants-out': 'хочет уйти из клуба',
};

/** Сколько последних оценок показывает экран. */
const RECENT_RATINGS = 5;

export interface PlayerPanelProps {
  readonly season: SeasonState;
  readonly playerId: string;
  /** Смена номера; только для игрока клуба тренера. */
  readonly onNumber?: (number: number) => void;
  /** Продление контракта; только для игрока клуба тренера. */
  readonly onRenew?: () => void;
  /** План развития; только для игрока клуба тренера. */
  readonly onDevelopment?: (action: DevAction) => void;
  readonly devNote?: string;
  readonly onClose: () => void;
}

function find(clubs: readonly Club[], playerId: string): { club: Club; player: Player } | undefined {
  for (const club of clubs) {
    const player = club.squad.find((one) => one.id === playerId);
    if (player !== undefined) return { club, player };
  }
  return undefined;
}

/**
 * Карточка игрока: позиция, сила, имя и состояние — как в карьерном режиме.
 * С оценкой скаутской сети сила и потенциал показываются диапазонами.
 */
export function PlayerCard({
  player,
  club,
  estimate,
}: {
  readonly player: Player;
  readonly club: Club;
  readonly estimate?: Estimate | undefined;
}): React.JSX.Element {
  const nation = useFlag(player.nationality);
  const overall = estimate === undefined ? String(player.overall) : rangeText(estimate.overall);
  const potential = estimate === undefined ? String(player.potential) : rangeText(estimate.potential);
  return (
    <div className="player-card">
      <div className="player-card__rating">
        <span className="player-card__overall" data-testid="player-overall">
          {overall}
        </span>
        <span className="player-card__position">{positionLabel(player.position)}</span>
        <ShirtNumber number={player.number} />
      </div>
      <Portrait player={player} club={club} size={72} />
      <div className="player-card__body">
        <h2 className="player-card__name">{player.name}</h2>
        <ClubName club={club} />
        <span className="player-card__nation" data-testid="player-nation">
          <Flag nationality={player.nationality} size={14} />
          {nation.name}
        </span>
        <span className="player-card__meta">
          {player.age} {plural(player.age, 'год', 'года', 'лет')} · потенциал {potential} ·
          форма {signed(player.form)} · готовность {player.fitness}%
        </span>
      </div>
    </div>
  );
}

export function PlayerPanel({
  season,
  playerId,
  onNumber,
  onDevelopment,
  devNote = '',
  onRenew,
  onClose,
}: PlayerPanelProps): React.JSX.Element | null {
  const found = find(season.world.clubs, playerId);
  if (found === undefined) {
    return null;
  }
  const { club, player } = found;
  // Свой игрок известен точно; чужой — тем, что знает скаутская сеть.
  const estimate = club.id === season.managedClubId ? undefined : playerEstimate(season, playerId);
  const hidden = estimate !== undefined && estimate.pct < FULL_KNOWLEDGE;
  const stats = season.playerStats.find((row) => row.playerId === playerId);
  const average = stats === undefined ? undefined : averageRating(stats);
  const clubs = new Map(season.world.clubs.map((one) => [one.id, one]));
  const recent = season.fixtures
    .flatMap((fixture) => {
      const rating = fixture.ratings?.find((one) => one.playerId === playerId);
      return rating === undefined ? [] : [{ fixture, rating }];
    })
    .slice(-RECENT_RATINGS)
    .reverse();
  const own = club.id === season.managedClubId && onNumber !== undefined;
  const holders = new Map(club.squad.map((one) => [one.number, one.name]));
  const status =
    player.injuryDaysLeft > 0
      ? `травма, ${player.injuryDaysLeft} ${plural(player.injuryDaysLeft, 'день', 'дня', 'дней')}`
      : player.suspendedMatches > 0
        ? `дисквалификация, ${player.suspendedMatches} ${plural(player.suspendedMatches, 'матч', 'матча', 'матчей')}`
        : player.retiring === true
          ? 'в строю, летом завершает карьеру'
          : 'в строю';

  return (
    <div className="overlay" data-testid="player-panel" onClick={onClose}>
      <div
        className="overlay__panel player-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Игрок: ${player.name}`}
        onClick={(event) => event.stopPropagation()}
      >
        <PlayerCard player={player} club={club} estimate={estimate} />
        <div className="grid">
          <Tile title="Атрибуты">
            {hidden && (
              <p className="empty" data-testid="attributes-hidden">
                Знание {estimate.pct}%: атрибуты откроет полный отчёт скаута
              </p>
            )}
            {!hidden && ATTRIBUTE_KEYS.filter((key) => key !== 'goalkeeping' || player.position === 'GK').map((key) => (
              <div key={key} className="attribute">
                <span className="stat__label">{ATTRIBUTE_LABELS[key]}</span>
                <span className="attribute__bar" aria-hidden="true">
                  <span style={{ width: `${player.attributes[key]}%` }} />
                </span>
                <span className="stat__value">{player.attributes[key]}</span>
              </div>
            ))}
          </Tile>
          <Tile title="Сезон">
            <Stat label="Матчи" value={stats?.matches ?? 0} />
            <Stat label="Голы · передачи" value={`${stats?.goals ?? 0} · ${stats?.assists ?? 0}`} />
            <Stat label="Средняя оценка" value={average === undefined ? '—' : ratingText(average)} />
            <Stat label="Состояние" value={status} />
          </Tile>
          <Tile title="Черты">
            {player.traits.length === 0 ? (
              <p className="empty">Особых черт нет</p>
            ) : (
              <ul className="player-panel__traits" data-testid="player-traits">
                {player.traits.map((trait) => (
                  <li key={trait} data-trait={trait}>
                    <b>{TRAIT_LABELS[trait]}</b> — {TRAIT_EFFECTS[trait]}
                  </li>
                ))}
              </ul>
            )}
            {own && (
              <label className="field">
                <span className="field__label">Номер</span>
                <select
                  className="field__control"
                  value={player.number}
                  onChange={(event) => onNumber(Number(event.target.value))}
                >
                  {Array.from({ length: 99 }, (_, index) => index + 1).map((number) => {
                    const holder = number === player.number ? undefined : holders.get(number);
                    return (
                      <option key={number} value={number}>
                        {holder === undefined ? number : `${number} · обмен с ${holder}`}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}
          </Tile>
          <Tile title="Контракт">
            <Stat label="Стоимость" value={estimate === undefined ? money(player.value) : moneyRange(estimate.value)} />
            <Stat label="Зарплата" value={`${money(player.contract.wage)} / нед.`} />
            <Stat label="До сезона" value={player.contract.untilSeason} />
            {club.id === season.managedClubId && onRenew !== undefined && player.loan === undefined && (
              <Button onClick={onRenew}>Продлить контракт</Button>
            )}
            <Stat label="Мораль" value={player.morale} />
            {club.id === season.managedClubId && (
              <Stat
                label="Сыгранность с клубом"
                value={<span data-testid="player-integration">{integrationPct(integrationOf(player))}%</span>}
              />
            )}
            {/* Адаптивность чужого игрока — из полного отчёта скаута. */}
            {(estimate === undefined || estimate.pct >= FULL_KNOWLEDGE) && (
              <Stat label="Адаптивность" value={adaptStars(adaptability(player.id))} />
            )}
          </Tile>
          {club.id === season.managedClubId && (
            <Tile title="Настроение">
              <Stat label="Мораль" value={<Badge tone={moraleTone(player.morale)}>{player.morale}</Badge>} />
              <ul className="player-panel__traits" data-testid="morale-reasons">
                {moraleReasons(season, player.id).map((reason) => (
                  <li key={reason.kind} data-up={reason.up}>
                    <Badge tone={reason.up ? 'win' : 'loss'}>{reason.up ? '▲' : '▼'}</Badge> {REASON_TEXT[reason.kind]}
                  </li>
                ))}
              </ul>
            </Tile>
          )}
          {club.id === season.managedClubId && onDevelopment !== undefined && (
            <DevPlanTile key={player.id} season={season} player={player} note={devNote} onAction={onDevelopment} />
          )}
        </div>
        {recent.length > 0 && (
          <section className="section" aria-label="Последние оценки">
            <h3 className="tile__title">Последние оценки</h3>
            <ul className="player-panel__recent">
              {recent.map(({ fixture, rating }) => {
                const rivalId = fixture.homeId === rating.clubId ? fixture.awayId : fixture.homeId;
                return (
                  <li key={fixture.id}>
                    <span>{dayMonth(fixture.date)}</span>
                    <ClubName club={clubs.get(rivalId)} short />
                    <Badge tone={ratingTone(rating.rating)}>{ratingText(rating.rating)}</Badge>
                    {fixture.playerOfMatch === playerId && <span aria-label="игрок матча">★</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div className="screen-header__actions">
          <Button onClick={onClose}>Закрыть</Button>
        </div>
      </div>
    </div>
  );
}
