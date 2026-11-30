/**
 * Ход идущей симуляции. Дни показываются плашкой поверх экрана — хаб под ней
 * живёт и показывает меняющуюся дату; матч, сезон и межсезонье закрывают экран,
 * как экран загрузки консольной игры.
 */
import type { SeasonState } from '@core/index';
import { MINUTES_PER_MATCH, seasonRoundCount, seasonTable, tablePosition } from '@core/index';
import { fullDate } from '../format.ts';
import type { Busy } from '../state/tempo.ts';
import { scoreAt } from '../state/tempo.ts';
import { ClubName } from './Crest.tsx';
import { Button } from './index.tsx';
import { useI18n } from '../i18n/index.ts';

export interface SimStatusProps {
  readonly busy: Busy;
  readonly season: SeasonState;
  readonly onSkip: () => void;
}

function Progress({ value, max }: { readonly value: number; readonly max: number }): React.JSX.Element {
  return (
    <div className="sim__bar" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <span className="sim__fill" style={{ width: `${Math.round((value / Math.max(max, 1)) * 100)}%` }} />
    </div>
  );
}

export function SimStatus({ busy, season, onSkip }: SimStatusProps): React.JSX.Element {
  const { t } = useI18n();
  if (busy.kind === 'days') {
    return (
      <div className="sim-toast" role="status" data-testid="sim-days">
        <span className="spinner" aria-hidden="true" />
        <span>
          <span className="sim-toast__label">{t('sim.days')}</span>
          <span className="sim-toast__date">{fullDate(season.date)}</span>
        </span>
      </div>
    );
  }

  const clubs = season.world.clubs;
  return (
    <div className="overlay overlay--sim" data-testid={`sim-${busy.kind}`}>
      <div className="sim" role="dialog" aria-modal="true" aria-label={t('sim.label')}>
        {busy.kind === 'match' && (
          <>
            <p className="sim__kicker">{t('sim.quick')}</p>
            {busy.fixture === undefined ? (
              <p className="sim__title">{t('sim.roundRunning')}</p>
            ) : (
              <div className="sim__score">
                <ClubName club={clubs.find((club) => club.id === busy.fixture?.homeId)} size={56} />
                <span className="sim__goals" aria-live="polite">
                  {scoreAt(busy.fixture, busy.minute).home}
                  <span className="sim__dash">:</span>
                  {scoreAt(busy.fixture, busy.minute).away}
                </span>
                <ClubName club={clubs.find((club) => club.id === busy.fixture?.awayId)} size={56} />
              </div>
            )}
            <p className="sim__minute">
              {busy.minute >= MINUTES_PER_MATCH ? t('sim.fullTime') : t('sim.minute', { minute: busy.minute })}
            </p>
            <Progress value={busy.minute} max={MINUTES_PER_MATCH} />
            <Button onClick={onSkip}>{t('common.skip')}</Button>
          </>
        )}
        {busy.kind === 'season' && (
          <>
            <p className="sim__kicker">{t('sim.season')}</p>
            <p className="sim__title">
              {t('sim.round', { round: Math.min(season.nextRound, seasonRoundCount(season)), total: seasonRoundCount(season) })}
            </p>
            <p className="sim__minute">
              {t('sim.datePlace', {
                date: fullDate(season.date),
                place: tablePosition(seasonTable(season), season.managedClubId),
              })}
            </p>
            <Progress value={season.nextRound - 1} max={seasonRoundCount(season)} />
            <Button onClick={onSkip}>{t('sim.stop')}</Button>
          </>
        )}
        {busy.kind === 'offseason' && (
          <>
            <p className="sim__kicker">{t('sim.offseason')}</p>
            <p className="sim__title">{t('sim.summary')}</p>
            <span className="spinner spinner--big" aria-hidden="true" />
          </>
        )}
      </div>
    </div>
  );
}
