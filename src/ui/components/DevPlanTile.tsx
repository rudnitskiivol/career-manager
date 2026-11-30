/**
 * План развития своего игрока: акцентный атрибут, нагрузка, позиция для
 * переучивания и перевод знакомой позиции в основную. Правила — в ядре
 * (`development/development.ts`), здесь только поля и прогресс.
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
import { Button, Stat, Tile } from './index.tsx';

export function DevPlanTile({
  season,
  player,
  note,
  onAction,
}: {
  readonly season: SeasonState;
  readonly player: Player;
  readonly note: string;
  readonly onAction: (action: DevAction) => void;
}): React.JSX.Element {
  const plan = planOf(season.development, player.id);
  const [focus, setFocus] = useState<AttributeKey>(plan?.focus ?? defaultFocus(player.position));
  const [intensity, setIntensity] = useState<DevIntensity>(plan?.intensity ?? 'normal');
  const [target, setTarget] = useState<Position | ''>(plan?.position ?? '');
  const targets = POSITIONS.filter((position) => canRetrain(player, position));
  const days = plan === undefined ? undefined : retrainDaysLeft(player, plan);

  return (
    <Tile title={t('development.title')}>
      <label className="field">
        <span className="field__label">{t('development.focus')}</span>
        <select
          className="field__control"
          value={focus}
          onChange={(event) => setFocus(event.target.value as AttributeKey)}
        >
          {focusOptions(player.position).map((key) => (
            <option key={key} value={key}>
              {attributeLabel(key)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t('development.intensity')}</span>
        <select
          className="field__control"
          value={intensity}
          onChange={(event) => setIntensity(event.target.value as DevIntensity)}
        >
          {DEV_INTENSITIES.map((one) => (
            <option key={one} value={one}>
              {intensityLabel(one)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">{t('development.retrainTo')}</span>
        <select
          className="field__control"
          value={target}
          onChange={(event) => setTarget(event.target.value as Position | '')}
        >
          <option value="">{t('development.noRetrain')}</option>
          {targets.map((position) => (
            <option key={position} value={position}>
              {t(retrainNeeded(player.position, position) === RETRAIN_NEAR ? 'development.option.near' : 'development.option.far', {
                position: positionLabel(position),
                overall: computeOverall(player.attributes, position),
              })}
            </option>
          ))}
        </select>
      </label>
      {plan !== undefined && (
        <>
          <Stat
            label={t('development.xpLabel', { attribute: attributeLabel(plan.focus) })}
            value={
              <span data-testid="dev-xp">
                {t('development.xpValue', { percent: Math.trunc((plan.xp * 100) / XP_PER_POINT) })}
              </span>
            }
          />
          {plan.position !== undefined && days !== undefined && (
            <Stat
              label={t('development.retrainLabel', { position: positionLabel(plan.position) })}
              value={t('development.retrainValue', {
                percent: Math.trunc((plan.retrain * 100) / retrainNeeded(player.position, plan.position)),
                count: days,
              })}
            />
          )}
        </>
      )}
      <div className="screen-header__actions">
        <Button
          variant="primary"
          onClick={() =>
            onAction({
              kind: 'set',
              playerId: player.id,
              choice: { focus, intensity, ...(target === '' ? {} : { position: target }) },
            })
          }
        >
          {plan === undefined ? t('development.assign') : t('development.update')}
        </Button>
        {plan !== undefined && (
          <Button onClick={() => onAction({ kind: 'clear', playerId: player.id })}>{t('development.clear')}</Button>
        )}
      </div>
      {player.altPositions.length > 0 && (
        <div className="screen-header__actions">
          {player.altPositions.map((position) => (
            <Button key={position} onClick={() => onAction({ kind: 'main', playerId: player.id, position })}>
              {t('development.makeMain', {
                position: positionLabel(position),
                overall: computeOverall(player.attributes, position),
              })}
            </Button>
          ))}
        </div>
      )}
      <p className="screen-header__note" data-testid="dev-note">
        {note === ''
          ? t('development.hint')
          : note}
      </p>
    </Tile>
  );
}
