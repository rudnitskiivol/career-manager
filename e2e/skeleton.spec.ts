/**
 * Проверка UI-скелета: экраны открываются, сезон считается одной кнопкой,
 * обе раскладки собираются как задумано. Каждый тест оставляет скриншот.
 */
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

const MIN_TAP = 44;

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: `artifacts/screens/${info.project.name}/${name}.png`,
    fullPage: true,
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('хаб показывает клуб, место и следующий матч', async ({ page }, info) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ashford United');
  await expect(page.getByText('Следующий матч')).toBeVisible();
  await expect(page.getByText('Место')).toBeVisible();
  await shot(page, info, 'hub');
});

test('навигация открывает все экраны', async ({ page }, info) => {
  for (const [tab, heading] of [
    ['Матч', 'Матч'],
    ['Таблица', 'Таблица'],
    ['Календарь', 'Календарь'],
    ['Состав', 'Состав'],
    ['Хаб', 'Ashford United'],
  ] as const) {
    await page.getByRole('navigation').getByRole('button', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();
  await expect(page.getByRole('row')).toHaveCount(21);
  await shot(page, info, 'table-empty');
});

test('сезон симулируется одной кнопкой', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await expect(page.getByText('сезон завершён')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сыграть тур' })).toBeDisabled();
  await shot(page, info, 'hub-finished');

  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();
  const played = page.getByRole('row').nth(1).getByRole('cell').nth(2);
  await expect(played).toHaveText('38');
  await shot(page, info, 'table-finished');
});

test('один тур двигает календарь и таблицу', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await expect(page.getByText('тур 2 из 38')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Календарь' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Календарь');
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.getByText('Тур 1 из 38')).toBeVisible();
  await expect(page.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText(/^\d+:\d+$/);
  await shot(page, info, 'calendar');
});

test('лента матча появляется после тура', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();
  await expect(page.getByText('Сыграйте тур, чтобы увидеть ленту матча')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();

  await expect(page.getByText(/^Тур 1 · /)).toBeVisible();
  await expect(page.getByText(/^\d+:\d+$/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Предыдущий' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Следующий' })).toBeDisabled();
  await shot(page, info, 'match');
});

test('бомбардиры лиги заполняются за сезон', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();

  await expect(page.getByRole('heading', { name: 'Бомбардиры' })).toBeVisible();
  const scorers = page.getByRole('table').nth(1);
  await expect(scorers.getByRole('row')).toHaveCount(11);

  const goals = await scorers.getByRole('row').nth(1).getByRole('cell').nth(4).innerText();
  expect(Number(goals)).toBeGreaterThanOrEqual(15);
  await shot(page, info, 'scorers');
});

test('состав показывает основу и стоимость', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Состав' }).click();
  await expect(page.getByRole('row')).toHaveCount(26);
  await expect(page.getByText('да', { exact: true })).toHaveCount(11);
  await shot(page, info, 'squad');
});

test('раскладка соответствует форм-фактору, область нажатия не меньше 44px', async ({
  page,
}, info) => {
  const nav = await page.getByRole('navigation').boundingBox();
  const main = await page.getByRole('main').boundingBox();
  expect(nav).not.toBeNull();
  expect(main).not.toBeNull();
  if (nav === null || main === null) {
    return;
  }

  if (info.project.name === 'wide') {
    expect(nav.x).toBe(0);
    expect(main.x).toBeGreaterThanOrEqual(nav.width);
  } else {
    expect(nav.y).toBeGreaterThan(main.y);
    expect(nav.width).toBeGreaterThan(main.width - 1);
  }

  const buttons = page.getByRole('navigation').getByRole('button');
  for (let i = 0; i < (await buttons.count()); i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
  }
});
