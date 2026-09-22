/** Панель справки по клавишам: список действий с их горячими клавишами. */
import type { UiAction } from '../state/actions.ts';
import { keyLabel } from '../state/actions.ts';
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
              <span className="hotkeys__title">{action.title}</span>
            </li>
          ))}
        </ul>
        <div className="screen-header__actions">
          <Button onClick={onClose}>Закрыть</Button>
        </div>
      </div>
    </div>
  );
}
