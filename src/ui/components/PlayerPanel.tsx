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
  attributeLabel,
  dayMonth,
  integrationPct,
  money,
  moneyRange,
  moraleTone,
  positionLabel,
  rangeText,
  ratingText,
  ratingTone,
  signed,
  traitEffect,
  traitLabel,
} from '../format.ts';
import { t } from '../i18n/index.ts';

/** Причины морали словами игрока. */
function reasonText(kind: MoraleReasonKind): string {
  return t(`player.moraleReason.${kind}`);
}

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
          {t('player.meta', { count: player.age, potential, form: signed(player.form), fitness: player.fitness })}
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
      ? t('player.status.injury', { count: player.injuryDaysLeft })
      : player.suspendedMatches > 0
        ? t('player.status.suspended', { count: player.suspendedMatches })
        : player.retiring === true
          ? t('player.status.retiring')
          : t('player.status.fit');

  return (
    <div className="overlay" data-testid="player-panel" onClick={onClose}>
      <div
        className="overlay__panel player-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('player.panel', { name: player.name })}
        onClick={(event) => event.stopPropagation()}
      >
        <PlayerCard player={player} club={club} estimate={estimate} />
        <div className="grid">
          <Tile title={t('player.attributes')}>
            {hidden && (
              <p className="empty" data-testid="attributes-hidden">
                {t('player.hidden', { pct: estimate.pct })}
              </p>
            )}
            {!hidden && ATTRIBUTE_KEYS.filter((key) => key !== 'goalkeeping' || player.position === 'GK').map((key) => (
              <div key={key} className="attribute">
                <span className="stat__label">{attributeLabel(key)}</span>
                <span className="attribute__bar" aria-hidden="true">
                  <span style={{ width: `${player.attributes[key]}%` }} />
                </span>
                <span className="stat__value">{player.attributes[key]}</span>
              </div>
            ))}
          </Tile>
          <Tile title={t('player.season')}>
            <Stat label={t('player.matches')} value={stats?.matches ?? 0} />
            <Stat
              label={t('player.goalsAssists')}
              value={t('player.goalsAssistsValue', { goals: stats?.goals ?? 0, assists: stats?.assists ?? 0 })}
            />
            <Stat label={t('player.average')} value={average === undefined ? '—' : ratingText(average)} />
            <Stat label={t('player.status')} value={status} />
          </Tile>
          <Tile title={t('player.traits')}>
            {player.traits.length === 0 ? (
              <p className="empty">{t('player.noTraits')}</p>
            ) : (
              <ul className="player-panel__traits" data-testid="player-traits">
                {player.traits.map((trait) => (
                  <li key={trait} data-trait={trait}>
                    <b>{traitLabel(trait)}</b> — {traitEffect(trait)}
                  </li>
                ))}
              </ul>
            )}
            {own && (
              <label className="field">
                <span className="field__label">{t('player.number')}</span>
                <select
                  className="field__control"
                  value={player.number}
                  onChange={(event) => onNumber(Number(event.target.value))}
                >
                  {Array.from({ length: 99 }, (_, index) => index + 1).map((number) => {
                    const holder = number === player.number ? undefined : holders.get(number);
                    return (
                      <option key={number} value={number}>
                        {holder === undefined ? number : t('player.numberSwap', { number, holder })}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}
          </Tile>
          <Tile title={t('player.contract')}>
            <Stat
              label={t('player.value')}
              value={estimate === undefined ? money(player.value) : moneyRange(estimate.value)}
            />
            <Stat label={t('player.wage')} value={t('player.perWeek', { amount: money(player.contract.wage) })} />
            <Stat label={t('player.until')} value={player.contract.untilSeason} />
            {club.id === season.managedClubId && onRenew !== undefined && player.loan === undefined && (
              <Button onClick={onRenew}>{t('player.renew')}</Button>
            )}
            <Stat label={t('player.morale')} value={player.morale} />
            {club.id === season.managedClubId && (
              <Stat
                label={t('player.integration')}
                value={
                  <span data-testid="player-integration">
                    {t('player.percent', { value: integrationPct(integrationOf(player)) })}
                  </span>
                }
              />
            )}
            {/* Адаптивность чужого игрока — из полного отчёта скаута. */}
            {(estimate === undefined || estimate.pct >= FULL_KNOWLEDGE) && (
              <Stat label={t('player.adaptability')} value={adaptStars(adaptability(player.id))} />
            )}
          </Tile>
          {club.id === season.managedClubId && (
            <Tile title={t('player.mood')}>
              <Stat label={t('player.morale')} value={<Badge tone={moraleTone(player.morale)}>{player.morale}</Badge>} />
              <ul className="player-panel__traits" data-testid="morale-reasons">
                {moraleReasons(season, player.id).map((reason) => (
                  <li key={reason.kind} data-up={reason.up}>
                    <Badge tone={reason.up ? 'win' : 'loss'}>{reason.up ? '▲' : '▼'}</Badge> {reasonText(reason.kind)}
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
          <section className="section" aria-label={t('player.recent')}>
            <h3 className="tile__title">{t('player.recent')}</h3>
            <ul className="player-panel__recent">
              {recent.map(({ fixture, rating }) => {
                const rivalId = fixture.homeId === rating.clubId ? fixture.awayId : fixture.homeId;
                return (
                  <li key={fixture.id}>
                    <span>{dayMonth(fixture.date)}</span>
                    <ClubName club={clubs.get(rivalId)} short />
                    <Badge tone={ratingTone(rating.rating)}>{ratingText(rating.rating)}</Badge>
                    {fixture.playerOfMatch === playerId && <span aria-label={t('player.playerOfMatch')}>★</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div className="screen-header__actions">
          <Button onClick={onClose}>{t('common.close')}</Button>
        </div>
      </div>
    </div>
  );
}
