/**
 * «Результаты поиска» как в FC: карточки игроков в две колонки, подвкладки
 * L1/R1 по линиям, справа выбранный — с диапазонами по знанию скаутов.
 * Свободные агенты — тот же экран со статусом «свободные агенты».
 */
import { useState } from 'react';
import type { Club, Estimate, FreeAgent, JoinLevel, MarketEntry, MarketSort, Player, SeasonState } from '@core/index';
import {
  divisionOf,
  entryEstimate,
  expectedRole,
  freeAgentDemand,
  freeAgentEstimate,
  FULL_KNOWLEDGE,
  isExpiring,
  joinLevel,
  loanRefusal,
  preContractDay,
  preContractOf,
  reportDaysLeft,
  scoutedSearch,
  windowAt,
} from '@core/index';
import { Flag, Portrait } from '../components/Identity.tsx';
import { Pill, ScreenHeader, ValueRow } from '../components/Shell.tsx';
import { attributeLabel, money, moneyRange, positionLabel, rangeText } from '../format.ts';
import { dataName, useI18n } from '../i18n/index.ts';
import { nameParts } from '../names.ts';
import { panelAttributes, ratingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import type { SearchGroup } from '../state/search.ts';
import { freeAgentsFor, lineOf, marketFilter, setSearch, useSearch } from '../state/search.ts';
import { filterSummary } from './TransferSearchScreen.tsx';

const GROUPS: readonly SearchGroup[] = ['all', 'att', 'mid', 'def', 'gk'];
const SORTS: readonly MarketSort[] = ['overall', 'potential', 'price', 'age'];
/** Порция выдачи: рынок из тысяч игроков листается кнопкой «Показать ещё». */
const PAGE = 24;

/** Игрок выдачи: с рынка (есть клуб) или свободный агент. */
export interface Target {
  readonly player: Player;
  readonly club: Club | undefined;
  readonly estimate: Estimate;
  readonly agent?: FreeAgent;
}

/** Пойдёт ли игрок к нам; undefined — вопрос не стоит: свободный агент или свой. */
export function joinOf(season: SeasonState, target: Target): JoinLevel | undefined {
  const buyer = season.world.clubs.find((one) => one.id === season.managedClubId);
  return buyer === undefined || target.club === undefined || target.club.id === buyer.id
    ? undefined
    : joinLevel(season.world, target.club, buyer, target.player);
}

/** Карточка игрока в выдаче, как в FC: портрет, имя в две строки, рейтинг. */
export function TargetCard({
  target,
  selected,
  refuses = false,
  onPick,
}: {
  readonly target: Target;
  readonly selected: boolean;
  /** К нам не пойдёт: карточка приглушена, чтобы не тратить на него скаута. */
  readonly refuses?: boolean;
  readonly onPick: () => void;
}): React.JSX.Element {
  const { t } = useI18n();
  const { player, club, estimate } = target;
  const { first, last } = nameParts(player.name);
  const overall = rangeText(estimate.overall);
  return (
    <button
      type="button"
      className="pc"
      data-refuses={refuses ? '' : undefined}
      aria-pressed={selected}
      aria-label={`${player.name} · ${positionLabel(player.position)} · ${overall}`}
      onClick={onPick}
    >
      <Portrait player={player} club={club} size={48} />
      <span className="pc__name">
        <span className="mut pc__first">{first}</span>
        <b className="pc__last">{last}</b>
        <span className="pc__meta">
          <Flag nationality={player.nationality} size={14} />
          {t('market.cardMeta', { age: player.age, position: positionLabel(player.position) })}
        </span>
      </span>
      <span className="pc__ovr" style={{ color: ratingColor(estimate.overall.low) }}>
        {overall}
      </span>
    </button>
  );
}

/** Панель выбранного чужого игрока: всё, что видно по знанию скаутов. */
export function TargetSide({
  game,
  target,
  children,
}: {
  readonly game: GameApi;
  readonly target: Target;
  readonly children?: React.ReactNode;
}): React.JSX.Element {
  const { t } = useI18n();
  const { season } = game;
  const { player, club, estimate, agent } = target;
  const { first, last } = nameParts(player.name);
  const known = estimate.pct >= FULL_KNOWLEDGE;
  const scout = season.scouting.scouts.find((one) => one.playerId === player.id);
  const keys = panelAttributes(player.position);
  const buyer = season.world.clubs.find((one) => one.id === game.clubId);
  const join = joinOf(season, target);
  const noLoan =
    join === 'buy' && club !== undefined && buyer !== undefined ? loanRefusal(season.world, club, buyer, player) : undefined;
  const where =
    club === undefined
      ? t('market.withoutClub', { count: agent === undefined ? 0 : season.date - agent.since })
      : t('market.clubLine', {
          club: club.name,
          division: (() => {
            const division = divisionOf(season.world, club.id);
            return dataName('division', division.id, division.name);
          })(),
        });
  const scoutNote = known
    ? t('market.scout.done')
    : scout !== undefined
      ? t('market.scout.busy', { name: scout.name, count: reportDaysLeft(scout.level, estimate.pct) })
      : t('market.scout.none');
  return (
    <aside className="panel hub-side market__side" aria-label={t('squadHub.selected')}>
      <div className="hub-side__head">
        <Portrait player={player} club={club} size={84} />
        <span className="hub-side__name">
          <span className="hx hub-side__ovr">
            <b className="rchip" style={{ background: ratingColor(estimate.overall.low) }}>
              {rangeText(estimate.overall)}
            </b>{' '}
            {positionLabel(player.position)}
          </span>
          <span className="mut">{first}</span>
          <span className="hx hub-side__last">
            <Flag nationality={player.nationality} size={18} />
            {last}
          </span>
          <span className="mut market__where">{where}</span>
        </span>
      </div>
      <div className="hub-side__rows">
        <span className="prow">
          <span className="mut">{t('player.ageLabel')}</span>
          <b>{t('player.age', { count: player.age })}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('player.potential')}</span>
          <b>{rangeText(estimate.potential)}</b>
        </span>
        <span className="prow">
          <span className="mut">{t('player.value')}</span>
          <b>{moneyRange(estimate.value)}</b>
        </span>
        {player.injuryDaysLeft > 0 && (
          <span className="prow" data-testid="target-injury">
            <span className="mut">{t('player.status')}</span>
            <b className="bad">{t('player.status.injury', { count: player.injuryDaysLeft })}</b>
          </span>
        )}
        {join !== undefined && (
          <span className="prow" data-testid="target-join" data-join={join}>
            <span className="mut">{t('market.join')}</span>
            <b className={join === 'any' ? 'acc' : join === 'none' ? 'bad' : 'warn'}>{t(`market.join.${join}`)}</b>
          </span>
        )}
        {noLoan !== undefined && (
          <span className="dim" data-testid="target-no-loan">
            {t('market.loanWhy', { reason: t(`format.offerReason.${noLoan}`) })}
          </span>
        )}
        {agent === undefined ? (
          <span className="prow">
            <span className="mut">{t('player.contract')}</span>
            <b>{t('player.untilValue', { season: player.contract.untilSeason })}</b>
          </span>
        ) : (
          buyer !== undefined && (
            <span className="prow">
              <span className="mut">{t('market.demand')}</span>
              <b>
                {t('transfers.perWeek', {
                  amount: money(freeAgentDemand(agent, expectedRole(player, buyer), false, season.date)),
                })}
              </b>
            </span>
          )
        )}
      </div>
      <h3 className="hub-side__title">{t('player.attributes')}</h3>
      {known ? (
        <div className="hub-side__grid">
          {keys.map((key) => (
            <span key={key} className="prow">
              <span className="mut">{attributeLabel(key)}</span>
              <b style={{ color: ratingColor(player.attributes[key]) }}>{player.attributes[key]}</b>
            </span>
          ))}
        </div>
      ) : (
        <p className="dim market__hidden">{t('market.attributesHidden')}</p>
      )}
      {/* Своего игрока изучать незачем. */}
      {club?.id !== game.clubId && (
        <>
          <span className="prow market__know">
            <span className="mut">{t('market.knowledge')}</span>
            <b data-testid="target-knowledge">{t('transfers.pct', { pct: estimate.pct })}</b>
          </span>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${estimate.pct}%` }} />
          </span>
          <span className="dim market__scout">{scoutNote}</span>
        </>
      )}
      {children}
    </aside>
  );
}

/** Строки итога последних действий: сделка и скауты. */
export function MarketNotes({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  return (
    <>
      <p className="dim market__note" data-testid="transfer-note" role="status">
        {game.transferNote === '' ? t('transfers.transferHint') : game.transferNote}
      </p>
      {game.networkNote !== '' && (
        <p className="dim market__note" data-testid="network-note" role="status">
          {game.networkNote}
        </p>
      )}
    </>
  );
}

export function TransferResultsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const search = useSearch();
  const { season } = game;
  const [rows, setRows] = useState(PAGE);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const free = search.status === 'free';
  const name = search.name.toLowerCase();
  const inGroup = (player: Player) => search.group === 'all' || lineOf(player.position) === search.group;
  const byId = new Map(season.world.clubs.map((club) => [club.id, club]));

  const found: readonly (MarketEntry | FreeAgent)[] = free
    ? freeAgentsFor(season, search).filter((agent) => inGroup(agent.player))
    : scoutedSearch(season, marketFilter(search)).filter(
        (entry) => inGroup(entry.player) && (name === '' || entry.player.name.toLowerCase().includes(name)),
      );
  const targets: readonly Target[] = found.slice(0, rows).map((item) =>
    'since' in item
      ? { player: item.player, club: undefined, estimate: freeAgentEstimate(season, item.player), agent: item }
      : { player: item.player, club: byId.get(item.clubId), estimate: entryEstimate(season, item) },
  );
  const current = targets.find((one) => one.player.id === selected) ?? targets[0];

  const open = windowAt(season.date) !== 'closed';
  const preOpen = season.date >= preContractDay(season.seasonNo);
  const freeScout = season.scouting.scouts.find((scout) => scout.playerId === undefined);
  const id = current?.player.id;
  const join = current === undefined ? undefined : joinOf(season, current);
  const listed = id !== undefined && season.shortlist.includes(id);
  const scouted =
    id !== undefined && season.scouting.scouts.some((scout) => scout.playerId === id);
  const canScout =
    current !== undefined && current.agent === undefined && freeScout !== undefined && !scouted && current.estimate.pct < FULL_KNOWLEDGE;
  const canBuy = open && (join === 'any' || join === 'buy');
  const canLoan = open && (join === 'any' || join === 'loan');
  const talk = (kind: 'buy' | 'loan') => id !== undefined && game.openTalk(id, kind);
  const toggle = () => id !== undefined && game.toggleShortlist(id);
  const scout = () =>
    id !== undefined && freeScout !== undefined && game.network({ kind: 'assign', scoutId: freeScout.id, playerId: id });
  const pre =
    current !== undefined &&
    current.club !== undefined &&
    preOpen &&
    isExpiring(current.player, season.seasonNo);

  useScreenActions(
    current === undefined
      ? []
      : free
        ? []
        : [
            padAction('X', 'results:loan', t('transfers.loan'), () => talk('loan'), canLoan),
            padAction('Y', 'results:list', listed ? t('transfers.unlist') : t('transfers.list'), toggle),
          ],
  );

  return (
    <div className="market">
      <ScreenHeader
        screen="results"
        onSection={() => game.openScreen('transfers')}
        tabs={GROUPS.map((group) => ({ id: group, label: t(`market.group.${group}`) }))}
        tab={search.group}
        onTab={(group) => {
          setSearch({ group: group as SearchGroup });
          setRows(PAGE);
        }}
        right={
          <span className="mut market__summary">
            {[...filterSummary(search), t('market.count', { count: found.length })].join(' · ')}
          </span>
        }
      />
      <div className="market__body">
        <section className="market__list" aria-label={t('market.results')}>
          {!free && (
            <ValueRow
              label={t('transfers.sorting')}
              value={t(`transfers.sort.${search.sort}`)}
              onPrev={() => setSearch({ sort: SORTS[(SORTS.indexOf(search.sort) + SORTS.length - 1) % SORTS.length] ?? 'overall' })}
              onNext={() => setSearch({ sort: SORTS[(SORTS.indexOf(search.sort) + 1) % SORTS.length] ?? 'overall' })}
            />
          )}
          {targets.length === 0 ? (
            <p className="empty">{free ? t('transfers.agentsEmpty') : t('transfers.resultsEmpty')}</p>
          ) : (
            <div className="pcs" role="group" aria-label={t('market.results')}>
              {targets.map((target) => (
                <TargetCard
                  key={target.player.id}
                  target={target}
                  selected={target.player.id === current?.player.id}
                  refuses={search.status === 'all' && joinOf(season, target) === 'none'}
                  onPick={() => {
                    setSelected(target.player.id);
                    game.clearNotes();
                  }}
                />
              ))}
            </div>
          )}
          {found.length > targets.length && (
            <div className="pills">
              <Pill alt onClick={() => setRows(rows + PAGE)}>
                {t('transfers.more', { count: found.length - targets.length })}
              </Pill>
            </div>
          )}
        </section>
        {current !== undefined && (
          <TargetSide game={game} target={current}>
            <div className="pills market__pills">
              {current.agent !== undefined ? (
                <Pill pad="A" primary onClick={() => game.openContract(current.player.id, 'free')}>
                  {t('transfers.sign')}
                </Pill>
              ) : (
                <>
                  <Pill pad="A" primary onClick={() => talk('buy')} disabled={!canBuy}>
                    {t('transfers.talks')}
                  </Pill>
                  <Pill pad="X" alt onClick={() => talk('loan')} disabled={!canLoan}>
                    {t('transfers.loan')}
                  </Pill>
                  <Pill pad="Y" alt onClick={toggle}>
                    {listed ? t('transfers.unlist') : t('transfers.list')}
                  </Pill>
                  <Pill pad="RS" alt onClick={scout} disabled={!canScout}>
                    {t('transfers.scoutButton')}
                  </Pill>
                  {pre && (
                    <Pill
                      alt
                      onClick={() => game.openContract(current.player.id, 'pre')}
                      disabled={preContractOf(season, current.player.id) !== undefined}
                    >
                      {t('transfers.preContract')}
                    </Pill>
                  )}
                </>
              )}
            </div>
            <MarketNotes game={game} />
          </TargetSide>
        )}
      </div>
    </div>
  );
}
