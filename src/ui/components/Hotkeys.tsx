/** Панель справки: действия с их клавишами и кнопками геймпада. */
import type { UiAction } from '../state/actions.ts';
import { keyLabel } from '../state/actions.ts';
import { padLabel } from '../state/gamepad.ts';
import { Button } from './index.tsx';

export interface HotkeysProps {
  readonly actions: readonly UiAction[];
  readonly onClose: () => void;
}

export function Hotkeys({ actions, onClose }: HotkeysProps): React.JSX.Element {
  const listed = actions.filter((action) => action.code !== undefined);
  return (
    <div className="overlay" data-testid="hotkeys">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label="Клавиши">
        <h2 className="section__title">Клавиши</h2>
        <ul className="hotkeys">
          {listed.map((action) => (
            <li key={action.id} className="hotkeys__row" data-enabled={action.enabled}>
              <kbd className="hotkeys__key">{keyLabel(action)}</kbd>
              <kbd className="hotkeys__key hotkeys__key--pad">{padLabel(action.id)}</kbd>
              <span className="hotkeys__title">{action.title}</span>
            </li>
          ))}
        </ul>
        <p className="screen-header__note">Фокус: крестовина или стик на геймпаде, стрелки и Tab на клавиатуре. A — выбрать, B — назад; влево-вправо меняют значение списка и ползунка</p>
        <div className="screen-header__actions">
          <Button onClick={onClose}>Закрыть</Button>
        </div>
      </div>
    </div>
  );
}
