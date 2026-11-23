/**
 * Действия интерфейса одним списком: клавиатура, геймпад и кнопки экранов
 * вызывают одно и то же. Клавиша задаётся кодом (`event.code`), поэтому
 * привязка не зависит от раскладки и работает на русской клавиатуре.
 */
import { atSeasonEnd, isMatchDay, isSeasonFinished } from '@core/index';
import type { GameApi, ScreenId } from './game.ts';
import { SCREENS } from './game.ts';

export interface UiAction {
  readonly id: string;
  readonly title: string;
  /** Код клавиши из KeyboardEvent.code; undefined — действие только для кнопки. */
  readonly code?: string;
  readonly shift?: boolean;
  readonly enabled: boolean;
  readonly run: () => void;
}

/** Подписи разделов: используются и в навигации, и в списке действий. */
export const SCREEN_TITLES: Record<ScreenId, string> = {
  hub: 'Хаб',
  mail: 'Почта',
  match: 'Матч',
  table: 'Таблица',
  calendar: 'Календарь',
  squad: 'Состав',
  training: 'Тренировки',
  transfers: 'Трансферы',
  season: 'Сезон',
  career: 'Совет',
  academy: 'Академия',
};

const KEY_LABELS: Readonly<Record<string, string>> = {
  Space: 'Пробел',
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
  Slash: '?',
};

/** Человекочитаемая подпись клавиши для панели справки. */
export function keyLabel(action: UiAction): string {
  if (action.code === undefined) {
    return '';
  }
  const known = KEY_LABELS[action.code];
  const base =
    known ??
    (action.code.startsWith('Digit') || action.code.startsWith('Key')
      ? action.code.replace('Digit', '').replace('Key', '')
      : action.code);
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
  /** Поверх раздела что-то открыто: Esc закрывает его, а не открывает паузу. */
  readonly panelOpen: boolean;
}

/** Переход по разделам по кругу: шаг −1 назад, +1 вперёд. */
function shiftScreen(game: GameApi, step: number): void {
  const index = SCREENS.indexOf(game.screen);
  const next = (index + step + SCREENS.length) % SCREENS.length;
  game.openScreen(SCREENS[next] as ScreenId);
}

/**
 * Действия сезона: те же вызовы, что у кнопок хаба. Пробел — главная кнопка
 * дня: в день тура это выход на матч, в остальные дни — «Продолжить».
 */
function seasonActions(game: GameApi): readonly UiAction[] {
  const finished = isSeasonFinished(game.season);
  const idle = !game.season.career.employed;
  const matchDay = isMatchDay(game.season);
  // На матч выходят только из хаба: там рядом с кнопками видна сводка предматча.
  const atHub = game.screen === 'hub';
  return [
    {
      id: 'season:continue',
      title: 'Продолжить',
      code: 'Space',
      enabled: !matchDay && !atSeasonEnd(game.season) && !idle,
      run: game.continueDay,
    },
    {
      id: 'season:live',
      title: 'Выйти на матч',
      code: 'Space',
      enabled: matchDay && atHub && !idle,
      run: game.beginLive,
    },
    {
      id: 'season:round',
      title: 'Быстрая симуляция',
      code: 'KeyF',
      enabled: matchDay && atHub && !idle,
      run: game.nextRound,
    },
    {
      id: 'season:whole',
      title: 'Сыграть сезон',
      code: 'Space',
      shift: true,
      enabled: !finished && !idle,
      run: game.wholeSeason,
    },
    {
      id: 'season:new',
      title: 'Новый сезон',
      code: 'KeyN',
      enabled: finished && !idle,
      run: game.newSeason,
    },
  ];
}

/** Полный список действий для текущего состояния игры. */
export function uiActions(game: GameApi, options: UiActionsOptions): readonly UiAction[] {
  const screens: UiAction[] = SCREENS.map((screen, index) => ({
    id: `screen:${screen}`,
    title: SCREEN_TITLES[screen],
    // Цифр десять: десятый раздел — на 0, как на клавиатуре после 9, дальше — без клавиши.
    ...(index < 10 ? { code: `Digit${(index + 1) % 10}` } : {}),
    enabled: true,
    run: () => game.openScreen(screen),
  }));
  return [
    ...screens,
    {
      id: 'screen:prev',
      title: 'Предыдущий раздел',
      code: 'KeyQ',
      enabled: true,
      run: () => shiftScreen(game, -1),
    },
    {
      id: 'screen:next',
      title: 'Следующий раздел',
      code: 'KeyE',
      enabled: true,
      run: () => shiftScreen(game, 1),
    },
    ...seasonActions(game),
    {
      id: 'sim:skip',
      title: 'Пропустить симуляцию',
      code: 'Escape',
      enabled: game.busy !== undefined,
      run: game.skipSim,
    },
    {
      id: 'ui:help',
      title: 'Клавиши',
      code: 'Slash',
      enabled: true,
      run: options.toggleHelp,
    },
    {
      id: 'ui:settings',
      title: 'Настройки',
      code: 'KeyS',
      enabled: true,
      run: options.toggleSettings,
    },
    {
      id: 'ui:close',
      title: 'Закрыть панель',
      code: 'Escape',
      enabled: options.panelOpen,
      run: options.closePanel,
    },
    {
      id: 'ui:pause',
      title: 'Пауза',
      code: 'Escape',
      enabled: !options.panelOpen && game.phase === 'play' && game.live === undefined,
      run: options.openPause,
    },
  ];
}
