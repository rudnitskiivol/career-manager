/**
 * «Скауты рынка» как в FC: карточки скаутов со звёздами, заданием и полосой
 * разведки; под ними — найм по уровню. Задание скаут получает из поиска
 * или шортлиста, здесь его снимают или скаута увольняют.
 */
import { useMemo, useState } from 'react';
import type { Club } from '@core/index';
import {
  clubHomeNations,
  MAX_MARKET_SCOUTS,
  marketScoutFee,
  nationIds,
  playerEstimate,
  reportDaysLeft,
} from '@core/index';
import { Flag } from '../components/Identity.tsx';
import { Pill, ScreenHeader } from '../components/Shell.tsx';
import { money } from '../format.ts';
import { useI18n } from '../i18n/index.ts';
import { nameParts, shortName } from '../names.ts';
import { padAction } from '../state/actions.ts';
import type { GameApi } from '../state/game.ts';
import { useScreenActions } from '../state/layers.ts';

const LEVELS = [1, 2, 3, 4, 5] as const;

function stars(level: number): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

export function ScoutsScreen({ game }: { readonly game: GameApi }): React.JSX.Element {
  const { t } = useI18n();
  const { season, clubId, dataset } = game;
  const club = season.world.clubs.find((one) => one.id === clubId) as Club;
  const scouts = season.scouting.scouts;
  const names = new Map(season.world.clubs.flatMap((one) => one.squad.map((player) => [player.id, player.name] as const)));
  const nations = useMemo(() => nationIds(dataset), [dataset]);
  const home = useMemo(
    () => clubHomeNations(dataset).get(club.shortName.toLowerCase()) ?? nations[0] ?? '',
    [dataset, club.shortName, nations],
  );
  const [selected, setSelected] = useState(0);
  const current = scouts[selected];
  const unassign = () =>
    current?.playerId !== undefined && game.network({ kind: 'assign', scoutId: current.id, playerId: undefined });
  const fire = () => current !== undefined && game.network({ kind: 'fire', scoutId: current.id });

  useScreenActions([
    padAction('X', 'scouts:unassign', t('market.scouts.unassign'), unassign, current?.playerId !== undefined),
    padAction('Y', 'scouts:fire', t('transfers.fire'), fire, current !== undefined),
  ]);

  return (
    <div className="market">
      <ScreenHeader
        screen="scouts"
        onSection={() => game.openScreen('transfers')}
        right={<span className="mut">{t('market.hub.budget')} {money(club.budget.transfer)}</span>}
      />
      <section className="scouts" aria-label={t('transfers.scouts')}>
        {Array.from({ length: MAX_MARKET_SCOUTS }, (_, index) => {
          const scout = scouts[index];
          if (scout === undefined) {
            return (
              <div key={`empty-${index}`} className="panel scout scout--empty">
                <span className="scout__head">
                  <span className="face scout__face" aria-hidden="true">
                    +
                  </span>
                  <b>{t('market.scouts.emptySlot')}</b>
                </span>
                <span className="dim">{t('market.scouts.emptyNote')}</span>
              </div>
            );
          }
          const pct = scout.playerId === undefined ? 0 : (playerEstimate(season, scout.playerId)?.pct ?? 0);
          const target = scout.playerId === undefined ? undefined : names.get(scout.playerId);
          const { first, last } = nameParts(scout.name);
          return (
            <button
              key={scout.id}
              type="button"
              className="panel scout"
              aria-pressed={index === selected}
              onClick={() => setSelected(index)}
            >
              <span className="scout__head">
                <span className="face scout__face" aria-hidden="true">
                  {(first[0] ?? '') + (last[0] ?? '')}
                </span>
                <span className="scout__name">
                  <b>{scout.name}</b>
                  <span className="stars">{stars(scout.level)}</span>
                </span>
                <Flag nationality={scout.nationality} size={16} />
              </span>
              <span className="prow">
                <span className="mut">{t('transfers.levelLabel')}</span>
                <b>{t('market.scouts.level', { level: scout.level })}</b>
              </span>
              <span className="prow">
                <span className="mut">{t('transfers.task')}</span>
                <b>{target === undefined ? t('market.scouts.noTask') : `${shortName(target)} · ${t('transfers.pct', { pct })}`}</b>
              </span>
              <span className="bar" aria-hidden="true" style={{ visibility: target === undefined ? 'hidden' : undefined }}>
                <i style={{ width: `${pct}%` }} />
              </span>
              <span className="dim scout__note">
                {target === undefined
                  ? t('shell.transfers.scoutFree')
                  : t('market.scouts.eta', { count: reportDaysLeft(scout.level, pct) })}
              </span>
            </button>
          );
        })}
      </section>
      {current !== undefined && (
        <div className="pills">
          <Pill pad="X" alt onClick={unassign} disabled={current.playerId === undefined}>
            {t('market.scouts.unassign')}
          </Pill>
          <Pill pad="Y" alt onClick={fire}>
            {t('transfers.fire')}
          </Pill>
        </div>
      )}
      <p className="dim market__note" data-testid="network-note" role="status">
        {game.networkNote === '' ? t('transfers.networkHint') : game.networkNote}
      </p>
      <section className="panel scouts__hire" aria-label={t('transfers.hireTitle')}>
        <span className="scouts__hireHead">
          <span className="h">{t('transfers.hireTitle')}</span>
          <span className="dim">{t('market.scouts.feeNote')}</span>
        </span>
        <table className="hub-table">
          <caption className="sr-only">{t('transfers.hireTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('transfers.level')}</th>
              <th scope="col">{t('market.scouts.speed')}</th>
              <th scope="col">{t('transfers.scoutFee')}</th>
              <th scope="col">
                <span className="sr-only">{t('menu.slots.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {LEVELS.map((level) => {
              const fee = marketScoutFee(level);
              return (
                <tr key={level}>
                  <td>
                    <span className="stars">{stars(level)}</span>
                  </td>
                  <td>{t('market.scouts.reportIn', { count: reportDaysLeft(level, 0) })}</td>
                  <td>{money(fee)}</td>
                  <td>
                    <button
                      type="button"
                      className="pill pill--alt"
                      aria-label={t('market.scouts.hire', { level })}
                      disabled={scouts.length >= MAX_MARKET_SCOUTS || club.budget.transfer < fee}
                      onClick={() => game.network({ kind: 'hire', nationality: home, level })}
                    >
                      <span>{t('market.scouts.hireShort')}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
