/**
 * Картинки пакета из файлов, выгруженных из игры EA FC: мини-лица игроков
 * (`p209331.png`) и эмблемы клубов (`l9.png`). Файл узнаётся по самой длинной
 * группе цифр в имени — это id игрока или команды EA, те же, что в базе sofifa.
 *
 * Уменьшение — в headless Chromium из Playwright (он уже есть в проекте):
 * без нативных библиотек обработки изображений.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { decodeDds } from './dds.ts';

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.dds']);

/** id из имени файла: самая длинная группа цифр, при равенстве — последняя. */
export function idFromFileName(name: string): string | undefined {
  const groups = name.replace(/\.[^.]+$/, '').match(/\d+/g) ?? [];
  let best: string | undefined;
  for (const group of groups) {
    if (best === undefined || group.length >= best.length) best = group.replace(/^0+(?=\d)/, '');
  }
  return best;
}

/**
 * Картинки папки по id. Из нескольких файлов на один id берётся лучший:
 * сначала из основных папок, а не из вложенных особых наборов (`LaLiga/light`
 * — монохромные эмблемы для трансляций); затем нужного варианта — «light»
 * (для светлого фона, полноцветный) или «dark» (для тёмного); мини-лицо
 * `p<id>` раньше крупного `n<id>` — оно меньше и быстрее читается.
 */
export function imagesById(dir: string, variant: 'light' | 'dark' = 'light'): Map<string, string> {
  const files: string[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (IMAGE.has(extname(name).toLowerCase())) files.push(path);
    }
  };
  walk(dir);
  const other = variant === 'light' ? 'dark' : 'light';
  const depth = (path: string) => relative(dir, path).split(/[\\/]/).length;
  const rank = (path: string) =>
    depth(path) * 10 +
    (new RegExp(`[\\\\/]${variant}[\\\\/]`, 'i').test(path) ? 0 : new RegExp(other, 'i').test(path) ? 4 : 2) +
    (/^p\d/i.test(basename(path)) ? 0 : 1);
  files.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const byId = new Map<string, string>();
  for (const path of files) {
    const id = idFromFileName(path.split(/[\\/]/).pop() as string);
    if (id !== undefined && !byId.has(id)) byId.set(id, path);
  }
  return byId;
}

export interface ShrinkJob {
  readonly key: string;
  readonly path: string;
}

export interface ShrinkOptions {
  /** Наибольшая сторона результата, пиксели. */
  readonly size: number;
  readonly type: 'image/jpeg' | 'image/png';
  readonly quality?: number;
  /** Фон под прозрачностью: у JPEG её нет. */
  readonly background?: string;
}

/** Уменьшенные картинки по ключу; нераспознанные файлы — в `failed`. */
export async function shrinkImages(
  jobs: readonly ShrinkJob[],
  options: ShrinkOptions,
): Promise<{
  readonly images: Map<string, Uint8Array>;
  readonly failed: string[];
  /** Средняя яркость непрозрачных пикселей результата, 0..255. */
  readonly luminance: Map<string, number>;
}> {
  const images = new Map<string, Uint8Array>();
  const failed: string[] = [];
  const luminance = new Map<string, number>();
  if (jobs.length === 0) return { images, failed, luminance };
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const BATCH = 200;
    for (let start = 0; start < jobs.length; start += BATCH) {
      // DDS браузер не читает: такие файлы приходят уже раскодированными в RGBA.
      const batch = jobs.slice(start, start + BATCH).map((job) => {
        const bytes = readFileSync(job.path);
        if (extname(job.path).toLowerCase() !== '.dds') {
          return { key: job.key, data: bytes.toString('base64'), width: 0, height: 0 };
        }
        try {
          const rgba = decodeDds(bytes);
          return { key: job.key, data: Buffer.from(rgba.data).toString('base64'), width: rgba.width, height: rgba.height };
        } catch {
          return { key: job.key, data: '', width: 0, height: 0 };
        }
      });
      const results = await page.evaluate(
        async ({ items, opts }) => {
          const out: { key: string; data: string | null; luminance: number }[] = [];
          for (const item of items) {
            try {
              const bytes = Uint8Array.from(atob(item.data), (char) => char.charCodeAt(0));
              const bitmap =
                item.width > 0
                  ? await createImageBitmap(new ImageData(new Uint8ClampedArray(bytes.buffer), item.width, item.height))
                  : await createImageBitmap(new Blob([bytes]));
              const scale = Math.min(1, opts.size / Math.max(bitmap.width, bitmap.height));
              const width = Math.max(1, Math.round(bitmap.width * scale));
              const height = Math.max(1, Math.round(bitmap.height * scale));
              const canvas = new OffscreenCanvas(width, height);
              const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
              context.imageSmoothingQuality = 'high';
              if (opts.background !== undefined) {
                context.fillStyle = opts.background;
                context.fillRect(0, 0, width, height);
              }
              context.drawImage(bitmap, 0, 0, width, height);
              const pixels = context.getImageData(0, 0, width, height).data;
              let sum = 0;
              let opaque = 0;
              for (let index = 0; index < pixels.length; index += 4) {
                if ((pixels[index + 3] as number) < 128) continue;
                sum += 0.3 * (pixels[index] as number) + 0.59 * (pixels[index + 1] as number) + 0.11 * (pixels[index + 2] as number);
                opaque += 1;
              }
              const blob = await canvas.convertToBlob(
                opts.quality === undefined ? { type: opts.type } : { type: opts.type, quality: opts.quality },
              );
              const buffer = new Uint8Array(await blob.arrayBuffer());
              let binary = '';
              for (const byte of buffer) binary += String.fromCharCode(byte);
              out.push({ key: item.key, data: btoa(binary), luminance: opaque === 0 ? 0 : sum / opaque });
            } catch {
              out.push({ key: item.key, data: null, luminance: 0 });
            }
          }
          return out;
        },
        { items: batch, opts: options },
      );
      for (const result of results) {
        if (result.data === null) failed.push(result.key);
        else {
          images.set(result.key, new Uint8Array(Buffer.from(result.data, 'base64')));
          luminance.set(result.key, result.luminance);
        }
      }
    }
  } finally {
    await browser.close();
  }
  return { images, failed, luminance };
}
