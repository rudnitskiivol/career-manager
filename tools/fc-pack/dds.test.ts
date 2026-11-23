import { describe, expect, it } from 'vitest';
import { decodeDds } from './dds.ts';

/** DDS 4×4 из одного блока: заголовок 128 байт и данные формата. */
function dds(fourCC: string, block: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(128 + block.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x20534444, true);
  view.setUint32(12, 4, true);
  view.setUint32(16, 4, true);
  view.setUint32(80, 0x4, true);
  for (let index = 0; index < 4; index += 1) bytes[84 + index] = fourCC.charCodeAt(index);
  bytes.set(block, 128);
  return bytes;
}

describe('decodeDds', () => {
  it('DXT5: цвета из RGB565 и альфа по 3-битным индексам', () => {
    // Альфа 255/0, все индексы 1 (0); цвета: красный и синий, все индексы 0 (красный).
    const alpha = [255, 0, 0b01001001, 0b10010010, 0b00100100, 0b01001001, 0b10010010, 0b00100100];
    const color = [0x00, 0xf8, 0x1f, 0x00, 0, 0, 0, 0];
    const image = decodeDds(dds('DXT5', [...alpha, ...color]));
    expect(image.width).toBe(4);
    expect([...image.data.slice(0, 4)]).toEqual([255, 0, 0, 0]);
    expect([...image.data.slice(60, 64)]).toEqual([255, 0, 0, 0]);
  });

  it('DXT1: индексы 1 — второй цвет, непрозрачный', () => {
    const image = decodeDds(dds('DXT1', [0x00, 0xf8, 0x1f, 0x00, 0x55, 0x55, 0x55, 0x55]));
    expect([...image.data.slice(0, 4)]).toEqual([0, 0, 255, 255]);
  });

  it('не DDS и неизвестный формат — ошибки', () => {
    expect(() => decodeDds(new Uint8Array(200))).toThrow(/не DDS/);
    expect(() => decodeDds(dds('ATI2', new Array(16).fill(0)))).toThrow(/неподдерживаемый формат ATI2/);
  });
});
