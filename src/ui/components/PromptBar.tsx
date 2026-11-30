/**
 * Полоса подсказок внизу экрана, как в консольных играх: что делает каждая
 * кнопка прямо сейчас. Для геймпада — значки кнопок, для клавиатуры —
 * клавиши; мышь видит кнопки на экране и подсказок не получает.
 */
import type { UiAction } from '../state/actions.ts';
import type { InputMode } from '../state/input.ts';
import { t, useI18n } from '../i18n/index.ts';

interface Prompt {
  readonly pad: string;
  readonly key: string;
  readonly title: string;
}

function enabled(actions: readonly UiAction[], id: string): UiAction | undefined {
  return actions.find((action) => action.id === id && action.enabled);
}

/** Подсказки по доступным сейчас действиям; порядок — как на геймпаде слева направо. */
function prompts(actions: readonly UiAction[]): readonly Prompt[] {
  const skip = enabled(actions, 'sim:skip');
  if (skip !== undefined) {
    return [{ pad: 'B', key: 'Esc', title: t('nav.prompt.skip') }];
  }
  const list: Prompt[] = [
    { pad: 'A', key: 'Enter', title: t('nav.prompt.select') },
    { pad: 'B', key: 'Esc', title: t('nav.prompt.back') },
  ];
  const main = enabled(actions, 'season:continue') ?? enabled(actions, 'season:live');
  if (main !== undefined) {
    list.push({ pad: 'X', key: t('nav.key.space'), title: main.title });
  }
  const round = enabled(actions, 'season:round');
  if (round !== undefined) {
    list.push({ pad: 'Y', key: 'F', title: round.title });
  }
  if (enabled(actions, 'screen:next') !== undefined) {
    list.push({ pad: 'LB RB', key: 'Q E', title: t('nav.prompt.sections') });
  }
  list.push({ pad: 'View', key: '?', title: t('nav.prompt.help') });
  return list;
}

/** Значок кнопки геймпада: буквенные — кружки цветов стандартной раскладки. */
export function PadGlyph({ label }: { readonly label: string }): React.JSX.Element {
  return (
    <>
      {label.split(' ').map((part) => (
        <span key={part} className={`glyph glyph--${part.length === 1 ? part.toLowerCase() : 'wide'}`}>
          {part}
        </span>
      ))}
    </>
  );
}

export function PromptBar({
  mode,
  actions,
}: {
  readonly mode: InputMode;
  readonly actions: readonly UiAction[];
}): React.JSX.Element | null {
  // Подписка на язык: подсказки собираются заново при его смене.
  useI18n();
  if (mode === 'mouse') {
    return null;
  }
  return (
    <div className="prompts" data-testid="prompts" aria-hidden="true">
      {prompts(actions).map((prompt) => (
        <span key={prompt.title} className="prompts__item">
          {mode === 'pad' ? <PadGlyph label={prompt.pad} /> : <kbd className="prompts__key">{prompt.key}</kbd>}
          {prompt.title}
        </span>
      ))}
    </div>
  );
}
