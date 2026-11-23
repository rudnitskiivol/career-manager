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
import { ATTRIBUTE_LABELS, INTENSITY_LABELS, plural, positionLabel } from '../format.ts';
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
    <Tile title="План развития">
      <label className="field">
        <span className="field__label">Акцент</span>
        <select
          className="field__control"
          value={focus}
          onChange={(event) => setFocus(event.target.value as AttributeKey)}
        >
          {focusOptions(player.position).map((key) => (
            <option key={key} value={key}>
              {ATTRIBUTE_LABELS[key]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">Нагрузка</span>
        <select
          className="field__control"
          value={intensity}
          onChange={(event) => setIntensity(event.target.value as DevIntensity)}
        >
          {DEV_INTENSITIES.map((one) => (
            <option key={one} value={one}>
              {INTENSITY_LABELS[one]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field__label">Переучить на позицию</span>
        <select
          className="field__control"
          value={target}
          onChange={(event) => setTarget(event.target.value as Position | '')}
        >
          <option value="">не переучивать</option>
          {targets.map((position) => (
            <option key={position} value={position}>
              {positionLabel(position)} · сила {computeOverall(player.attributes, position)} ·{' '}
              {retrainNeeded(player.position, position) === RETRAIN_NEAR ? 'соседняя' : 'дальняя'}
            </option>
          ))}
        </select>
      </label>
      {plan !== undefined && (
        <>
          <Stat
            label={`Опыт: ${ATTRIBUTE_LABELS[plan.focus]}`}
            value={
              <span data-testid="dev-xp">
                {Math.trunc((plan.xp * 100) / XP_PER_POINT)}% до +1
              </span>
            }
          />
          {plan.position !== undefined && days !== undefined && (
            <Stat
              label={`Переучивание: ${positionLabel(plan.position)}`}
              value={`${Math.trunc((plan.retrain * 100) / retrainNeeded(player.position, plan.position))}% · ещё ${days} ${plural(days, 'день', 'дня', 'дней')}`}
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
          {plan === undefined ? 'Назначить план' : 'Обновить план'}
        </Button>
        {plan !== undefined && <Button onClick={() => onAction({ kind: 'clear', playerId: player.id })}>Снять план</Button>}
      </div>
      {player.altPositions.length > 0 && (
        <div className="screen-header__actions">
          {player.altPositions.map((position) => (
            <Button key={position} onClick={() => onAction({ kind: 'main', playerId: player.id, position })}>
              Основная: {positionLabel(position)} ({computeOverall(player.attributes, position)})
            </Button>
          ))}
        </div>
      )}
      <p className="screen-header__note" data-testid="dev-note">
        {note === ''
          ? 'Нагрузка растит быстрее, но съедает отдых: на высокой игрок восстанавливается вдвое медленнее'
          : note}
      </p>
    </Tile>
  );
}
