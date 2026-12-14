/**
 * Язык интерфейса: выбор в настройках применяется без перезапуска и
 * запоминается, язык без перевода работает на запасных каталогах, арабский
 * переворачивает раскладку. Остальные проверки идут на русском (см. playwright.config.ts).
 */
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
