/**
 * Чтение текстур DDS, в которых редактор выгружает мини-лица из игры:
 * DXT1/BC1, DXT5/BC3 и несжатые 32-битные BGRA, без мип-уровней. Результат —
 * RGBA построчно, как ImageData в браузере.
 */
export interface Rgba {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const DDS_MAGIC = 0x20534444;
const DXGI_BC1 = [71, 72];
const DXGI_BC3 = [77, 78];
const DXGI_BGRA = [87, 91];

function rgb565(value: number): [number, number, number] {
  const r = (value >> 11) & 31;
  const g = (value >> 5) & 63;
  const b = value & 31;
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)];
}

/** Четыре цвета блока BC1; `opaque` — режим BC3, где c0 <= c1 не значит прозрачность. */
function palette(view: DataView, at: number, opaque: boolean): number[][] {
  const c0 = view.getUint16(at, true);
  const c1 = view.getUint16(at + 2, true);
  const a = rgb565(c0);
  const b = rgb565(c1);
  if (c0 > c1 || opaque) {
    return [
      [...a, 255],
      [...b, 255],
      a.map((one, index) => Math.round((2 * one + (b[index] as number)) / 3)).concat(255),
      a.map((one, index) => Math.round((one + 2 * (b[index] as number)) / 3)).concat(255),
    ];
  }
  return [[...a, 255], [...b, 255], a.map((one, index) => Math.round((one + (b[index] as number)) / 2)).concat(255), [0, 0, 0, 0]];
}

function alphas(view: DataView, at: number): number[] {
  const a0 = view.getUint8(at);
  const a1 = view.getUint8(at + 1);
  const table = [a0, a1];
  if (a0 > a1) {
    for (let step = 1; step <= 6; step += 1) table.push(Math.round(((7 - step) * a0 + step * a1) / 7));
  } else {
    for (let step = 1; step <= 4; step += 1) table.push(Math.round(((5 - step) * a0 + step * a1) / 5));
    table.push(0, 255);
  }
  // 48 бит индексов: 16 по 3 бита, младшие — первыми.
  let bits = 0n;
  for (let index = 0; index < 6; index += 1) bits |= BigInt(view.getUint8(at + 2 + index)) << BigInt(8 * index);
  const out: number[] = [];
  for (let pixel = 0; pixel < 16; pixel += 1) out.push(table[Number((bits >> BigInt(3 * pixel)) & 7n)] as number);
  return out;
}

export function decodeDds(bytes: Uint8Array): Rgba {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 128 || view.getUint32(0, true) !== DDS_MAGIC) {
    throw new Error('не DDS');
  }
  const height = view.getUint32(12, true);
  const width = view.getUint32(16, true);
  const flags = view.getUint32(80, true);
  const fourCC = String.fromCharCode(...bytes.subarray(84, 88));
  let offset = 128;
  let format: 'bc1' | 'bc3' | 'bgra';
  if (fourCC === 'DX10') {
    const dxgi = view.getUint32(128, true);
    offset = 148;
    if (DXGI_BC1.includes(dxgi)) format = 'bc1';
    else if (DXGI_BC3.includes(dxgi)) format = 'bc3';
    else if (DXGI_BGRA.includes(dxgi)) format = 'bgra';
    else throw new Error(`DDS: неподдерживаемый формат DXGI ${dxgi}`);
  } else if (fourCC === 'DXT1') {
    format = 'bc1';
  } else if (fourCC === 'DXT5') {
    format = 'bc3';
  } else if ((flags & 0x40) !== 0 && view.getUint32(88, true) === 32) {
    format = 'bgra';
  } else {
    throw new Error(`DDS: неподдерживаемый формат ${fourCC}`);
  }

  const data = new Uint8Array(width * height * 4);
  if (format === 'bgra') {
    for (let index = 0; index < width * height; index += 1) {
      const at = offset + index * 4;
      data[index * 4] = bytes[at + 2] as number;
      data[index * 4 + 1] = bytes[at + 1] as number;
      data[index * 4 + 2] = bytes[at] as number;
      data[index * 4 + 3] = bytes[at + 3] as number;
    }
    return { width, height, data };
  }

  const blockSize = format === 'bc1' ? 8 : 16;
  const blocksWide = Math.ceil(width / 4);
  const blocksHigh = Math.ceil(height / 4);
  if (offset + blocksWide * blocksHigh * blockSize > bytes.length) {
    throw new Error('DDS: файл короче заявленного размера');
  }
  for (let by = 0; by < blocksHigh; by += 1) {
    for (let bx = 0; bx < blocksWide; bx += 1) {
      const at = offset + (by * blocksWide + bx) * blockSize;
      const alpha = format === 'bc3' ? alphas(view, at) : undefined;
      const colorAt = format === 'bc3' ? at + 8 : at;
      const colors = palette(view, colorAt, format === 'bc3');
      const indices = view.getUint32(colorAt + 4, true);
      for (let pixel = 0; pixel < 16; pixel += 1) {
        const x = bx * 4 + (pixel % 4);
        const y = by * 4 + Math.trunc(pixel / 4);
        if (x >= width || y >= height) continue;
        const color = colors[(indices >>> (2 * pixel)) & 3] as number[];
        const target = (y * width + x) * 4;
        data[target] = color[0] as number;
        data[target + 1] = color[1] as number;
        data[target + 2] = color[2] as number;
        data[target + 3] = alpha === undefined ? (color[3] as number) : (alpha[pixel] as number);
      }
    }
  }
  return { width, height, data };
}
