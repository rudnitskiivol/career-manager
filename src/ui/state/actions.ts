/**
 * Действия интерфейса одним списком: клавиатура, геймпад, кнопки экранов и
 * полоса подсказок вызывают одно и то же. Клавиша задаётся кодом
 * (`event.code`), поэтому привязка не зависит от раскладки и работает на
 * русской клавиатуре. Кнопка геймпада — по стандартной раскладке (A/B/X/Y,
 * L1/R1, Menu), как в подсказках FC.
 */
import { atSeasonEnd, isMatchDay, isSeasonFinished } from '@core/index';
import type { GameApi, ScreenId, SectionId } from './game.ts';
import { isSection, SECTION_OF, SECTIONS } from './game.ts';
import { t } from '../i18n/index.ts';

/**
 * Кнопка геймпада. `L1R1`, `LR` (◄ ►), `UD` (▲ ▼) и `RS` — только подсказки:
 * сами действия висят на `L1`/`R1`, стрелках и правом стике.
 */
export type PadButton =
  'A' | 'B' | 'X' | 'Y' | 'L1' | 'R1' | 'L1R1' | 'RS' | 'LR' | 'UD' | 'MENU' | 'VIEW' | 'RS_LEFT' | 'RS_RIGHT';

export interface UiAction {
  readonly id: string;
  readonly title: string;
  /** Код клавиши из KeyboardEvent.code; undefined — действие только для кнопки. */
  readonly code?: string;
  /** Второй код той же кнопки: пробел у «Продолжить» рядом с X. */
  readonly alt?: string;
  readonly shift?: boolean;
  readonly pad?: PadButton;
  /** Показать в полосе подсказок. */
  readonly hint?: boolean;
  /** Подпись клавиш для подсказки без своего кода: «Q E», «← →». */
  readonly keys?: string;
  readonly enabled: boolean;
  readonly run: () => void;
}

/** Клавиши кнопок геймпада: одна и та же кнопка на клавиатуре везде одна. */
export const PAD_KEYS: Readonly<Partial<Record<PadButton, string>>> = {
  B: 'Escape',
  X: 'KeyX',
  Y: 'KeyY',
  L1: 'KeyQ',
  R1: 'KeyE',
  MENU: 'KeyP',
  VIEW: 'Slash',
  RS_LEFT: 'BracketLeft',
  RS_RIGHT: 'BracketRight',
};

/** Кнопка экрана: клавиша выводится из кнопки геймпада. */
export function padAction(
  pad: PadButton,
  id: string,
  title: string,
  run: () => void,
  enabled = true,
  hint = true,
): UiAction {
  const code = PAD_KEYS[pad];
  return {
    id,
    title,
    pad,
    hint,
    enabled,
    run,
    ...(code === undefined ? {} : { code }),
  };
}

/** Подсказка без действия: A «Выбрать» нажимает элемент под фокусом, ◄ ► меняют значение. */
export function hintOnly(pad: PadButton, id: string, title: string): UiAction {
  return { id, title, pad, hint: true, enabled: true, run: () => undefined };
}

/** Подписи разделов: используются и в шапке, и в списке действий. */
export function sectionTitle(section: SectionId): string {
  return t(`nav.section.${section}`);
}

/** Подпись экрана для шапки второго уровня. */
export function screenTitle(screen: ScreenId): string {
  return t(`nav.screen.${screen}`);
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  Escape: 'Esc',
  Enter: 'Enter',
  ArrowLeft: '←',
  ArrowRight: '→',
  Slash: '?',
  BracketLeft: '[',
  BracketRight: ']',
};

/** Человекочитаемая подпись клавиши. */
export function codeLabel(code: string): string {
  if (code === 'Space') {
    return t('nav.key.space');
  }
  return (
    KEY_LABELS[code] ??
    (code.startsWith('Digit') || code.startsWith('Key') ? code.replace('Digit', '').replace('Key', '') : code)
  );
}

/** Подпись клавиши действия для подсказок и справки. */
export function keyLabel(action: UiAction): string {
  if (action.keys !== undefined) {
    return action.keys;
  }
  if (action.code === undefined) {
    return action.pad === 'A' ? 'Enter' : '';
  }
  const base = codeLabel(action.code);
  return action.shift === true ? `Shift+${base}` : base;
}

export interface UiActionsOptions {
  /** Открыть или закрыть панель справки по клавишам. */
  readonly toggleHelp: () => void;
  /** Открыть или закрыть панель настроек. */
  readonly toggleSettings: () => void;
  readonly closePanel: () => void;
  /** Открыть паузу: сохранения, настройки, выход в меню. */
  readonly openPause: () => void;
  /** Поверх раздела что-то открыто: «Назад» закрывает его. */
  readonly panelOpen: boolean;
}

/** Переход по разделам по кругу: шаг −1 назад, +1 вперёд. */
function shiftSection(game: GameApi, step: number): void {
  const index = SECTIONS.indexOf(SECTION_OF[game.screen]);
  const next = (index + step + SECTIONS.length) % SECTIONS.length;
  game.openScreen(SECTIONS[next] as SectionId);
}

/**
 * «Назад», как в FC: панель закрывается, экран второго уровня ведёт в свой
 * раздел, раздел — в Центр, а в Центре открывается пауза.
 */
function back(game: GameApi, options: UiActionsOptions): void {
  if (options.panelOpen) {
    options.closePanel();
    return;
  }
  if (!isSection(game.screen)) {
    game.openScreen(SECTION_OF[game.screen]);
    return;
  }
  if (game.screen !== 'hub') {
    game.openScreen('hub');
    return;
  }
  options.openPause();
}

/**
 * Действия сезона в Центре: X — «Продолжить» (пробел — та же кнопка), в день
 * тура — выход на матч, Y — быстрая симуляция. Сезон целиком — Shift+пробел.
 * В полосе подсказок их нет, как в FC: кнопки дня стоят на самом экране.
 */
export function seasonActions(game: GameApi): readonly UiAction[] {
  const finished = isSeasonFinished(game.season);
  const idle = !game.season.career.employed;
  const matchDay = isMatchDay(game.season);
  return [
    {
      ...padAction('X', 'season:continue', t('nav.action.continue'), game.continueDay, true, false),
      alt: 'Space',
      enabled: !matchDay && !atSeasonEnd(game.season) && !idle,
    },
    {
      ...padAction('X', 'season:live', t('nav.action.play'), game.beginLive, true, false),
      alt: 'Space',
      enabled: matchDay && !idle,
    },
    {
      ...padAction('Y', 'season:round', t('nav.action.quick'), game.nextRound, true, false),
      alt: 'KeyF',
      enabled: matchDay && !idle,
    },
    {
      id: 'season:whole',
      title: t('nav.action.season'),
      code: 'Space',
      shift: true,
      enabled: !finished && !idle,
      run: game.wholeSeason,
    },
    {
      ...padAction('X', 'season:new', t('nav.action.newSeason'), game.newSeason, true, false),
      alt: 'KeyN',
      enabled: finished && !idle,
    },
  ];
}

/** Общие действия карьеры; кнопки экранов приходят слоями поверх (layers.ts). */
export function uiActions(game: GameApi, options: UiActionsOptions): readonly UiAction[] {
  const level1 = game.phase === 'play' && isSection(game.screen) && !options.panelOpen;
  const sections: UiAction[] = SECTIONS.map((section, index) => ({
    id: `screen:${section}`,
    title: sectionTitle(section),
    code: `Digit${index + 1}`,
    enabled: !options.panelOpen,
    run: () => game.openScreen(section),
  }));
  const atHub = game.screen === 'hub' && !options.panelOpen;
  return [
    ...sections,
    {
      id: 'screen:prev',
      title: t('nav.action.prev'),
      code: 'KeyQ',
      pad: 'L1',
      enabled: level1,
      run: () => shiftSection(game, -1),
    },
    {
      id: 'screen:next',
      title: t('nav.action.next'),
      code: 'KeyE',
      pad: 'R1',
      enabled: level1,
      run: () => shiftSection(game, 1),
    },
    {
      id: 'sim:skip',
      title: t('nav.action.skip'),
      code: 'Escape',
      pad: 'B',
      hint: true,
      enabled: game.busy !== undefined,
      run: game.skipSim,
    },
    {
      id: 'ui:back',
      title: atHub ? t('nav.prompt.exit') : t('nav.prompt.back'),
      code: 'Escape',
      pad: 'B',
      hint: true,
      enabled: game.phase === 'play' && game.live === undefined,
      run: () => back(game, options),
    },
    {
      id: 'ui:close',
      title: t('nav.action.close'),
      code: 'Escape',
      pad: 'B',
      enabled: options.panelOpen,
      run: options.closePanel,
    },
    // A нажимает то, что под фокусом; экран может подписать её по-своему.
    {
      ...hintOnly('A', 'ui:select', t('nav.prompt.select')),
      hint: game.phase === 'play',
    },
    {
      id: 'ui:sections',
      title: t('nav.prompt.sections'),
      pad: 'L1R1',
      keys: 'Q E',
      hint: level1,
      enabled: level1,
      run: () => undefined,
    },
    {
      id: 'ui:pause',
      title: t('nav.action.pause'),
      code: 'KeyP',
      pad: 'MENU',
      hint: game.phase === 'play' && game.live === undefined,
      enabled: !options.panelOpen && game.phase === 'play' && game.live === undefined,
      run: options.openPause,
    },
    {
      id: 'ui:help',
      title: t('nav.action.keys'),
      code: 'Slash',
      pad: 'VIEW',
      enabled: true,
      run: options.toggleHelp,
    },
    {
      id: 'ui:settings',
      title: t('nav.action.settings'),
      code: 'KeyS',
      enabled: true,
      run: options.toggleSettings,
    },
  ];
}
