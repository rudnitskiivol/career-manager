/**
 * Профиль игрока, как в FC: экран поверх раздела с подвкладками «Обзор»,
 * «Атрибуты», «Статистика» (L1/R1) и листанием соседей по составу. Слева
 * карточка «OVR | POS» с именем мелко и ФАМИЛИЕЙ крупно, дальше атрибуты и
 * сезон. Открывается по имени игрока из любого экрана; номер и продление
 * контракта — только у своих.
 */
import { useRef, useState } from 'react';
import type { Club, Estimate, Player, SeasonState } from '@core/index';
import {
  adaptability,
  averageRating,
  FULL_KNOWLEDGE,
  integrationOf,
  moraleReasons,
  playerEstimate,
} from '@core/index';
import { ClubName } from './Crest.tsx';
import { Flag, Portrait, ShirtNumber, useFlag } from './Identity.tsx';
import { DevPlanTile } from './DevPlanTile.tsx';
import { Pill, ScreenHeader } from './Shell.tsx';
import type { DevAction, PlayerTab } from '../state/game.ts';
import type { UiAction } from '../state/actions.ts';
import { padAction } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import {
  adaptStars,
  attributeLabel,
  dayMonth,
  integrationPct,
  money,
  moneyRange,
  offersText,
  moraleTone,
  positionLabel,
  rangeText,
  ratingText,
  signed,
  traitEffect,
  traitLabel,
} from '../format.ts';
import { nameParts } from '../names.ts';
import { matchRatingColor, panelAttributes, ratingColor } from '../rating.ts';
import { t } from '../i18n/index.ts';

/** Сколько последних оценок показывает экран. */
const RECENT_RATINGS = 5;
const TABS: readonly PlayerTab[] = ['overview', 'attributes', 'stats'];

export interface PlayerPanelProps {
  readonly season: SeasonState;
  readonly playerId: string;
  /** Подвкладка при открытии: «Назначить план» ведёт сразу к атрибутам и плану. */
  readonly tab?: PlayerTab;
  /** Соседний игрок по составу (◄ ►). */
  readonly onOpen?: (playerId: string) => void;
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

/** Возраст словами: «22 года». */
function ageText(age: number): string {
  return t('player.age', { count: age });
}

/**
 * Карточка игрока: «OVR | POS», имя и ФАМИЛИЯ с флагом, портрет. С оценкой
 * скаутской сети сила и потенциал — диапазонами. Её же показывают переговоры.
 */
export function PlayerCard({
  player,
  club,
  estimate,
  compact = false,
  children,
}: {
  readonly player: Player;
  readonly club: Club;
  readonly estimate?: Estimate | undefined;
  /** Строкой в панелях переговоров: портрет меньше, состояние одной строкой. */
  readonly compact?: boolean;
  readonly children?: React.ReactNode;
}): React.JSX.Element {
  const nation = useFlag(player.nationality);
  const overall = estimate === undefined ? String(player.overall) : rangeText(estimate.overall);
  const low = estimate === undefined ? player.overall : estimate.overall.low;
  const { first, last } = nameParts(player.name);
  return (
    <div className={compact ? 'player-card player-card--compact' : 'player-card'}>
      <span className="player-card__rating">
        <span className="rchip player-card__overall" data-testid="player-overall" style={{ background: ratingColor(low) }}>
          {overall}
        </span>
        <span className="player-card__position">{positionLabel(player.position)}</span>
        <ShirtNumber number={player.number} />
      </span>
      <h2 className="player-card__name">
        <span className="player-card__first">{first}</span>
        <span className="player-card__last">{last}</span>
        <span className="sr-only">{player.name}</span>
      </h2>
      <span className="player-card__nation" data-testid="player-nation">
        <Flag nationality={player.nationality} size={20} />
        {nation.name}
      </span>
      <span className="player-card__club">
        <ClubName club={club} />
      </span>
      <span className="player-card__face">
        <Portrait player={player} club={club} size={compact ? 64 : 140} />
      </span>
      {compact && (
        <span className="player-card__meta mut">
          {t('player.meta', {
            count: player.age,
            potential: estimate === undefined ? String(player.potential) : rangeText(estimate.potential),
            form: signed(player.form),
            fitness: player.fitness,
          })}
        </span>
      )}
      {children}
    </div>
  );
}

function Row({ label, children, tone }: { readonly label: string; readonly children: React.ReactNode; readonly tone?: string }): React.JSX.Element {
  return (
    <div className="prow">
      <span className="mut">{label}</span>
      <b style={tone === undefined ? undefined : { color: tone }}>{children}</b>
    </div>
  );
}

function Bar({ value, color }: { readonly value: number; readonly color?: string }): React.JSX.Element {
  return (
    <span className="bar" aria-hidden="true">
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </span>
  );
}

/**
 * Кнопки профиля — модальный слой. Он смонтирован раньше шапки, поэтому
 * подвкладки шапки (L1/R1) остаются над ним, а кнопки раздела под ним молчат.
 */
function ProfileKeys({ actions }: { readonly actions: readonly UiAction[] }): null {
  useScreenActions(actions, true);
  return null;
}

export function PlayerPanel({
  season,
  playerId,
  tab: initialTab = 'overview',
  onOpen,
  onNumber,
  onDevelopment,
  devNote = '',
  onRenew,
  onClose,
}: PlayerPanelProps): React.JSX.Element | null {
  const [tab, setTab] = useState<PlayerTab>(initialTab);
  const numberRef = useRef<HTMLSelectElement>(null);
  const found = find(season.world.clubs, playerId);
  const own = found !== undefined && found.club.id === season.managedClubId;
  const canRenew = own && onRenew !== undefined && found.player.loan === undefined;
  const canNumber = own && onNumber !== undefined;
  const squad = found?.club.squad ?? [];
  const at = squad.findIndex((one) => one.id === playerId);
  const neighbour = (step: number) => {
    const next = squad[(at + step + squad.length) % squad.length];
    if (next !== undefined && onOpen !== undefined) {
      onOpen(next.id);
    }
  };

  const keys = [
    padAction('Y', 'player:renew', t('player.renew'), () => onRenew?.(), canRenew),
    padAction('X', 'player:number', t('player.number'), () => numberRef.current?.focus(), canNumber),
    padAction('RS_LEFT', 'player:prev', t('player.prev'), () => neighbour(-1), squad.length > 1, false),
    padAction('RS_RIGHT', 'player:next', t('player.next'), () => neighbour(1), squad.length > 1, false),
  ];

  if (found === undefined) {
    return <ProfileKeys actions={[]} />;
  }
  const { club, player } = found;
  // Свой игрок известен точно; чужой — тем, что знает скаутская сеть.
  const estimate = own ? undefined : playerEstimate(season, playerId);
  const hidden = estimate !== undefined && estimate.pct < FULL_KNOWLEDGE;
  const stats = season.playerStats.find((row) => row.playerId === playerId);
  const average = stats === undefined ? undefined : averageRating(stats);
  const clubs = new Map(season.world.clubs.map((one) => [one.id, one]));
  const rated = season.fixtures.flatMap((fixture) => {
    const rating = fixture.ratings?.find((one) => one.playerId === playerId);
    return rating === undefined ? [] : [{ fixture, rating }];
  });
  const recent = rated.slice(-RECENT_RATINGS).reverse();
  const bestOf = season.fixtures.filter((fixture) => fixture.playerOfMatch === playerId).length;
  const holders = new Map(club.squad.map((one) => [one.number, one.name]));
  const status =
    player.injuryDaysLeft > 0
      ? t('player.status.injury', { count: player.injuryDaysLeft })
      : player.suspendedMatches > 0
        ? t('player.status.suspended', { count: player.suspendedMatches })
        : player.retiring === true
          ? t('player.status.retiring')
          : t('player.status.fit');
  const potential = estimate === undefined ? String(player.potential) : rangeText(estimate.potential);
  const potentialLow = estimate === undefined ? player.potential : estimate.potential.low;
  const attributeKeys = panelAttributes(player.position);
  const integration = integrationPct(integrationOf(player));
  const showAdapt = estimate === undefined || estimate.pct >= FULL_KNOWLEDGE;
  const moraleLevel = moraleTone(player.morale);

  const numberField = canNumber ? (
    <select
      ref={numberRef}
      className="player-number"
      aria-label={t('player.number')}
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
  ) : (
    (player.number ?? '—')
  );

  const card = (
    <section className="panel profile__card" aria-label={t('player.card')}>
      <PlayerCard player={player} club={club} estimate={estimate}>
        <div className="profile__rows">
          <Row label={t('player.ageLabel')}>{ageText(player.age)}</Row>
          <Row label={t('player.number')}>{numberField}</Row>
          <Row label={t('player.potential')} tone={ratingColor(potentialLow)}>
            {potential}
          </Row>
          <Row label={t('player.value')}>{estimate === undefined ? money(player.value) : moneyRange(estimate.value)}</Row>
          <Row label={t('player.wage')}>{t('player.perWeek', { amount: money(player.contract.wage) })}</Row>
          <Row label={t('player.contract')}>{t('player.untilValue', { season: player.contract.untilSeason })}</Row>
          {own && player.loan === undefined && (
            <Row label={t('player.offers')}>{offersText(player, season.transfer.blocked.includes(player.id))}</Row>
          )}
        </div>
      </PlayerCard>
    </section>
  );

  const attributes = (
    <section className="panel profile__attrs" aria-label={t('player.attributes')}>
      <h3 className="profile__title">{t('player.attributes')}</h3>
      {hidden ? (
        <p className="empty" data-testid="attributes-hidden">
          {t('player.hidden', { pct: estimate.pct })}
        </p>
      ) : (
        <div className="profile__attr-list">
          {attributeKeys.map((key) => {
            const value = player.attributes[key];
            const color = ratingColor(value);
            return (
              <div key={key} className="attr">
                <span className="attr__head">
                  <span>{attributeLabel(key)}</span>
                  <b style={{ color }}>{value}</b>
                </span>
                <Bar value={value} color={color} />
              </div>
            );
          })}
        </div>
      )}
      <h3 className="profile__title">{t('player.traits')}</h3>
      {player.traits.length === 0 ? (
        <p className="empty">{t('player.noTraits')}</p>
      ) : (
        <ul className="profile__traits" data-testid="player-traits">
          {player.traits.map((trait) => (
            <li key={trait} data-trait={trait}>
              <span className="chip">{traitLabel(trait)}</span>
              <span className="mut">
                <span className="sr-only"> — </span>
                {traitEffect(trait)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const seasonPanel = (
    <section className="panel profile__season" aria-label={t('player.season')}>
      <h3 className="profile__title">{t('player.season')}</h3>
      <div className="profile__figures">
        <span>
          <b>{stats?.matches ?? 0}</b>
          <span className="mut">{t('player.matches')}</span>
        </span>
        <span>
          <b>{t('player.goalsAssistsValue', { goals: stats?.goals ?? 0, assists: stats?.assists ?? 0 })}</b>
          <span className="mut">{t('player.goalsAssists')}</span>
        </span>
        <span>
          <b style={average === undefined ? undefined : { color: matchRatingColor(average) }}>
            {average === undefined ? '—' : ratingText(average)}
          </b>
          <span className="mut">{t('player.average')}</span>
        </span>
        <span>
          <b>{bestOf}</b>
          <span className="mut">{t('player.playerOfMatch')}</span>
        </span>
      </div>
      <span className="mut profile__sub">{t('player.recent')}</span>
      <span className="profile__recent">
        {recent.length === 0
          ? '—'
          : recent.map(({ fixture, rating }) => (
              <span
                key={fixture.id}
                className="rating-chip"
                style={{ background: matchRatingColor(rating.rating) }}
                title={dayMonth(fixture.date)}
              >
                {ratingText(rating.rating)}
              </span>
            ))}
      </span>
    </section>
  );

  const moralePanel = own && (
    <section className="panel profile__morale" aria-label={t('player.morale')}>
      <span className="profile__line">
        <h3 className="profile__title">{t('player.morale')}</h3>
        <b className={moraleLevel === 'loss' ? 'bad' : moraleLevel === 'win' ? 'acc' : undefined}>
          {t('player.moraleValue', { value: player.morale, level: t(`prematch.moraleLevel.${moraleLevel}`) })}
        </b>
      </span>
      <ul className="profile__reasons" data-testid="morale-reasons">
        {moraleReasons(season, player.id).map((reason) => (
          <li key={reason.kind} data-up={reason.up}>
            <span className={reason.up ? 'acc' : 'bad'} aria-hidden="true">
              {reason.up ? '▲' : '▼'}
            </span>
            {t(`player.moraleReason.${reason.kind}`)}
          </li>
        ))}
      </ul>
    </section>
  );

  const condition = (
    <section className="panel profile__state" aria-label={t('player.status')}>
      {own && (
        <div>
          <Row label={t('player.integration')}>
            <span data-testid="player-integration">{t('player.percent', { value: integration })}</span>
          </Row>
          <Bar value={integration} />
        </div>
      )}
      {/* Адаптивность чужого игрока — из полного отчёта скаута. */}
      {showAdapt && (
        <Row label={t('player.adaptability')}>
          <span className="stars">{adaptStars(adaptability(player.id))}</span>
        </Row>
      )}
      <Row label={t('player.status')}>{t('player.statusValue', { status, fitness: player.fitness })}</Row>
    </section>
  );

  const statsTab = (
    <section className="panel profile__history" aria-label={t('player.history')}>
      <h3 className="profile__title">{t('player.history')}</h3>
      {rated.length === 0 ? (
        <p className="empty">{t('player.noMatches')}</p>
      ) : (
        <ul className="profile__games">
          {rated
            .slice()
            .reverse()
            .map(({ fixture, rating }) => {
              const rivalId = fixture.homeId === rating.clubId ? fixture.awayId : fixture.homeId;
              return (
                <li key={fixture.id}>
                  <span className="mut">{dayMonth(fixture.date)}</span>
                  <ClubName club={clubs.get(rivalId)} short />
                  {fixture.playerOfMatch === playerId && (
                    <span className="acc" aria-label={t('player.playerOfMatch')}>
                      ★
                    </span>
                  )}
                  <span className="rating-chip" style={{ background: matchRatingColor(rating.rating) }}>
                    {ratingText(rating.rating)}
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </section>
  );

  return (
    <div className="profile" data-testid="player-panel" role="dialog" aria-modal="true" aria-label={t('player.panel', { name: player.name })}>
      <ProfileKeys actions={keys} />
      <ScreenHeader
        section={t('nav.section.squad')}
        onSection={onClose}
        title={t('player.title')}
        plain
        tabs={TABS.map((id) => ({ id, label: t(`player.tab.${id}`) }))}
        tab={tab}
        onTab={(id) => setTab(id as PlayerTab)}
        right={
          squad.length > 1 && onOpen !== undefined ? (
            <span className="profile__nav">
              <button type="button" className="icon-button" aria-label={t('player.prev')} onClick={() => neighbour(-1)}>
                <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
                  <path d="M8 2 3 7l5 5" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
              <button type="button" className="icon-button" aria-label={t('player.next')} onClick={() => neighbour(1)}>
                <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
                  <path d="M6 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
              <span className="mut">{t('player.neighbour')}</span>
            </span>
          ) : undefined
        }
      />
      <div className="profile__body" data-tab={tab}>
        {card}
        {tab === 'overview' && (
          <>
            {attributes}
            <div className="profile__side">
              {seasonPanel}
              {moralePanel}
              {condition}
            </div>
          </>
        )}
        {tab === 'attributes' && (
          <>
            {attributes}
            <div className="profile__side">
              {own && onDevelopment !== undefined ? (
                <DevPlanTile key={player.id} season={season} player={player} note={devNote} onAction={onDevelopment} />
              ) : (
                condition
              )}
            </div>
          </>
        )}
        {tab === 'stats' && (
          <>
            {statsTab}
            <div className="profile__side">
              {seasonPanel}
              {moralePanel}
            </div>
          </>
        )}
      </div>
      <div className="profile__actions">
        {canRenew && (
          <Pill pad="Y" onClick={onRenew}>
            {t('player.renew')}
          </Pill>
        )}
        <Pill pad="B" alt onClick={onClose}>
          {t('common.close')}
        </Pill>
      </div>
    </div>
  );
}
