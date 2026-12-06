/**
 * Контракт с игроком: продление своего или предконтракт с чужим, у которого
 * контракт истекает. Правила ответа — в ядре (`season/renewal.ts`), здесь поля.
 */
import { useState } from 'react';
import type { Club, FreeAgent, Player, SquadRole } from '@core/index';
import {
  freeAgentDemand,
  freeAgentOf,
  freeDemandPct,
  acceptsRole,
  bonusNeeded,
  CONTRACT_YEARS_MAX,
  CONTRACT_YEARS_MIN,
  expectedRole,
  isRenewalBlocked,
  renewalDemand,
  renewalTalkOf,
  SQUAD_ROLES,
  TALK_PATIENCE,
} from '@core/index';
import { dayMonth, money, roleLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import type { GameApi } from '../state/game.ts';
import { Badge, Button, Stat, Tile } from './index.tsx';
import { PlayerCard } from './PlayerPanel.tsx';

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

export function ContractPanel({ game }: { readonly game: GameApi }): React.JSX.Element | null {
  const talk = game.contractTalk;
  if (talk === undefined) {
    return null;
  }
  const agent = talk.kind === 'free' ? freeAgentOf(game.season, talk.playerId) : undefined;
  const owner = game.season.world.clubs.find((club) => club.squad.some((one) => one.id === talk.playerId));
  const player = agent?.player ?? owner?.squad.find((one) => one.id === talk.playerId);
  const buyer = game.season.world.clubs.find((club) => club.id === game.season.managedClubId) as Club;
  return (
    <div className="overlay" data-testid="contract-panel" onClick={game.closeContract}>
      <div
        className="overlay__panel player-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t(`contract.title.${talk.kind}`)}
        onClick={(event) => event.stopPropagation()}
      >
        {/* Подписанный агент уже в составе: панель показывает только итог. */}
        {player === undefined || (talk.kind === 'free' ? agent === undefined : owner === undefined) ? (
          <>
            <p className="empty">{game.contractNote === '' ? t('contract.unavailable') : game.contractNote}</p>
            <div className="screen-header__actions">
              <Button onClick={game.closeContract}>{t('common.close')}</Button>
            </div>
          </>
        ) : (
          <Terms key={player.id} game={game} player={player} owner={owner} agent={agent} buyer={buyer} kind={talk.kind} />
        )}
      </div>
    </div>
  );
}


function Terms({
  game,
  player,
  owner,
  agent,
  buyer,
  kind,
}: {
  readonly game: GameApi;
  readonly player: Player;
  readonly owner: Club | undefined;
  readonly agent: FreeAgent | undefined;
  readonly buyer: Club;
  readonly kind: 'renew' | 'pre' | 'free';
}): React.JSX.Element {
  const renew = kind === 'renew';
  const day = game.season.date;
  const demandOf = (next: SquadRole, clauseOn: boolean) =>
    agent === undefined ? renewalDemand(player, next, clauseOn) : freeAgentDemand(agent, next, clauseOn, day);
  const expected = expectedRole(player, buyer);
  const [role, setRole] = useState<SquadRole>(expected);
  const [years, setYears] = useState(3);
  const [withClause, setWithClause] = useState(false);
  const [clause, setClause] = useState(player.value * 2);
  const demand = demandOf(role, withClause);
  const [wage, setWage] = useState(demand);
  const [bonus, setBonus] = useState(0);
  const talk = renewalTalkOf(game.season, player.id);
  const blocked = isRenewalBlocked(talk, game.season.date);
  const left = TALK_PATIENCE - (talk?.rounds ?? 0);

  return (
    <>
      {owner === undefined ? (
        <h2 className="player-card__name">{player.name}</h2>
      ) : (
        <PlayerCard player={player} club={owner} compact />
      )}
      <p className="screen-header__note">
        {renew
          ? t('contract.title.renew')
          : agent !== undefined
            ? t('contract.note.free', { days: day - agent.since, pct: freeDemandPct(agent, day) })
            : t('contract.note.pre', { club: owner?.name ?? '' })}
        {!blocked && t('contract.patience', { count: left })}
      </p>
      {blocked && talk?.blockedUntil !== undefined ? (
        <p className="empty">{t('contract.blocked', { date: dayMonth(talk.blockedUntil) })}</p>
      ) : (
        <div className="grid">
          <Tile title={t('contract.terms')}>
            <Stat
              label={t('contract.now')}
              value={t('contract.nowValue', {
                wage: money(player.contract.wage),
                season: String(player.contract.untilSeason),
              })}
            />
            <Stat label={t('contract.expectsRole')} value={<Badge>{roleLabel(expected)}</Badge>} />
            <Stat
              label={t('contract.demand')}
              value={
                <span data-testid="contract-demand" data-amount={demand}>
                  {t('contract.perWeek', { amount: money(demand) })}
                </span>
              }
            />
            <label className="field">
              <span className="field__label">{t('contract.role')}</span>
              <select
                className="field__control"
                value={role}
                onChange={(event) => {
                  const next = event.target.value as SquadRole;
                  setRole(next);
                  setWage(demandOf(next, withClause));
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
            <label className="field">
              <span className="field__label">{t('contract.yearsAfter')}</span>
              <select className="field__control" value={years} onChange={(event) => setYears(Number(event.target.value))}>
                {Array.from({ length: CONTRACT_YEARS_MAX - CONTRACT_YEARS_MIN + 1 }, (_, index) => index + CONTRACT_YEARS_MIN).map(
                  (value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ),
                )}
              </select>
            </label>
            <MoneyField label={t('contract.bonus')} value={bonus} step={25_000} onChange={setBonus} />
            {wage < demand && (
              <p className="field__label">
                {t('contract.bonusNeeded', { amount: money(bonusNeeded(demand, wage, years)) })}
              </p>
            )}
            <label className="field">
              <span className="field__label">
                <input
                  type="checkbox"
                  checked={withClause}
                  onChange={(event) => {
                    setWithClause(event.target.checked);
                    setWage(demandOf(role, event.target.checked));
                  }}
                />{' '}
                {t('contract.clauseToggle')}
              </span>
            </label>
            {withClause && <MoneyField label={t('contract.clause')} value={clause} step={250_000} onChange={setClause} />}
            <Button
              variant="primary"
              onClick={() => game.submitContract({ wage, years, role, bonus, ...(withClause ? { releaseClause: clause } : {}) })}
            >
              {renew ? t('contract.submit.renew') : agent !== undefined ? t('contract.submit.free') : t('contract.submit.pre')}
            </Button>
          </Tile>
        </div>
      )}
      <p className="screen-header__note" data-testid="contract-note">
        {game.contractNote === '' ? t('contract.hint') : game.contractNote}
      </p>
      <div className="screen-header__actions">
        <Button onClick={game.closeContract}>{t('common.close')}</Button>
      </div>
    </>
  );
}
