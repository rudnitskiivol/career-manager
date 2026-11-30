/**
 * Действия интерфейса одним списком: клавиатура, геймпад и кнопки экранов
 * вызывают одно и то же. Клавиша задаётся кодом (`event.code`), поэтому
 * привязка не зависит от раскладки и работает на русской клавиатуре.
 */
import { atSeasonEnd, isMatchDay, isSeasonFinished } from '@core/index';
import type { GameApi, ScreenId } from './game.ts';
import { SCREENS } from './game.ts';
import { t } from '../i18n/index.ts';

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
export function screenTitle(screen: ScreenId): string {
  return t(`nav.screen.${screen}`);
}

const KEY_LABELS: Readonly<Record<string, string>> = {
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
  const known = action.code === 'Space' ? t('nav.key.space') : KEY_LABELS[action.code];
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
      title: t('nav.action.continue'),
      code: 'Space',
      enabled: !matchDay && !atSeasonEnd(game.season) && !idle,
      run: game.continueDay,
    },
    {
      id: 'season:live',
      title: t('nav.action.play'),
      code: 'Space',
      enabled: matchDay && atHub && !idle,
      run: game.beginLive,
    },
    {
      id: 'season:round',
      title: t('nav.action.quick'),
      code: 'KeyF',
      enabled: matchDay && atHub && !idle,
      run: game.nextRound,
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
      id: 'season:new',
      title: t('nav.action.newSeason'),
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
    title: screenTitle(screen),
    // Цифр десять: десятый раздел — на 0, как на клавиатуре после 9, дальше — без клавиши.
    ...(index < 10 ? { code: `Digit${(index + 1) % 10}` } : {}),
    enabled: true,
    run: () => game.openScreen(screen),
  }));
  return [
    ...screens,
    {
      id: 'screen:prev',
      title: t('nav.action.prev'),
      code: 'KeyQ',
      enabled: true,
      run: () => shiftScreen(game, -1),
    },
    {
      id: 'screen:next',
      title: t('nav.action.next'),
      code: 'KeyE',
      enabled: true,
      run: () => shiftScreen(game, 1),
    },
    ...seasonActions(game),
    {
      id: 'sim:skip',
      title: t('nav.action.skip'),
      code: 'Escape',
      enabled: game.busy !== undefined,
      run: game.skipSim,
    },
    {
      id: 'ui:help',
      title: t('nav.action.keys'),
      code: 'Slash',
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
    {
      id: 'ui:close',
      title: t('nav.action.close'),
      code: 'Escape',
      enabled: options.panelOpen,
      run: options.closePanel,
    },
    {
      id: 'ui:pause',
      title: t('nav.action.pause'),
      code: 'Escape',
      enabled: !options.panelOpen && game.phase === 'play' && game.live === undefined,
      run: options.openPause,
    },
  ];
}
