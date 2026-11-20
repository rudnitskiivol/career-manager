/**
 * Пакеты лиг: загрузка zip из примера `data/packs/example`, старт карьеры в
 * загруженной лиге, эмблемы из пакета, ошибки проверки и удаление пакета.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

const EXAMPLE = 'data/packs/example';

/** Zip из папки: пути внутри архива — относительно неё, как при «Сжать папку». */
function zipFolder(dir: string): Buffer {
  const files: Record<string, Uint8Array> = {};
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else {
        files[relative(dir, path).split('\\').join('/')] = readFileSync(path);
      }
    }
  };
  walk(dir);
  return Buffer.from(zipSync(files));
}

async function upload(page: Page, name: string, buffer: Buffer): Promise<void> {
  await page.getByTestId('league-file').setInputFiles({ name, mimeType: 'application/zip', buffer });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('career.pref.tempo') === null) {
      localStorage.setItem('career.pref.tempo', 'instant');
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Новая карьера');
});

test('пример пакета загружается, карьера идёт в его лиге с его эмблемами', async ({ page }, info) => {
  await upload(page, 'example.zip', zipFolder(EXAMPLE));
  await expect(page.getByTestId('league-note')).toHaveText('Лига «Прибрежная лига» загружена');

  const leagues = page.getByRole('table', { name: 'Лиги', exact: true });
  await expect(leagues.getByRole('row', { name: /Прибрежная лига/ })).toContainText('Выбрана');
  const clubs = page.getByRole('table', { name: 'Клубы лиги' });
  await expect(clubs.getByRole('row')).toHaveCount(9);
  // У трёх клубов примера свои эмблемы (2 SVG и PNG), у остальных — процедурные.
  await expect(clubs.locator('img.crest--logo')).toHaveCount(3);
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/league-pack.png`, fullPage: true });

  // Пакет переживает перезагрузку: он в хранилище, а не только в памяти страницы.
  await page.reload();
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  await expect(leagues.getByRole('row', { name: /Прибрежная лига/ })).toBeVisible();
  await leagues.getByRole('row', { name: /Прибрежная лига/ }).getByRole('button', { name: 'Выбрать' }).click();
  await expect(clubs.getByRole('row')).toHaveCount(9);

  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  const onboarding = page.getByTestId('onboarding');
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Harbour Town');
  await expect(page.getByText('Прибрежная лига').first()).toBeVisible();
  await expect(page.locator('img.crest--logo').filter({ visible: true }).first()).toBeVisible();

  const squad = page.getByRole('navigation').getByRole('button', { name: 'Состав' });
  if (await squad.isVisible()) {
    await squad.click();
  } else {
    await page.getByTestId('more-button').click();
    await page.getByTestId('more-menu').getByRole('button', { name: 'Состав' }).click();
  }
  await expect(page.getByText('Mikael Strand').filter({ visible: true }).first()).toBeVisible();
  // Фото из пакета — у двух игроков, остальные с процедурными портретами; флаг — у каждого.
  const table = page.locator('table').filter({ hasText: 'Mikael Strand' }).first();
  await expect(table.locator('img.portrait--photo')).toHaveCount(2);
  await expect(table.locator('img.flag').first()).toBeVisible();
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/league-pack-squad.png`, fullPage: true });

  await page.getByRole('button', { name: 'Mikael Strand' }).filter({ visible: true }).first().click();
  const panel = page.getByTestId('player-panel');
  await expect(panel.getByRole('img', { name: 'Портрет: Mikael Strand' })).toHaveAttribute('src', /^data:image\/png/);
  await expect(panel.getByTestId('player-nation')).toContainText('Прибрежная лига');
});

test('пакет с ошибкой не загружается и показывает путь к полю', async ({ page }) => {
  const league = JSON.parse(readFileSync(join(EXAMPLE, 'league.json'), 'utf8')) as {
    clubs: unknown[];
  };
  const broken = Buffer.from(
    zipSync({
      'league.json': strToU8(JSON.stringify(league)),
      'squads/HBT.json': strToU8(JSON.stringify([{ name: 'Nobody', position: 'SW' }])),
    }),
  );
  await upload(page, 'broken.zip', broken);
  await expect(page.getByTestId('league-note')).toContainText('clubs[0].players[0].position');
  await expect(page.getByRole('table', { name: 'Лиги', exact: true }).getByRole('row')).toHaveCount(2);

  await upload(page, 'notzip.zip', Buffer.from('не архив'));
  await expect(page.getByTestId('league-note')).toContainText('не является zip-архивом');
});

test('удаление выбранного пакета возвращает встроенную лигу', async ({ page }) => {
  await upload(page, 'example.zip', zipFolder(EXAMPLE));
  const leagues = page.getByRole('table', { name: 'Лиги', exact: true });
  const row = leagues.getByRole('row', { name: /Прибрежная лига/ });
  await row.getByRole('button', { name: 'Удалить' }).click();
  await row.getByRole('button', { name: 'Отмена' }).click();
  await expect(row).toBeVisible();

  await row.getByRole('button', { name: 'Удалить' }).click();
  await row.getByRole('button', { name: 'Точно удалить' }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId('league-note')).toHaveText('Пакет example удалён');
  await expect(leagues.getByRole('row', { name: /Континент/ })).toContainText('Выбрана');
  await expect(page.getByRole('table', { name: 'Клубы лиги' }).getByRole('row')).toHaveCount(21);
});
