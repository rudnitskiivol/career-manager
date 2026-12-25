/**
 * Торг по входящему предложению, как «Negotiate» у Received Offers в FC: слева
 * игрок со стоимостью, в центре ответ клуба и строка «Ваш запрос», справа
 * терпение. Потолок покупателя панель не показывает — только его интерес.
 * Правила — в ядре (`transfer/haggle.ts`).
 */
import { useState } from 'react';
import type { Club, Player, SeasonState, TransferOffer } from '@core/index';
import { buyerInterest, HAGGLE_PATIENCE, hagglePatience } from '@core/index';
import { haggleReplyText, money, moneyExact, offerVsValueText, roleLabel, transferKindLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi, Haggling } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { roleOf } from '../screens/SquadHubScreen.tsx';
import { MoneyRow } from './ContractPanel.tsx';
import { Crest } from './Crest.tsx';
import { PlayerCard } from './PlayerPanel.tsx';
import { Pill, ScreenHeader } from './Shell.tsx';

/** Шаг суммы — как у ставок при покупке. */
const FEE_STEP = 25_000;

interface Parties {
  readonly offer: TransferOffer;
  readonly player: Player;
  readonly seller: Club;
  readonly buyer: Club;
}

function partiesOf(season: SeasonState, offerId: string): Parties | undefined {
  const offer = season.transfer.incoming.find((one) => one.id === offerId);
  const seller = season.world.clubs.find((club) => club.id === season.managedClubId);
  const buyer = season.world.clubs.find((club) => club.id === offer?.toClubId);
  const player = seller?.squad.find((one) => one.id === offer?.playerId);
  return offer === undefined || seller === undefined || buyer === undefined || player === undefined
    ? undefined
    : { offer, player, seller, buyer };
}

/** Много это или мало: вид сделки, стоимость игрока, сумма против неё и интерес клуба. */
export function OfferFacts({ season, offerId }: { readonly season: SeasonState; readonly offerId: string }): React.JSX.Element | null {
  const parties = partiesOf(season, offerId);
  if (parties === undefined) {
    return null;
  }
  const { offer, player, seller, buyer } = parties;
  const row = (label: string, value: string) => (
    <span className="prow">
      <span className="mut">{label}</span>
      <b>{value}</b>
    </span>
  );
  return (
    <div className="hub-side__rows offer-facts" data-testid="offer-facts">
      {row(t('transfers.kind'), transferKindLabel(offer.kind))}
      {row(t('contract.haggle.offer'), moneyExact(offer.fee))}
      {row(t('player.ageLabel'), t('player.age', { count: player.age }))}
      {row(t('player.contract'), t('player.untilValue', { season: player.contract.untilSeason }))}
      {row(t('contract.value'), money(player.value))}
      {offer.kind === 'buy' && row(t('contract.haggle.compare'), offerVsValueText(offer.fee, player.value))}
      {row(t('contract.haggle.role'), roleLabel(roleOf(player, seller)))}
      {row(t('contract.haggle.interest'), t(`contract.haggle.interest.${buyerInterest(buyer, player)}`))}
    </div>
  );
}

function HaggleKeys({
  ask,
  accept,
  acceptLabel,
}: {
  readonly ask?: (() => void) | undefined;
  readonly accept?: (() => void) | undefined;
  readonly acceptLabel?: string;
}): null {
  useScreenActions(
    [
      padAction('Y', 'haggle:ask', t('contract.haggle.submit'), () => ask?.(), ask !== undefined),
      padAction('X', 'haggle:accept', acceptLabel ?? '', () => accept?.(), accept !== undefined),
    ],
    true,
  );
  return null;
}

export function HagglePanel({ game, haggle }: { readonly game: GameApi; readonly haggle: Haggling }): React.JSX.Element {
  const parties = partiesOf(game.season, haggle.offerId);
  return (
    <div className="talks" data-testid="haggle-panel" role="dialog" aria-modal="true" aria-label={t('contract.haggle.title')}>
      {parties === undefined ? (
        // Предложения больше нет: игрок продан или клуб ушёл — остаётся итог.
        <>
          <HaggleKeys />
          <ScreenHeader section={t('nav.section.transfers')} title={t('contract.haggle.title')} plain />
          <p
            className="talks__reply"
            data-tone={haggle.reply?.kind === 'agreed' ? 'win' : 'loss'}
            data-testid="haggle-note"
            role="status"
          >
            {haggle.reply === undefined ? t('notes.offerGone') : haggleReplyText(haggle.reply)}
          </p>
          <div className="pills talks__pills">
            <Pill pad="B" alt onClick={game.closeHaggle}>
              {t('common.close')}
            </Pill>
          </div>
        </>
      ) : (
        <Terms key={haggle.offerId} game={game} haggle={haggle} parties={parties} />
      )}
    </div>
  );
}

function Terms({
  game,
  haggle,
  parties,
}: {
  readonly game: GameApi;
  readonly haggle: Haggling;
  readonly parties: Parties;
}): React.JSX.Element {
  const { offer, player, seller, buyer } = parties;
  const [ask, setAsk] = useState(Math.ceil((offer.fee * 110) / 100 / FEE_STEP) * FEE_STEP);
  const left = hagglePatience(offer);
  const reply = haggle.reply;
  const submit = ask > offer.fee ? () => game.askBuyer(ask) : undefined;
  const accept = () => {
    game.acceptOffer(offer.id);
    game.closeHaggle();
  };
  const acceptLabel = t('contract.haggle.accept', { amount: moneyExact(offer.fee) });
  const tone = reply === undefined ? undefined : reply.kind === 'raised' ? 'win' : reply.kind === 'final' ? 'draw' : 'loss';
  return (
    <>
      <HaggleKeys ask={submit} accept={accept} acceptLabel={acceptLabel} />
      <ScreenHeader
        section={t('nav.section.transfers')}
        title={t('contract.haggle.title')}
        plain
        right={
          <span className="mut talks__kind">
            {t('contract.headLine', { kind: transferKindLabel(offer.kind), club: buyer.name })}
          </span>
        }
      />
      <div className="talks__body">
        <section className="panel talks__player" aria-label={t('player.card')}>
          <PlayerCard player={player} club={seller} />
          <OfferFacts season={game.season} offerId={offer.id} />
        </section>
        <section className="talks__center" aria-label={t('contract.terms')}>
          <div className="talks__club">
            <Crest club={buyer} size={40} />
            <span className="talks__clubname">
              <b>{buyer.name}</b>
              <span className="mut">{t('contract.haggle.standing', { amount: moneyExact(offer.fee) })}</span>
            </span>
          </div>
          <p className="talks__reply" data-tone={tone} data-testid="haggle-note" role="status">
            {reply === undefined ? t('contract.haggle.hint') : haggleReplyText(reply)}
          </p>
          <div className="talks__rows">
            <MoneyRow
              label={t('contract.haggle.ask')}
              note={t('contract.haggle.askNote')}
              value={ask}
              step={FEE_STEP}
              onChange={setAsk}
              exact
              testId="haggle-ask"
            />
          </div>
          <div className="pills talks__pills">
            <Pill pad="Y" primary onClick={() => submit?.()} disabled={submit === undefined}>
              {t('contract.haggle.submit')}
            </Pill>
            <Pill pad="X" alt onClick={accept}>
              {acceptLabel}
            </Pill>
            <Pill pad="B" alt onClick={game.closeHaggle}>
              {t('common.close')}
            </Pill>
          </div>
        </section>
        <aside className="panel talks__side" aria-label={t('contract.patienceTitle')}>
          <h3 className="hub-side__title">{t('contract.patienceTitle')}</h3>
          <span className="talks__patience" aria-hidden="true">
            {Array.from({ length: HAGGLE_PATIENCE }, (_, index) => (
              <i key={index} data-on={index < left ? '' : undefined} />
            ))}
          </span>
          <span className={left <= 1 ? 'warn' : 'mut'} data-testid="haggle-patience">
            {left <= 1 ? t('contract.haggle.lastAsk') : t('contract.haggle.patience', { count: left })}
          </span>
          {offer.haggle !== undefined && offer.haggle.opening !== offer.fee && (
            <span className="prow">
              <span className="mut">{t('contract.haggle.opening')}</span>
              <b>{moneyExact(offer.haggle.opening)}</b>
            </span>
          )}
        </aside>
      </div>
    </>
  );
}
