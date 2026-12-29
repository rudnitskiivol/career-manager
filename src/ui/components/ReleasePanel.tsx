/**
 * Подтверждение «Отпустить игрока» («Release Player» в FC). Шаг необратим и
 * стоит денег, поэтому сначала показана цена: сколько недель контракта клуб
 * выплатит и что останется в бюджете. Фокус — на отмене.
 */
import { useEffect } from 'react';
import type { Club } from '@core/index';
import { contractWeeksLeft, releaseCost, releaseError, seeksClub } from '@core/index';
import { money, moneyExact } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';
import { Pill } from './Shell.tsx';

export function ReleasePanel({ game, playerId }: { readonly game: GameApi; readonly playerId: string }): React.JSX.Element | null {
  const { t } = useI18n();
  const { season } = game;
  const club = season.world.clubs.find((one) => one.id === season.managedClubId) as Club;
  const player = club.squad.find((one) => one.id === playerId);
  const error = releaseError(season, playerId);
  const confirm = () => game.releasePlayer(playerId);
  useEffect(() => {
    document.querySelector<HTMLElement>('[data-testid="release-cancel"]')?.focus({ preventScroll: true });
  }, []);
  useScreenActions([padAction('Y', 'release:confirm', t('squadHub.release.confirm'), confirm, error === undefined)], true);
  if (player === undefined) {
    return null;
  }
  const cost = releaseCost(player, season.date);
  const row = (label: string, value: string, tone?: 'bad') => (
    <span className="prow">
      <span className="mut">{label}</span>
      <b className={tone}>{value}</b>
    </span>
  );
  return (
    <div className="overlay">
      <div className="overlay__panel" data-testid="release-panel" role="dialog" aria-modal="true" aria-label={t('squadHub.release.title')}>
        <h2>{t('squadHub.release.heading', { player: player.name })}</h2>
        <div className="hub-side__rows">
          {row(t('player.contract'), t('player.untilValue', { season: player.contract.untilSeason }))}
          {row(
            t('squadHub.release.cost'),
            t('squadHub.release.costValue', {
              amount: moneyExact(cost),
              count: contractWeeksLeft(player, season.date),
              wage: moneyExact(player.contract.wage),
            }),
          )}
          {row(
            t('squadHub.release.budget'),
            t('squadHub.release.budgetValue', {
              before: money(club.budget.transfer),
              after: money(club.budget.transfer - cost),
            }),
            cost > club.budget.transfer ? 'bad' : undefined,
          )}
          {row(t('squadHub.release.wage'), t('player.perWeek', { amount: money(player.contract.wage) }))}
        </div>
        {error === undefined ? (
          <p className="mut">{t(seeksClub(player) ? 'squadHub.release.note' : 'squadHub.release.noteVeteran')}</p>
        ) : (
          <p className="bad" data-testid="release-error" role="status">
            {t(`squadHub.release.error.${error}`)}
          </p>
        )}
        <div className="pills">
          <Pill pad="Y" primary onClick={confirm} disabled={error !== undefined} testId="release-confirm">
            {t('squadHub.release.confirm')}
          </Pill>
          <Pill pad="B" alt onClick={game.closeRelease} testId="release-cancel">
            {t('squadHub.release.cancel')}
          </Pill>
        </div>
      </div>
    </div>
  );
}
