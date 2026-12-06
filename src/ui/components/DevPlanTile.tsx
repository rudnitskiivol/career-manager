/**
 * План развития своего игрока, как в FC: строки «название — ◄ значение ►»
 * (акцент, нагрузка, позиция для переучивания), под ними прогресс опыта и
 * переучивания. Правила — в ядре (`development/development.ts`), здесь только
 * выбор и подписи. Тот же редактор стоит в «Развитии» и в профиле игрока.
 */
import { useState } from 'react';
import type { AttributeKey, DevIntensity, Player, Position, SeasonState } from '@core/index';
import {
  canRetrain,
  computeOverall,
  defaultFocus,
  DEV_INTENSITIES,
  focusOptions,
  planOf,
  POSITIONS,
  RETRAIN_NEAR,
  retrainDaysLeft,
  retrainNeeded,
  XP_PER_POINT,
} from '@core/index';
import { attributeLabel, intensityLabel, positionLabel } from '../format.ts';
import { t } from '../i18n/index.ts';
import type { DevAction } from '../state/game.ts';
import { padAction } from '../state/actions.ts';
import { useScreenActions } from '../state/layers.ts';
import { Pill, ValueRow } from './Shell.tsx';

/** Следующий элемент списка по кругу. */
function cycle<T>(list: readonly T[], current: T, step: number): T {
  const index = list.indexOf(current);
  return list[(index + step + list.length) % list.length] as T;
}

export function DevPlanTile({
  season,
  player,
  note,
  onAction,
  keys = false,
}: {
  readonly season: SeasonState;
  readonly player: Player;
  readonly note: string;
  readonly onAction: (action: DevAction) => void;
  /** Объявить Y/X экрана: в «Развитии» редактор — главная часть экрана. */
  readonly keys?: boolean;
}): React.JSX.Element {
  const plan = planOf(season.development, player.id);
  const [focus, setFocus] = useState<AttributeKey>(plan?.focus ?? defaultFocus(player.position));
  const [intensity, setIntensity] = useState<DevIntensity>(plan?.intensity ?? 'normal');
  const [target, setTarget] = useState<Position | ''>(plan?.position ?? '');
  const targets: readonly (Position | '')[] = ['', ...POSITIONS.filter((position) => canRetrain(player, position))];
  const days = plan === undefined ? undefined : retrainDaysLeft(player, plan);
  const xp = plan === undefined ? 0 : Math.trunc((plan.xp * 100) / XP_PER_POINT);
  const retrainPct =
    plan?.position === undefined ? 0 : Math.trunc((plan.retrain * 100) / retrainNeeded(player.position, plan.position));

  const assign = () =>
    onAction({
      kind: 'set',
      playerId: player.id,
      choice: { focus, intensity, ...(target === '' ? {} : { position: target }) },
    });
  const clear = () => onAction({ kind: 'clear', playerId: player.id });

  useScreenActions(
    keys
      ? [
          padAction('Y', 'dev:assign', plan === undefined ? t('development.assign') : t('development.update'), assign),
          padAction('X', 'dev:clear', t('development.clear'), clear, plan !== undefined),
        ]
      : [],
  );

  const targetText = (position: Position | '') =>
    position === ''
      ? t('development.noRetrain')
      : t(retrainNeeded(player.position, position) === RETRAIN_NEAR ? 'development.option.near' : 'development.option.far', {
          position: positionLabel(position),
          overall: computeOverall(player.attributes, position),
        });

  return (
    <section className="panel devplan" aria-label={t('development.title')}>
      <h3 className="hub-side__title">{t('development.title')}</h3>
      <div className="devplan__rows">
        <ValueRow
          label={t('development.focus')}
          value={attributeLabel(focus)}
          onPrev={() => setFocus(cycle(focusOptions(player.position), focus, -1))}
          onNext={() => setFocus(cycle(focusOptions(player.position), focus, 1))}
          testId="dev-focus"
        />
        <ValueRow
          label={t('development.intensity')}
          value={intensityLabel(intensity)}
          onPrev={() => setIntensity(cycle(DEV_INTENSITIES, intensity, -1))}
          onNext={() => setIntensity(cycle(DEV_INTENSITIES, intensity, 1))}
          testId="dev-intensity"
        />
        <ValueRow
          label={t('development.retrainTo')}
          value={targetText(target)}
          onPrev={() => setTarget(cycle(targets, target, -1))}
          onNext={() => setTarget(cycle(targets, target, 1))}
          disabled={targets.length <= 1}
          testId="dev-retrain"
        />
      </div>
      {plan !== undefined && (
        <div className="devplan__progress">
          <span className="devplan__line">
            <span className="mut">{t('development.xpLabel', { attribute: attributeLabel(plan.focus) })}</span>
            <span data-testid="dev-xp">{t('development.xpValue', { percent: xp })}</span>
          </span>
          <span className="bar" aria-hidden="true">
            <i style={{ width: `${xp}%` }} />
          </span>
          {plan.position !== undefined && days !== undefined && (
            <>
              <span className="devplan__line">
                <span className="mut">{t('development.retrainLabel', { position: positionLabel(plan.position) })}</span>
                <span>{t('development.retrainValue', { percent: retrainPct, count: days })}</span>
              </span>
              <span className="bar" aria-hidden="true">
                <i style={{ width: `${retrainPct}%`, background: 'var(--color-draw)' }} />
              </span>
            </>
          )}
        </div>
      )}
      <div className="pills">
        <Pill pad="Y" onClick={assign}>
          {plan === undefined ? t('development.assign') : t('development.update')}
        </Pill>
        {plan !== undefined && (
          <Pill pad="X" alt onClick={clear}>
            {t('development.clear')}
          </Pill>
        )}
      </div>
      {player.altPositions.length > 0 && (
        <div className="pills">
          {player.altPositions.map((position) => (
            <Pill key={position} alt onClick={() => onAction({ kind: 'main', playerId: player.id, position })}>
              {t('development.makeMain', {
                position: positionLabel(position),
                overall: computeOverall(player.attributes, position),
              })}
            </Pill>
          ))}
        </div>
      )}
      <p className="dim devplan__note" data-testid="dev-note">
        {note === '' ? t('development.hint') : note}
      </p>
    </section>
  );
}
