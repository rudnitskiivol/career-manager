import { describe, expect, it } from 'vitest';
import { navigatorGamepads, noGamepads } from './gamepad.ts';

/** Подобие Gamepad: читаются только нажатия и оси. */
function fakePad(pressed: readonly number[], connected = true): Gamepad {
  return {
    connected,
    buttons: Array.from({ length: 16 }, (_, index) => ({
      pressed: pressed.includes(index),
      touched: false,
      value: 0,
    })),
    axes: [0, 0],
  } as unknown as Gamepad;
}

describe('чтение геймпада', () => {
  it('без Gamepad API геймпад не подключён', () => {
    const pads = noGamepads();
    expect(pads.available).toBe(false);
    expect(pads.read().connected).toBe(false);
  });

  it('берётся первый подключённый геймпад', () => {
    const pads = navigatorGamepads({
      getGamepads: () => [null, fakePad([1], false), fakePad([0, 12])],
    });
    const snapshot = pads.read();
    expect(pads.available).toBe(true);
    expect(snapshot.connected).toBe(true);
    expect(snapshot.buttons[0]).toBe(true);
    expect(snapshot.buttons[1]).toBe(false);
    expect(snapshot.buttons[12]).toBe(true);
  });

  it('пустой список геймпадов не ломает опрос', () => {
    expect(navigatorGamepads({ getGamepads: () => [] }).read().connected).toBe(false);
    expect(navigatorGamepads({}).read().connected).toBe(false);
  });
});
