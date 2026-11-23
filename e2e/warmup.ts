/**
 * Прогрев dev-сервера до старта воркеров. Холодный Vite на первом запросе
 * собирает зависимости и модули; без прогрева это платят первые тесты всех
 * воркеров разом, и под нагрузкой они выходят за таймаут.
 */
import { chromium } from '@playwright/test';
import type { FullConfig } from '@playwright/test';

export default async function warmup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (baseURL === undefined) {
    return;
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // Холодная сборка зависимостей может идти дольше стандартных 30 с навигации.
    await page.goto(baseURL, { timeout: 120_000 });
    // Кнопка меню появляется, когда весь граф модулей загружен и выполнен.
    await page.getByRole('button', { name: 'Новая карьера' }).waitFor({ timeout: 120_000 });
  } finally {
    await browser.close();
  }
}
