/**
 * Панель переговоров: шаг 1 — сумма с клубом-владельцем, шаг 2 — контракт с
 * игроком. Правила торга — в ядре (`transfer/talks.ts`), здесь только поля.
 */
import { useState } from 'react';
import type { Club, Player, SquadRole } from '@core/index';
import {
  adaptability,
  bondOf,
  daysToIntegrate,
  FULL_KNOWLEDGE,
  startIntegration,
  acceptsRole,
  bonusNeeded,
  clubAsk,
  CONTRACT_YEARS_MAX,
  CONTRACT_YEARS_MIN,
  expectedRole,
  isBlocked,
  playerDemand,
  playerEstimate,
  SELL_ON_OPTIONS,
  SQUAD_ROLES,
  talkFor,
  TALK_PATIENCE,
} from '@core/index';
import { adaptStars, bondLabel, dayMonth, integrationPct, money, moneyRange, roleLabel, transferKindLabel } from '../format.ts';
import type { GameApi } from '../state/game.ts';
import { Badge, Button, Stat, Tile } from './index.tsx';
import { PlayerCard } from './PlayerPanel.tsx';
import { t } from '../i18n/index.ts';

function MoneyField({
  label,
  value,
  step,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly step: number;
  readonly onChange: (value: number) => void;
}): React.JSX.Element {
  return (
    <label className="field">
      <span className="field__label">{t('contract.moneyField', { label, amount: money(value) })}</span>
      <input
        className="field__control"
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(event) => onChange(Math.max(Math.trunc(Number(event.target.value) || 0), 0))}
      />
    </label>
  );
}

export function NegotiationPanel({ game }: { readonly game: GameApi }): React.JSX.Element | null {
  const negotiation = game.negotiation;
  const { season } = game;
  const seller = season.world.clubs.find((club) => club.squad.some((one) => one.id === negotiation?.playerId));
  const player = seller?.squad.find((one) => one.id === negotiation?.playerId);
  const buyer = season.world.clubs.find((club) => club.id === season.managedClubId) as Club;
  if (negotiation === undefined) {
    return null;
  }
  return (
    <div className="overlay" data-testid="negotiation-panel" onClick={game.closeTalk}>
      <div
        className="overlay__panel player-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('contract.talks')}
        onClick={(event) => event.stopPropagation()}
      >
        {player === undefined || seller === undefined ? (
          <>
            <p className="empty">{game.talkNote === '' ? t('contract.unavailable') : game.talkNote}</p>
            <div className="screen-header__actions">
              <Button onClick={game.closeTalk}>{t('common.close')}</Button>
            </div>
          </>
        ) : (
          <Steps game={game} player={player} seller={seller} buyer={buyer} />
        )}
      </div>
    </div>
  );
}

function Steps({
  game,
  player,
  seller,
  buyer,
}: {
  readonly game: GameApi;
  readonly player: Player;
  readonly seller: Club;
  readonly buyer: Club;
}): React.JSX.Element {
  const kind = game.negotiation?.kind ?? 'buy';
  const talk = talkFor(game.season, player.id);
  const live = talk !== undefined && talk.kind === kind ? talk : undefined;
  const blocked = live !== undefined && isBlocked(live, game.season.date);
  const stage = live === undefined || (live.stage === 'failed' && !blocked) ? 'club' : live.stage;
  const ask = clubAsk(kind, player, seller, 0);
  const estimate = playerEstimate(game.season, player.id);

  const [fee, setFee] = useState(live?.counterFee ?? Math.trunc((ask * 85) / 100 / 25_000) * 25_000);
  const [sellOn, setSellOn] = useState<number>(live?.sellOnPct ?? 0);
  const expected = expectedRole(player, buyer);
  const [role, setRole] = useState<SquadRole>(expected);
  const [years, setYears] = useState(3);
  const [withClause, setWithClause] = useState(false);
  const [clause, setClause] = useState(player.value * 2);
  const demand = playerDemand(player, role, withClause && kind === 'buy');
  const [wage, setWage] = useState(demand);
  const [bonus, setBonus] = useState(0);
  const roundsLeft = TALK_PATIENCE - (live?.rounds ?? 0);
  // Вживание у нас: старт по языку, срок — на одних тренировках, матчи ускорят.
  const start = startIntegration(game.season.world, player, buyer.id);
  const known = estimate === undefined || estimate.pct >= FULL_KNOWLEDGE;

  return (
    <>
      <PlayerCard player={player} club={seller} estimate={estimate} compact />
      <p className="screen-header__note">
        {t(stage === 'player' ? 'contract.step.player' : 'contract.step.club', {
          kind: transferKindLabel(kind),
          club: seller.name,
        })}
        {!blocked && t('contract.bids', { count: roundsLeft })}
      </p>

      <p className="screen-header__note" data-testid="talk-integration">
        {t('contract.integration', {
          bond: bondLabel(bondOf(game.season.world, player.nationality, buyer.id)),
          pct: integrationPct(start),
        })}
        {known
          ? t('contract.adaptKnown', {
              stars: adaptStars(adaptability(player.id)),
              days: daysToIntegrate(player, start),
            })
          : t('contract.adaptUnknown')}
      </p>

      {blocked && live?.blockedUntil !== undefined && (
        <p className="empty">{t('contract.talksBlocked', { date: dayMonth(live.blockedUntil) })}</p>
      )}

      {stage === 'club' && !blocked && (
        <div className="grid">
          <Tile title={t('contract.offerTitle')}>
            <Stat
              label={t('contract.value')}
              value={estimate === undefined ? money(player.value) : moneyRange(estimate.value)}
            />
            {live?.counterFee !== undefined && <Stat label={t('contract.counter')} value={money(live.counterFee)} />}
            <MoneyField label={t('contract.fee')} value={fee} step={25_000} onChange={setFee} />
            {kind === 'buy' && (
              <label className="field">
                <span className="field__label">{t('contract.sellOn')}</span>
                <select
                  className="field__control"
                  value={sellOn}
                  onChange={(event) => setSellOn(Number(event.target.value))}
                >
                  {SELL_ON_OPTIONS.map((pct) => (
                    <option key={pct} value={pct}>
                      {pct === 0 ? t('contract.noSellOn') : t('contract.pct', { pct })}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button variant="primary" onClick={() => game.bid(fee, sellOn)}>
              {t('contract.makeOffer')}
            </Button>
            {live?.counterFee !== undefined && (
              <Button onClick={() => game.bid(live.counterFee as number, live.counterSellOnPct ?? 0)}>
                {t('contract.acceptCounter', { amount: money(live.counterFee) })}
              </Button>
            )}
          </Tile>
        </div>
      )}

      {stage === 'player' && !blocked && (
        <div className="grid">
          <Tile title={t('contract.contractTitle')}>
            <Stat label={t('contract.agreedFee')} value={money(live?.agreedFee ?? 0)} />
            <Stat label={t('contract.expectsRole')} value={<Badge>{roleLabel(expected)}</Badge>} />
            <Stat label={t('contract.demand')} value={t('contract.perWeek', { amount: money(demand) })} />
            <label className="field">
              <span className="field__label">{t('contract.role')}</span>
              <select
                className="field__control"
                value={role}
                onChange={(event) => {
                  const next = event.target.value as SquadRole;
                  setRole(next);
                  setWage(playerDemand(player, next, withClause && kind === 'buy'));
                }}
              >
                {SQUAD_ROLES.filter((one) => acceptsRole(player, buyer, one)).map((one) => (
                  <option key={one} value={one}>
                    {roleLabel(one)}
                  </option>
                ))}
              </select>
            </label>
            <MoneyField label={t('contract.wage')} value={wage} step={500} onChange={setWage} />
            {kind === 'buy' && (
              <label className="field">
                <span className="field__label">{t('contract.years')}</span>
                <select
                  className="field__control"
                  value={years}
                  onChange={(event) => setYears(Number(event.target.value))}
                >
                  {Array.from({ length: CONTRACT_YEARS_MAX - CONTRACT_YEARS_MIN + 1 }, (_, index) => index + CONTRACT_YEARS_MIN).map(
                    (value) => (
                      <option key={value} value={value}>
                        {t('contract.seasons', { count: value })}
                      </option>
                    ),
                  )}
                </select>
              </label>
            )}
            <MoneyField label={t('contract.bonus')} value={bonus} step={25_000} onChange={setBonus} />
            {wage < demand && (
              <p className="field__label">
                {t('contract.bonusNeeded', { amount: money(bonusNeeded(demand, wage, kind === 'buy' ? years : 1)) })}
              </p>
            )}
            {kind === 'buy' && (
              <>
                <label className="field">
                  <span className="field__label">
                    <input
                      type="checkbox"
                      checked={withClause}
                      onChange={(event) => {
                        setWithClause(event.target.checked);
                        setWage(playerDemand(player, role, event.target.checked));
                      }}
                    />{' '}
                    {t('contract.clauseToggle')}
                  </span>
                </label>
                {withClause && (
                  <MoneyField label={t('contract.clause')} value={clause} step={250_000} onChange={setClause} />
                )}
              </>
            )}
            <Button
              variant="primary"
              onClick={() =>
                game.sign({ wage, years, role, bonus, ...(withClause && kind === 'buy' ? { releaseClause: clause } : {}) })
              }
            >
              {t('contract.offerContract')}
            </Button>
          </Tile>
        </div>
      )}

      <p className="screen-header__note" data-testid="talk-note">
        {game.talkNote === ''
          ? t('contract.talkHint')
          : game.talkNote}
      </p>
      <div className="screen-header__actions">
        {live !== undefined && !blocked && <Button onClick={game.cancelNegotiation}>{t('contract.cancel')}</Button>}
        <Button onClick={game.closeTalk}>{t('common.close')}</Button>
      </div>
    </>
  );
}
