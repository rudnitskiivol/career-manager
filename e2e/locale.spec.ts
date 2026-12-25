/**
 * Язык интерфейса: выбор в настройках применяется без перезапуска и
 * запоминается, язык без перевода работает на запасных каталогах, арабский
 * переворачивает раскладку. Остальные проверки идут на русском (см. playwright.config.ts).
 */
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { pickRow, rowValue } from './nav.ts';

test('выбор языка: без перезапуска, запасные каталоги, справа налево для арабского', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', 'ru');
  await expect(html).toHaveAttribute('dir', 'ltr');

  await page.getByTestId('menu-settings').click();
  const row = page.getByTestId('locale-select');
  await expect(rowValue(row)).toHaveAttribute('data-value', 'ru');

  await pickRow(row, 'ar');
  // Языки подписаны самоназваниями.
  await expect(rowValue(row)).toHaveText('العربية');
  await expect(html).toHaveAttribute('lang', 'ar');
  await expect(html).toHaveAttribute('dir', 'rtl');
  // Перевод может быть неполным: на экране не ключи каталога, а текст.
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).not.toHaveText(/^menu\./);
  await expect(heading).not.toHaveText('');

  // Выбор переживает перезапуск.
  await page.reload();
  await expect(html).toHaveAttribute('dir', 'rtl');

  await page.getByTestId('menu-settings').click();
  await pickRow(page.getByTestId('locale-select'), 'ru');
  await expect(html).toHaveAttribute('lang', 'ru');
  await expect(html).toHaveAttribute('dir', 'ltr');
  await expect(heading).toHaveText('Карьера тренера');
});

/** Русские буквы на экране: видимый текст и подписи для чтения с экрана. */
async function russianOnScreen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      found.add(texts.currentNode.textContent ?? '');
    }
    for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
      for (const element of document.querySelectorAll(`[${name}]`)) {
        found.add(element.getAttribute(name) ?? '');
      }
    }
    return [...found].filter((text) => /[А-Яа-яЁё]/.test(text));
  });
}

/** Экраны второго уровня по разделам: цифра раздела → карточки карусели. */
const CARDS: Readonly<Record<number, readonly string[]>> = {
  1: [],
  2: [],
  3: ['team', 'players', 'development', 'contracts'],
  4: ['search', 'hub', 'scouts', 'free', 'history'],
  5: ['youth', 'scouts', 'reports'],
  6: ['objectives', 'standings', 'calendar', 'finances', 'tournaments', 'career', 'summary'],
};

test.describe('английский', () => {
  test.use({ locale: 'en-US' });

  test('на экранах карьеры нет русского текста, даты и места — по-английски', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('career.pref.tempo', 'instant'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const clean = async (where: string) => expect(await russianOnScreen(page), where).toEqual([]);
    await clean('меню');
    await page.getByRole('button', { name: 'New Career' }).click();
    await clean('выбор клуба');
    await page.getByRole('button', { name: 'Choose club' }).click();
    await clean('тренер');
    await page.getByRole('button', { name: 'Start career' }).click();
    const onboarding = page.getByTestId('onboarding');
    await expect(onboarding).toBeVisible();
    await clean('подсказка');
    await onboarding.getByRole('button', { name: 'Start' }).click();

    // Предматч, живой матч и итоги.
    await page.getByRole('button', { name: 'Go to match', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Play match', exact: true })).toBeVisible();
    await clean('предматч');
    await page.getByRole('button', { name: 'Play match', exact: true }).click();
    await expect(page.getByTestId('live')).toBeVisible();
    await clean('живой матч');
    await page.getByRole('button', { name: 'Sim to end' }).click();
    await page.getByRole('button', { name: 'Close match' }).click();
    await expect(page.getByTestId('post-continue')).toBeVisible();
    await clean('итоги матча');
    await page.getByTestId('post-continue').click();
    await expect(page.getByText(/^\d+(st|nd|rd|th) · \d+ points?$/).first()).toBeVisible();

    for (const [section, cards] of Object.entries(CARDS)) {
      await page.keyboard.press(`Digit${section}`);
      await clean(`раздел ${section}`);
      for (const card of cards) {
        await page.keyboard.press(`Digit${section}`);
        await page.getByTestId(`card-${card}`).click();
        await clean(`раздел ${section}, ${card}`);
      }
    }
  });
});
