/**
 * Объявление о подписании, как в FC: полноэкранная карточка поверх экрана —
 * эмблема клуба, портрет, ФАМИЛИЯ капслоком, рейтинг и позиция, условия
 * сделки. Сделку уже исполнило ядро; карточка только даёт ей момент.
 */
import type { Club, Player } from '@core/index';
import { useEffect } from 'react';
import { Crest } from './Crest.tsx';
import { Portrait } from './Identity.tsx';
import { Pill } from './Shell.tsx';
import { money, positionLabel } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { nameParts } from '../names.ts';
import { ratingColor } from '../rating.ts';
import { hintOnly, padAction } from '../state/actions.ts';
import type { GameApi, Signing } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

function findPlayer(clubs: readonly Club[], playerId: string): { readonly player: Player; readonly club: Club } | undefined {
  for (const club of clubs) {
    const player = club.squad.find((one) => one.id === playerId);
    if (player !== undefined) return { player, club };
  }
  return undefined;
}

export function SigningCard({ game, signing }: { readonly game: GameApi; readonly signing: Signing }): React.JSX.Element | null {
  const { t } = useI18n();
  const clubs = game.season.world.clubs;
  const own = clubs.find((club) => club.id === game.clubId);
  const found = findPlayer(clubs, signing.playerId);
  const joined = signing.kind !== 'pre';
  const toTeam = () => {
    game.closeSigning();
    game.openScreen('teamManagement');
  };
  // Фокус на «Продолжить»: A и Enter закрывают карточку одним нажатием.
  useEffect(() => {
    document.querySelector<HTMLElement>('.signing [data-primary]')?.focus({ preventScroll: true });
  }, []);
  useScreenActions(
    [
      hintOnly('A', 'signing:close', t('nav.action.continue')),
      padAction('B', 'signing:back', t('nav.close'), game.closeSigning),
      padAction('Y', 'signing:team', t('nav.screen.teamManagement'), toTeam, joined),
    ],
    true,
  );
  if (found === undefined || own === undefined) return null;
  const { player } = found;
  const from = clubs.find((club) => club.id === signing.fromClubId);
  const { first, last } = nameParts(player.name);
  const facts = [
    [t('transfers.signing.fee'), signing.fee > 0 ? money(signing.fee) : t('transfers.signing.free')],
    [t('transfers.signing.wage'), t('player.perWeek', { amount: money(signing.terms.wage) })],
    [
      t('transfers.signing.contract'),
      signing.kind === 'loan'
        ? t('transfers.signing.loanUntil')
        : signing.kind === 'pre'
          ? t('transfers.signing.years', { count: signing.terms.years })
          : t('player.untilValue', { season: player.contract.untilSeason }),
    ],
    ...(from === undefined ? [] : [[t('transfers.signing.from'), from.name] as const]),
  ] as const;
  return (
    <div className="overlay signing" data-testid="signing-card">
      <div className="signing__card" role="dialog" aria-modal="true" aria-label={t(`transfers.signing.kicker.${signing.kind}`)}>
        <span className="signing__head">
          <Crest club={own} size={48} />
          <span className="post__kicker">{t(`transfers.signing.kicker.${signing.kind}`)}</span>
        </span>
        <Portrait player={player} club={joined ? own : found.club} size={128} />
        <span className="signing__name">
          <span className="mut">{first}</span>
          <span className="hx signing__last">{last}</span>
        </span>
        <span className="signing__badge">
          <b className="rchip" style={{ background: ratingColor(player.overall) }}>
            {player.overall}
          </b>
          <span>{positionLabel(player.position)}</span>
          <span className="mut">{t('transfers.signing.age', { count: player.age })}</span>
        </span>
        <span className="signing__facts">
          {facts.map(([label, value]) => (
            <span key={label} className="signing__fact">
              <span className="mut">{label}</span>
              <b>{value}</b>
            </span>
          ))}
        </span>
        {!joined && <p className="mut signing__note">{t('transfers.signing.preNote')}</p>}
        <span className="pills">
          <Pill pad="A" primary onClick={game.closeSigning} testId="signing-continue">
            {t('nav.action.continue')}
          </Pill>
          {joined && (
            <Pill pad="Y" alt onClick={toTeam}>
              {t('nav.screen.teamManagement')}
            </Pill>
          )}
        </span>
      </div>
    </div>
  );
}
