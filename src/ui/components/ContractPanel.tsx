/**
 * Контракт с игроком, как переговоры FC: слева игрок и его ожидания, в центре
 * ответ агента и условия строками «◄ значение ►», справа терпение и запрос.
 * Продление своего, предконтракт с чужим и свободный агент — один экран.
 * Правила ответа — в ядре (`season/renewal.ts`), здесь только поля.
 */
import { useState } from 'react';
import type { Club, FreeAgent, Player, SquadRole } from '@core/index';
import {
  acceptsRole,
  bonusNeeded,
  CONTRACT_YEARS_MAX,
  CONTRACT_YEARS_MIN,
  expectedRole,
  freeAgentDemand,
  freeAgentOf,
  freeDemandPct,
  isRenewalBlocked,
  renewalDemand,
  renewalTalkOf,
  SQUAD_ROLES,
  TALK_PATIENCE,
} from '@core/index';
import { dayMonth, money, moneyExact, moraleTone, roleLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { PlayerCard } from './PlayerPanel.tsx';
import { Pill, ScreenHeader, ValueRow } from './Shell.tsx';

/** Деньги строкой FC: «◄ сумма ►» и поле, куда сумму можно вписать. */
export function MoneyRow({
  label,
  note,
  value,
  step,
  onChange,
  testId,
  exact = false,
}: {
  readonly label: string;
  readonly note?: string;
  readonly value: number;
  readonly step: number;
  readonly onChange: (value: number) => void;
  readonly testId?: string;
  /** Сумма до евро: в торге шаг мельче, чем видно в «1,4 млн». */
  readonly exact?: boolean;
}): React.JSX.Element {
  // Шаг растёт с суммой: 25 тыс. на ставке в 30 млн — сотни нажатий.
  const stride = value >= step * 400 ? step * 10 : step;
  // Шаг мельче тысячи — сумма до евро, иначе соседние значения выглядят одинаково.
  const shown = exact || step < 1000 ? moneyExact(value) : money(value);
  return (
    <div className="vrow talks__money" data-testid={testId}>
      <span className="vrow__label">
        {label}
        {note !== undefined && <span className="vrow__note">{note}</span>}
      </span>
      <span className="vrow__control">
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.prevValue', { label })}
          onClick={() => onChange(Math.max(value - stride, 0))}
        >
          ◄
        </button>
        <span className="talks__amount">
          <input
            className="talks__input"
            type="number"
            min={0}
            step={step}
            value={value}
            aria-label={t('contract.moneyField', { label, amount: shown })}
            onChange={(event) => onChange(Math.max(Math.trunc(Number(event.target.value) || 0), 0))}
          />
          {/* Сумма видна по-человечески; сырое число — только пока поле в фокусе для ввода. */}
          <b className="talks__shown" aria-hidden="true">
            {shown}
          </b>
        </span>
        <button
          type="button"
          className="arr"
          tabIndex={-1}
          aria-label={t('shell.nextValue', { label })}
          onClick={() => onChange(value + stride)}
        >
          ►
        </button>
      </span>
    </div>
  );
}

/** Кнопки переговоров — модальный слой: кнопки раздела под ним молчат. */
function TalkKeys({ submit, label }: { readonly submit: (() => void) | undefined; readonly label: string }): null {
  useScreenActions([padAction('Y', 'contract:submit', label, () => submit?.(), submit !== undefined)], true);
  return null;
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
  const gone = player === undefined || (talk.kind === 'free' ? agent === undefined : owner === undefined);
  return (
    <div className="talks" data-testid="contract-panel" role="dialog" aria-modal="true" aria-label={t(`contract.title.${talk.kind}`)}>
      {gone ? (
        <>
          <TalkKeys submit={undefined} label={t(`contract.submit.${talk.kind}`)} />
          <ScreenHeader
            section={t(talk.kind === 'renew' ? 'nav.section.squad' : 'nav.section.transfers')}
            title={t(`contract.title.${talk.kind}`)}
            plain
          />
          {/* Подписанный агент уже в составе: экран показывает только итог. */}
          <p className="talks__reply" data-tone="win">
            {game.contractNote === '' ? t('contract.unavailable') : game.contractNote}
          </p>
          <div className="pills talks__pills">
            <Pill pad="B" alt onClick={game.closeContract}>
              {t('common.close')}
            </Pill>
          </div>
        </>
      ) : (
        <Terms key={player.id} game={game} player={player} owner={owner} agent={agent} buyer={buyer} kind={talk.kind} />
      )}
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
  const day = game.season.date;
  const demandOf = (next: SquadRole, clauseOn: boolean) =>
    agent === undefined ? renewalDemand(player, next, clauseOn) : freeAgentDemand(agent, next, clauseOn, day);
  const expected = expectedRole(player, buyer);
  const roles = SQUAD_ROLES.filter((one) => acceptsRole(player, buyer, one));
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
  const submitLabel = t(`contract.submit.${kind}`);
  // При продлении нынешняя зарплата уже в ведомости: свободно место вместе с ней.
  const room = buyer.budget.wage + (kind === 'renew' ? player.contract.wage : 0);
  const submit = () => game.submitContract({ wage, years, role, bonus, ...(withClause ? { releaseClause: clause } : {}) });
  const pickRole = (step: number) => {
    const next = roles[(roles.indexOf(role) + step + roles.length) % roles.length] ?? role;
    setRole(next);
    setWage(demandOf(next, withClause));
  };
  const toggleClause = (on: boolean) => {
    setWithClause(on);
    setWage(demandOf(role, on));
  };
  const note =
    kind === 'renew'
      ? undefined
      : agent !== undefined
        ? t('contract.note.free', { days: day - agent.since, pct: freeDemandPct(agent, day) })
        : t('contract.note.pre', { club: owner?.name ?? '' });
  const reply = game.contractNote;
  const tone = reply === '' ? undefined : reply === t('player.renewalReply.signed') ? 'win' : 'draw';
  const mood = moraleTone(player.morale);

  return (
    <>
      <TalkKeys submit={blocked ? undefined : submit} label={submitLabel} />
      <ScreenHeader
        section={t(kind === 'renew' ? 'nav.section.squad' : 'nav.section.transfers')}
        title={t(`contract.title.${kind}`)}
        plain
        right={note === undefined ? undefined : <span className="mut talks__kind">{note}</span>}
      />
      <div className="talks__body">
        <section className="panel talks__player" aria-label={t('player.card')}>
          {owner === undefined ? (
            <h2 className="player-card__name">{player.name}</h2>
          ) : (
            <PlayerCard player={player} club={owner} />
          )}
          <div className="profile__rows">
            <span className="prow">
              <span className="mut">{t('contract.now')}</span>
              <b>
                {t('contract.nowValue', {
                  wage: money(player.contract.wage),
                  season: String(player.contract.untilSeason),
                })}
              </b>
            </span>
            <span className="prow">
              <span className="mut">{t('contract.expectsRole')}</span>
              <b>{roleLabel(expected)}</b>
            </span>
            <span className="prow">
              <span className="mut">{t('player.morale')}</span>
              <b className={mood === 'loss' ? 'bad' : mood === 'win' ? 'acc' : undefined}>
                {t('player.moraleValue', { value: player.morale, level: t(`squadHub.mood.${mood}`) })}
              </b>
            </span>
            <span className="prow">
              <span className="mut">{t('player.ageLabel')}</span>
              <b>{t('player.age', { count: player.age })}</b>
            </span>
          </div>
        </section>
        <section className="talks__center" aria-label={t('contract.terms')}>
          <p className="talks__reply" data-tone={tone} data-testid="contract-note" role="status">
            {reply === '' ? t('contract.agentSays', { role: roleLabel(expected), amount: moneyExact(demand) }) : reply}
          </p>
          {blocked && talk?.blockedUntil !== undefined ? (
            <p className="talks__reply" data-tone="loss">
              {t('contract.blocked', { date: dayMonth(talk.blockedUntil) })}
            </p>
          ) : (
            <>
              <div className="talks__rows">
                <ValueRow
                  label={t('contract.role')}
                  note={t('contract.expectsValue', { role: roleLabel(expected) })}
                  value={roleLabel(role)}
                  onPrev={() => pickRole(-1)}
                  onNext={() => pickRole(1)}
                  disabled={roles.length <= 1}
                />
                <MoneyRow label={t('contract.wage')} note={t('contract.wageRoom', { amount: money(room) })} value={wage} step={500} onChange={setWage} />
                <ValueRow
                  label={t('contract.years')}
                  note={t('contract.yearsNote')}
                  value={t('contract.seasons', { count: years })}
                  onPrev={() => setYears(years <= CONTRACT_YEARS_MIN ? CONTRACT_YEARS_MAX : years - 1)}
                  onNext={() => setYears(years >= CONTRACT_YEARS_MAX ? CONTRACT_YEARS_MIN : years + 1)}
                />
                <MoneyRow label={t('contract.bonus')} note={t('contract.bonusNote')} value={bonus} step={25_000} onChange={setBonus} />
                {withClause ? (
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
                )}
              </div>
              <div className="pills talks__pills">
                <Pill pad="Y" primary onClick={submit}>
                  {submitLabel}
                </Pill>
                <Pill pad="B" alt onClick={game.closeContract}>
                  {t('common.close')}
                </Pill>
              </div>
            </>
          )}
        </section>
        <aside className="panel talks__side" aria-label={t('contract.patienceTitle')}>
          <h3 className="hub-side__title">{t('contract.patienceTitle')}</h3>
          <span className="talks__patience" aria-hidden="true">
            {Array.from({ length: TALK_PATIENCE }, (_, index) => (
              <i key={index} data-on={index < left && !blocked ? '' : undefined} />
            ))}
          </span>
          <span className="mut">
            {blocked || left <= 0 ? t('contract.patienceOut') : t('contract.patienceLeft', { count: left })}
          </span>
          <span className="prow">
            <span className="mut">{t('contract.demand')}</span>
            <b data-testid="contract-demand" data-amount={demand}>
              {t('contract.perWeek', { amount: moneyExact(demand) })}
            </b>
          </span>
          {wage < demand && (
            <p className="dim talks__note">{t('contract.bonusNeeded', { amount: money(bonusNeeded(demand, wage, years)) })}</p>
          )}
          <p className="dim talks__note">{t('contract.hint')}</p>
        </aside>
      </div>
    </>
  );
}
