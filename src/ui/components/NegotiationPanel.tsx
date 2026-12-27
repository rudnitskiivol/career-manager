/**
 * Переговоры о покупке или аренде, как в FC: слева игрок, в центре ответ
 * клуба или агента и условия строками «◄ значение ►», справа терпение и
 * ставки. Шаг 1 — сумма с клубом-владельцем, шаг 2 — контракт с игроком.
 * Правила торга — в ядре (`transfer/talks.ts`), здесь только поля.
 */
import { useState } from 'react';
import type { Club, Player, SquadRole } from '@core/index';
import {
  acceptsRole,
  adaptability,
  bondOf,
  bonusNeeded,
  clubAsk,
  CONTRACT_YEARS_MAX,
  CONTRACT_YEARS_MIN,
  daysToIntegrate,
  expectedRole,
  FULL_KNOWLEDGE,
  isBlocked,
  playerDemand,
  playerEstimate,
  SELL_ON_OPTIONS,
  SQUAD_ROLES,
  startIntegration,
  talkFor,
  TALK_PATIENCE,
} from '@core/index';
import { adaptStars, bondLabel, dayMonth, integrationPct, money, moneyRange, roleLabel, transferKindLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { roleOf } from '../screens/SquadHubScreen.tsx';
import { MoneyRow } from './ContractPanel.tsx';
import { Crest } from './Crest.tsx';
import { PlayerCard } from './PlayerPanel.tsx';
import { Pill, ScreenHeader, ValueRow } from './Shell.tsx';

/** Кнопки переговоров — модальный слой: кнопки экрана под панелью молчат. */
function TalkKeys({
  submit,
  submitLabel,
  counter,
  counterLabel,
}: {
  readonly submit: (() => void) | undefined;
  readonly submitLabel: string;
  readonly counter?: (() => void) | undefined;
  readonly counterLabel?: string;
}): null {
  useScreenActions(
    [
      padAction('Y', 'talk:submit', submitLabel, () => submit?.(), submit !== undefined),
      padAction('X', 'talk:counter', counterLabel ?? '', () => counter?.(), counter !== undefined),
    ],
    true,
  );
  return null;
}

export function NegotiationPanel({ game }: { readonly game: GameApi }): React.JSX.Element | null {
  const negotiation = game.negotiation;
  if (negotiation === undefined) {
    return null;
  }
  const { season } = game;
  const buyer = season.world.clubs.find((club) => club.id === season.managedClubId) as Club;
  const seller = season.world.clubs.find((club) => club.squad.some((one) => one.id === negotiation.playerId));
  const player = seller?.squad.find((one) => one.id === negotiation.playerId);
  // Подписанный игрок уже в составе покупателя: экран показывает только итог.
  const done = player === undefined || seller === undefined || seller.id === buyer.id;
  return (
    <div className="talks" data-testid="negotiation-panel" role="dialog" aria-modal="true" aria-label={t('contract.talks')}>
      {done ? (
        <>
          <TalkKeys submit={undefined} submitLabel={t('contract.makeOffer')} />
          <ScreenHeader section={t('nav.section.transfers')} title={t('contract.talks')} plain />
          <p className="talks__reply" data-tone="win" data-testid="talk-note" role="status">
            {game.talkNote === '' ? t('contract.unavailable') : game.talkNote}
          </p>
          <div className="pills talks__pills">
            <Pill pad="B" alt onClick={game.closeTalk}>
              {t('common.close')}
            </Pill>
          </div>
        </>
      ) : (
        <Steps key={player.id} game={game} player={player} seller={seller} buyer={buyer} />
      )}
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
  const roles = SQUAD_ROLES.filter((one) => acceptsRole(player, buyer, one));
  const [role, setRole] = useState<SquadRole>(expected);
  const [years, setYears] = useState(3);
  const [withClause, setWithClause] = useState(false);
  const [clause, setClause] = useState(player.value * 2);
  const clauseOn = withClause && kind === 'buy';
  const demand = playerDemand(player, role, clauseOn);
  const [wage, setWage] = useState(demand);
  const [bonus, setBonus] = useState(0);
  const left = TALK_PATIENCE - (live?.rounds ?? 0);
  // Вживание у нас: старт по языку, срок — на одних тренировках, матчи ускорят.
  const start = startIntegration(game.season.world, player, buyer.id);
  const known = estimate === undefined || estimate.pct >= FULL_KNOWLEDGE;

  const counterFee = live?.counterFee;
  const bid = () => game.bid(fee, sellOn);
  const acceptCounter =
    stage === 'club' && !blocked && counterFee !== undefined
      ? () => game.bid(counterFee, live?.counterSellOnPct ?? 0)
      : undefined;
  const sign = () => game.sign({ wage, years, role, bonus, ...(clauseOn ? { releaseClause: clause } : {}) });
  const submit = blocked ? undefined : stage === 'player' ? sign : bid;
  const submitLabel = t(stage === 'player' ? 'contract.offerContract' : 'contract.makeOffer');
  const counterLabel = counterFee === undefined ? '' : t('contract.acceptCounter', { amount: money(counterFee) });

  const pickRole = (step: number) => {
    const next = roles[(roles.indexOf(role) + step + roles.length) % roles.length] ?? role;
    setRole(next);
    setWage(playerDemand(player, next, clauseOn));
  };
  const toggleClause = (on: boolean) => {
    setWithClause(on);
    setWage(playerDemand(player, role, on && kind === 'buy'));
  };
  const pickSellOn = (step: number) => {
    const options: readonly number[] = SELL_ON_OPTIONS;
    const index = options.indexOf(sellOn);
    setSellOn(options[(index + step + options.length) % options.length] ?? 0);
  };

  const room = t('contract.wageRoom', { amount: money(buyer.budget.wage) });
  const note = game.talkNote;
  const tone = blocked ? 'loss' : note === '' ? undefined : stage === 'player' ? 'win' : 'draw';

  return (
    <>
      <TalkKeys submit={submit} submitLabel={submitLabel} counter={acceptCounter} counterLabel={counterLabel} />
      <ScreenHeader
        section={t('nav.section.transfers')}
        title={t('contract.talks')}
        plain
        tabs={[
          { id: 'club', label: t('contract.tab.club') },
          { id: 'player', label: t('contract.tab.player') },
        ]}
        tab={stage === 'player' ? 'player' : 'club'}
        right={
          <span className="mut talks__kind">
            {t('contract.headLine', { kind: transferKindLabel(kind), club: seller.name })}
          </span>
        }
      />
      <div className="talks__body">
        <section className="panel talks__player" aria-label={t('player.card')}>
          <PlayerCard player={player} club={seller} estimate={estimate} />
          <div className="profile__rows">
            {player.injuryDaysLeft > 0 && (
              <span className="prow" data-testid="talk-injury">
                <span className="mut">{t('player.status')}</span>
                <b className="bad">{t('player.status.injury', { count: player.injuryDaysLeft })}</b>
              </span>
            )}
            <span className="prow">
              <span className="mut">{t('contract.value')}</span>
              <b>{estimate === undefined ? money(player.value) : moneyRange(estimate.value)}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('contract.roleThere')}</span>
              <b>{roleLabel(roleOf(player, seller))}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('player.contract')}</span>
              <b>{t('player.untilValue', { season: player.contract.untilSeason })}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('contract.integrationLabel')}</span>
              <b>
                {t('contract.integrationValue', {
                  bond: bondLabel(bondOf(game.season.world, player.nationality, buyer.id)),
                  pct: integrationPct(start),
                })}
              </b>
            </span>
          </div>
          <p className="dim talks__note" data-testid="talk-integration">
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
        </section>

        <section className="talks__center" aria-label={t('contract.terms')}>
          <div className="talks__club">
            <Crest club={seller} size={40} />
            <span className="talks__clubname">
              <b>{seller.name}</b>
              <span className="mut">
                {t(stage === 'player' ? 'contract.stepPlayer' : 'contract.stepClub')}
              </span>
            </span>
          </div>
          <p className="talks__reply" data-tone={tone} data-testid="talk-note" role="status">
            {note === '' ? t(kind === 'loan' ? 'contract.talkHintLoan' : 'contract.talkHint') : note}
          </p>
          {blocked && live?.blockedUntil !== undefined ? (
            <p className="talks__reply" data-tone="loss">
              {t('contract.talksBlocked', { date: dayMonth(live.blockedUntil) })}
            </p>
          ) : stage === 'club' ? (
            <div className="talks__rows">
              <MoneyRow
                label={t(kind === 'loan' ? 'contract.feeLoan' : 'contract.fee')}
                note={t('contract.budgetNote', { amount: money(buyer.budget.transfer) })}
                value={fee}
                step={25_000}
                onChange={setFee}
              />
              {kind === 'buy' && (
                <ValueRow
                  label={t('contract.sellOn')}
                  note={t('contract.sellOnNote')}
                  value={sellOn === 0 ? t('contract.noSellOn') : t('contract.pct', { pct: sellOn })}
                  onPrev={() => pickSellOn(-1)}
                  onNext={() => pickSellOn(1)}
                />
              )}
            </div>
          ) : (
            <div className="talks__rows">
              <ValueRow
                label={t('contract.role')}
                note={t('contract.expectsValue', { role: roleLabel(expected) })}
                value={roleLabel(role)}
                onPrev={() => pickRole(-1)}
                onNext={() => pickRole(1)}
                disabled={roles.length <= 1}
              />
              <MoneyRow label={t('contract.wage')} note={room} value={wage} step={500} onChange={setWage} />
              {kind === 'buy' && (
                <ValueRow
                  label={t('contract.years')}
                  note={t('contract.yearsNote')}
                  value={t('contract.seasons', { count: years })}
                  onPrev={() => setYears(years <= CONTRACT_YEARS_MIN ? CONTRACT_YEARS_MAX : years - 1)}
                  onNext={() => setYears(years >= CONTRACT_YEARS_MAX ? CONTRACT_YEARS_MIN : years + 1)}
                />
              )}
              <MoneyRow label={t('contract.bonus')} note={t('contract.bonusNote')} value={bonus} step={25_000} onChange={setBonus} />
              {kind === 'buy' &&
                (withClause ? (
                  <MoneyRow
                    label={t('contract.clause')}
                    note={t('contract.clauseNote')}
                    value={clause}
                    step={250_000}
                    onChange={(value) => (value === 0 ? toggleClause(false) : setClause(value))}
                  />
                ) : (
                  <ValueRow
                    label={t('contract.clause')}
                    note={t('contract.clauseNote')}
                    value={t('contract.noClause')}
                    onPrev={() => toggleClause(true)}
                    onNext={() => toggleClause(true)}
                  />
                ))}
            </div>
          )}
          <div className="pills talks__pills">
            {submit !== undefined && (
              <Pill pad="Y" primary onClick={submit}>
                {submitLabel}
              </Pill>
            )}
            {acceptCounter !== undefined && (
              <Pill pad="X" alt onClick={acceptCounter}>
                {counterLabel}
              </Pill>
            )}
            {live !== undefined && !blocked && (
              <Pill alt onClick={game.cancelNegotiation}>
                {t('contract.cancel')}
              </Pill>
            )}
            <Pill pad="B" alt onClick={game.closeTalk}>
              {t('common.close')}
            </Pill>
          </div>
        </section>

        <aside className="panel talks__side" aria-label={t('contract.bidsTitle')}>
          <h3 className="hub-side__title">{t('contract.bidsTitle')}</h3>
          <span className="talks__patience" aria-hidden="true">
            {Array.from({ length: TALK_PATIENCE }, (_, index) => (
              <i key={index} data-on={index < left && !blocked ? '' : undefined} />
            ))}
          </span>
          <span className="mut">
            {blocked || left <= 0 ? t('contract.patienceOut') : t('contract.patienceLeftBids', { count: left })}
          </span>
          {counterFee !== undefined && stage === 'club' && (
            <span className="prow">
              <span className="mut">{t('contract.counter')}</span>
              <b className="warn">
                {money(counterFee)}
                {(live?.counterSellOnPct ?? 0) > 0 && ` + ${t('contract.pct', { pct: live?.counterSellOnPct ?? 0 })}`}
              </b>
            </span>
          )}
          {/* Запрос по зарплате известен заранее: незачем торговаться за того, кого не потянет ведомость. */}
          {stage === 'club' && !blocked && (
            <span className="prow" data-testid="talk-wage-demand">
              <span className="mut">{t('contract.wageAhead')}</span>
              <b className={demand > buyer.budget.wage ? 'bad' : undefined}>
                {t('contract.perWeek', { amount: money(demand) })}
              </b>
            </span>
          )}
          {stage === 'club' && !blocked && <span className="mut">{room}</span>}
          {stage === 'player' && (
            <>
              <span className="prow">
                <span className="mut">{t('contract.agreedFee')}</span>
                <b>{money(live?.agreedFee ?? 0)}</b>
              </span>
              <span className="prow">
                <span className="mut">{t('contract.demand')}</span>
                <b>{t('contract.perWeek', { amount: money(demand) })}</b>
              </span>
              {wage < demand && (
                <p className="dim talks__note">
                  {t('contract.bonusNeeded', { amount: money(bonusNeeded(demand, wage, kind === 'buy' ? years : 1)) })}
                </p>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}
