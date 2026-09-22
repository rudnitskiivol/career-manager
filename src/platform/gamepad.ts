/**
 * Чтение геймпада. Браузер и Electron дают Gamepad API, мобильная оболочка —
 * нет, поэтому у сервиса есть заглушка: интерфейс никогда не отсутствует.
 */
import type { GamepadSnapshot, IGamepads } from './types.ts';

const NO_PAD: GamepadSnapshot = { connected: false, buttons: [], axes: [] };

/** Геймпада нет: опрос всегда возвращает «не подключён». */
export function noGamepads(): IGamepads {
  return { available: false, read: () => NO_PAD };
}

interface GamepadHost {
  getGamepads?: () => (Gamepad | null)[];
}

/** Первый подключённый геймпад стандартной раскладки. */
export function navigatorGamepads(host: GamepadHost): IGamepads {
  return {
    available: true,
    read: () => {
      const pads = host.getGamepads?.() ?? [];
      for (const pad of pads) {
        if (pad !== null && pad.connected) {
          return {
            connected: true,
            buttons: pad.buttons.map((button) => button.pressed),
            axes: [...pad.axes],
          };
        }
      }
      return NO_PAD;
    },
  };
}
