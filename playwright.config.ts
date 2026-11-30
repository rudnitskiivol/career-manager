/**
 * Playwright: проверка интерфейса и скриншоты для самопроверки агента.
 * Два проекта = две обязательные раскладки: 1280×800 (Steam Deck) и телефон.
 * Скриншоты не сравниваются с эталоном: рендер шрифтов отличается между ОС,
 * поэтому файлы складываются в artifacts/ и смотрятся глазами.
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 5174;
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  // Сервер прогревается один раз до воркеров: см. e2e/warmup.ts.
  globalSetup: './e2e/warmup.ts',
  outputDir: './artifacts/playwright',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  retries: 0,
  // Мир из шести стран: тесты, которые играют сезон целиком, под параллельной
  // нагрузкой не укладываются в 30 с по умолчанию.
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    // Проверки ищут элементы по русскому тексту: язык браузера закреплён, и
    // игра без выбранного языка определяет русский.
    locale: 'ru-RU',
  },
  projects: [
    {
      name: 'wide',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'narrow',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: false,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `vite --port ${PORT} --strictPort --host 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: process.env.CI === undefined,
    timeout: 120_000,
  },
});
