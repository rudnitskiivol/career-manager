/**
 * «Трансферный центр» (Transfer Hub FC): подвкладки L1/R1 — шортлист,
 * переговоры, входящие предложения, выставленные игроки клуба, история.
 * Слева список, справа выбранный и действия с ним.
 */
import { useState } from 'react';
import type { Club, Player } from '@core/index';
import {
  canRelease,
  estimateOf,
  FULL_KNOWLEDGE,
  isBlocked,
  MAX_SQUAD_SIZE,
  MIN_SQUAD_SIZE,
  marketEntries,
  playerEstimate,
  windowAt,
} from '@core/index';
import { ClubName } from '../components/Crest.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { PlayerLink } from '../components/PlayerLink.tsx';
import { dayMonth, listedText, money, positionLabel, rangeText, transferKindLabel } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { ratingColor } from '../rating.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import type { Target } from './TransferResultsScreen.tsx';
import { joinOf, MarketNotes, TargetSide } from './TransferResultsScreen.tsx';

type HubTab = 'shortlist' | 'talks' | 'incoming' | 'listed' | 'history';
const TABS: readonly HubTab[] = ['shortlist', 'talks', 'incoming', 'listed', 'history'];

/** Строка списка: игрок со своим клубом, статусом и действиями. */
interface Row {
  readonly id: string;
  readonly target: Target;
  readonly status: string;
  readonly tone: 'warn' | 'loss' | 'mut' | undefined;
  /** Покупатель у входящего: свой клуб в каждой строке ничего не говорит. */
  readonly buyer?: Club | undefined;
}

export function TransferHubScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId } = game;
  const clubs = season.world.clubs;
  const club = clubs.find((one) => one.id === clubId) as Club;
  const byId = new Map(clubs.map((one) => [one.id, one]));
  const owners = new Map<string, { readonly player: Player; readonly club: Club }>();
  for (const one of clubs) {
    for (const player of one.squad) {
      owners.set(player.id, { player, club: one });
    }
  }
  const initial = TABS.find((one) => one === game.tab) ?? 'shortlist';
  const [tab, setTab] = useState<HubTab>(initial);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const open = windowAt(season.date) !== 'closed';
  const onMarket = new Set(marketEntries(season.world, clubId).map((entry) => entry.player.id));
  const scouts = season.scouting.scouts;
  const freeScout = scouts.find((scout) => scout.playerId === undefined);

  const targetOf = (playerId: string): Target | undefined => {
    const owner = owners.get(playerId);
    if (owner === undefined) {
      return undefined;
    }
    // Свой игрок известен точно: оценка — та же форма с полным знанием.
    const estimate =
      owner.club.id === clubId ? estimateOf(owner.player, FULL_KNOWLEDGE) : playerEstimate(season, playerId);
    return estimate === undefined ? undefined : { player: owner.player, club: owner.club, estimate };
  };

  const offersFor = (id: string) => season.transfer.incoming.filter((one) => one.playerId === id);

  const rows: readonly Row[] =
    tab === 'shortlist'
      ? season.shortlist.flatMap((id) => {
          const target = targetOf(id);
          if (target === undefined) {
            return [];
          }
          const scout = scouts.find((one) => one.playerId === id);
          const own = target.club?.id === clubId;
          const status = own
            ? t('transfers.inTeam')
            : target.estimate.pct >= FULL_KNOWLEDGE
              ? t('market.hub.reportReady')
              : scout !== undefined
                ? t('transfers.scouting', { pct: target.estimate.pct })
                : t('market.hub.noScout');
          const tone = own || target.estimate.pct >= FULL_KNOWLEDGE ? undefined : scout !== undefined ? 'warn' : 'mut';
          return [{ id, target, status, tone }];
        })
      : tab === 'talks'
        ? season.transfer.talks.flatMap((talk) => {
            const target = targetOf(talk.playerId);
            if (target === undefined) {
              return [];
            }
            const blocked = isBlocked(talk, season.date);
            return [
              {
                id: talk.playerId,
                target,
                status: blocked
                  ? t('transfers.blockedUntil', { date: dayMonth(talk.blockedUntil ?? season.date) })
                  : t(`transfers.stage.${talk.stage}`),
                tone: blocked ? 'loss' : 'warn',
              },
            ];
          })
        : tab === 'incoming'
          ? season.transfer.incoming.flatMap((offer) => {
              const target = targetOf(offer.playerId);
              return target === undefined
                ? []
                : [
                    {
                      id: offer.id,
                      target,
                      status: t('market.hub.offered', { kind: transferKindLabel(offer.kind), amount: money(offer.fee) }),
                      tone: 'warn',
                      buyer: byId.get(offer.toClubId),
                    },
                  ];
            })
          : tab === 'listed'
            ? club.squad.flatMap((player) => {
                const target = targetOf(player.id);
                const status = listedText(player.id, season.transfer);
                return target === undefined || status === undefined
                  ? []
                  : [{ id: player.id, target, status, tone: offersFor(player.id).length > 0 ? 'warn' : undefined }];
              })
            : [];
  const current = rows.find((row) => row.id === selected) ?? rows[0];
  const playerId = current?.target.player.id;
  const talk = season.transfer.talks.find((one) => one.playerId === playerId);
  const offer = season.transfer.incoming.find((one) => one.id === current?.id);
  const own = current?.target.club?.id === clubId;
  const join =
    current !== undefined && !own && onMarket.has(current.target.player.id) ? joinOf(season, current.target) : undefined;
  const canBuy = open && (join === 'any' || join === 'buy');
  const canLoan = open && (join === 'any' || join === 'loan');
  const scouted = scouts.some((scout) => scout.playerId === playerId);
  const canScout =
    current !== undefined && !own && freeScout !== undefined && !scouted && current.target.estimate.pct < FULL_KNOWLEDGE;
  const deals = [...season.transfer.deals].reverse();

  const buy = () => playerId !== undefined && game.openTalk(playerId, 'buy');
  const loan = () => playerId !== undefined && game.openTalk(playerId, 'loan');
  const resume = () => talk !== undefined && game.openTalk(talk.playerId, talk.kind);
  const unlist = () => playerId !== undefined && game.toggleShortlist(playerId);
  const scout = () =>
    playerId !== undefined && freeScout !== undefined && game.network({ kind: 'assign', scoutId: freeScout.id, playerId });
  const accept = () => offer !== undefined && game.acceptOffer(offer.id);
  const reject = () => offer !== undefined && game.rejectOffer(offer.id);
  const waiting = tab === 'listed' && playerId !== undefined ? offersFor(playerId) : [];
  const onSale = playerId !== undefined && season.transfer.saleList.includes(playerId);
  const onLoan = playerId !== undefined && season.transfer.loanList.includes(playerId);
  const saleOff = () => playerId !== undefined && game.listPlayer(playerId, 'sale', false);
  const loanOff = () => playerId !== undefined && game.listPlayer(playerId, 'loan', false);
  const seeOffers = () => {
    const first = waiting[0];
    pickTab('incoming');
    setSelected(first?.id);
  };
  /** Что происходит с выставленным: ждёт ответа, ждёт клубы или уйти не может. */
  const listedNote = () => {
    const player = current?.target.player;
    if (waiting.length > 0) return t('market.hub.listed.offers', { count: waiting.length });
    if (player !== undefined && !canRelease(club, player)) {
      return t(player.retiring === true ? 'market.hub.listed.retiring' : 'market.hub.listed.stuck', { min: MIN_SQUAD_SIZE });
    }
    return t(open ? 'market.hub.listed.waiting' : 'market.hub.listed.closed');
  };
  const haggle = () => offer !== undefined && game.openHaggle(offer.id);

  useScreenActions(
    current === undefined
      ? []
      : tab === 'shortlist'
        ? [
            padAction('X', 'hub:talk', t('transfers.talks'), buy, canBuy),
            padAction('Y', 'hub:unlist', t('transfers.unlist'), unlist),
          ]
        : tab === 'talks'
          ? [padAction('Y', 'hub:resume', t('market.hub.resume'), resume, open)]
          : tab === 'incoming'
            ? [
                padAction('Y', 'hub:accept', t('transfers.accept'), accept),
                padAction('X', 'hub:haggle', t('contract.haggle.open'), haggle),
                padAction('RS', 'hub:reject', t('transfers.reject'), reject),
              ]
            : tab === 'listed'
              ? [
                  padAction('Y', 'hub:seeOffers', t('market.hub.listed.see'), seeOffers, waiting.length > 0),
                  padAction('X', 'hub:saleOff', t('squadHub.action.saleOff'), saleOff, onSale),
                  padAction('RS', 'hub:loanOff', t('squadHub.action.loanOff'), loanOff, onLoan),
                ]
              : [],
  );

  const pickTab = (next: string) => {
    setTab(next as HubTab);
    setSelected(undefined);
    game.clearNotes();
  };
  const captions: Record<HubTab, string> = {
    shortlist: t('transfers.shortlist'),
    talks: t('transfers.talks'),
    incoming: t('transfers.incomingCaption'),
    listed: t('market.hub.listed.caption'),
    history: t('transfers.dealsCaption'),
  };
  const empties: Record<HubTab, string> = {
    shortlist: t('transfers.shortlistEmpty'),
    talks: t('transfers.talksEmpty'),
    incoming: t('transfers.incomingEmpty'),
    listed: t('market.hub.listed.empty'),
    history: t('transfers.dealsEmpty'),
  };

  return (
    <div className="market transferhub">
      <ScreenHeader
        screen="transferHub"
        onSection={() => game.openScreen('transfers')}
        tabs={TABS.map((id) => ({ id, label: t(`market.hub.tab.${id}`) }))}
        tab={tab}
        onTab={pickTab}
        right={
          <span className="mut">
            {t('market.hub.budget')} <b>{money(club.budget.transfer)}</b>
          </span>
        }
      />
      <div className={tab === 'history' ? 'market__body market__body--wide' : 'market__body'}>
        <section className="market__list">
          <span className="market__facts mut">
            <span>{t('transfers.players')}</span>{' '}
            <b>{t('transfers.playersValue', { count: club.squad.length, max: MAX_SQUAD_SIZE })}</b>
            {' · '}
            {t('transfers.wageRoom')} <b>{t('transfers.perWeek', { amount: money(club.budget.wage) })}</b>
          </span>
          {tab === 'history' ? (
            deals.length === 0 ? (
              <p className="empty">{empties.history}</p>
            ) : (
              <table className="hub-table">
                <caption className="sr-only">{captions.history}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('transfers.date')}</th>
                    <th scope="col">{t('table.col.player')}</th>
                    <th scope="col">{t('transfers.move')}</th>
                    <th scope="col">{t('transfers.kind')}</th>
                    <th scope="col">{t('transfers.fee')}</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.map((deal) => {
                    const mine = deal.toClubId === clubId || deal.fromClubId === clubId;
                    return (
                      <tr key={`${deal.playerId}-${deal.day}`} className="hub-row" data-mine={mine ? '' : undefined}>
                        <td className="mut">{dayMonth(deal.day)}</td>
                        <td>
                          <b>{deal.playerName}</b>
                        </td>
                        <td>
                          <ClubName club={byId.get(deal.fromClubId)} short /> →{' '}
                          <ClubName club={byId.get(deal.toClubId)} short />
                        </td>
                        <td>{transferKindLabel(deal.kind)}</td>
                        <td className={deal.toClubId === clubId ? 'bad' : deal.fromClubId === clubId ? 'acc' : undefined}>
                          {money(deal.fee)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : rows.length === 0 ? (
            <p className="empty">{empties[tab]}</p>
          ) : (
            <table className="hub-table">
              <caption className="sr-only">{captions[tab]}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('table.col.status')}</th>
                  <th scope="col">{t('table.col.position')}</th>
                  <th scope="col">{t('table.col.player')}</th>
                  <th scope="col">{t('table.col.age')}</th>
                  <th scope="col">{t('table.col.ovr')}</th>
                  <th scope="col">{t(tab === 'incoming' ? 'transfers.buyer' : 'table.col.club')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const { player, club: owner, estimate } = row.target;
                  return (
                    <tr
                      key={row.id}
                      className={row.id === current?.id ? 'hub-row is-sel' : 'hub-row'}
                      onClick={() => {
                        setSelected(row.id);
                        game.clearNotes();
                      }}
                    >
                      <td>
                        <span className="chip" data-tone={row.tone}>
                          {row.status}
                        </span>
                      </td>
                      <td className="mut">{positionLabel(player.position)}</td>
                      <td>
                        <PlayerLink
                          name={player.name}
                          short
                          face={{ id: player.id, club: owner }}
                          onOpen={() => game.openPlayer(player.id)}
                        />
                      </td>
                      <td>{player.age}</td>
                      <td>
                        <b style={{ color: ratingColor(estimate.overall.low) }}>{rangeText(estimate.overall)}</b>
                      </td>
                      <td>
                        <ClubName club={row.buyer ?? owner} short />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        {tab !== 'history' && current !== undefined && (
          <TargetSide game={game} target={current.target}>
            {offer !== undefined && (
              <div className="hub-side__rows">
                <span className="prow">
                  <span className="mut">{t('transfers.buyer')}</span>
                  <b>
                    <ClubName club={byId.get(offer.toClubId)} short />
                  </b>
                </span>
                <span className="prow">
                  <span className="mut">{t('transfers.kind')}</span>
                  <b>{transferKindLabel(offer.kind)}</b>
                </span>
                <span className="prow">
                  <span className="mut">{t('transfers.fee')}</span>
                  <b>{money(offer.fee)}</b>
                </span>
                <span className="prow">
                  <span className="mut">{t('transfers.wage')}</span>
                  <b>{t('transfers.perWeek', { amount: money(offer.wage) })}</b>
                </span>
              </div>
            )}
            {tab === 'listed' && (
              <p className="mut market__note" data-testid="listed-note">
                {listedNote()}
              </p>
            )}
            <div className="pills market__pills">
              {tab === 'shortlist' && (
                <>
                  <Pill pad="X" primary onClick={buy} disabled={!canBuy}>
                    {t('transfers.talks')}
                  </Pill>
                  <Pill alt onClick={loan} disabled={!canLoan}>
                    {t('transfers.loan')}
                  </Pill>
                  <Pill pad="Y" alt onClick={unlist}>
                    {t('transfers.unlist')}
                  </Pill>
                  <Pill pad="RS" alt onClick={scout} disabled={!canScout}>
                    {t('transfers.scoutButton')}
                  </Pill>
                </>
              )}
              {tab === 'talks' && (
                <Pill pad="Y" primary onClick={resume} disabled={!open}>
                  {t('market.hub.resume')}
                </Pill>
              )}
              {tab === 'incoming' && (
                <>
                  <Pill pad="Y" primary onClick={accept}>
                    {t('transfers.accept')}
                  </Pill>
                  <Pill pad="X" alt onClick={haggle}>
                    {t('contract.haggle.open')}
                  </Pill>
                  <Pill pad="RS" alt onClick={reject}>
                    {t('transfers.reject')}
                  </Pill>
                </>
              )}
              {tab === 'listed' && (
                <>
                  {waiting.length > 0 && (
                    <Pill pad="Y" primary onClick={seeOffers}>
                      {t('market.hub.listed.see')}
                    </Pill>
                  )}
                  {onSale && (
                    <Pill pad="X" alt onClick={saleOff}>
                      {t('squadHub.action.saleOff')}
                    </Pill>
                  )}
                  {onLoan && (
                    <Pill pad="RS" alt onClick={loanOff}>
                      {t('squadHub.action.loanOff')}
                    </Pill>
                  )}
                </>
              )}
            </div>
            {tab !== 'listed' && <MarketNotes game={game} />}
          </TargetSide>
        )}
      </div>
    </div>
  );
}
