import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const resolvePath = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@core': resolvePath('./src/core'),
      '@ui': resolvePath('./src/ui'),
      '@platform': resolvePath('./src/platform'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
    // Многие тесты играют сезоны целиком; под параллельным прогоном с миром из
    // шести стран 5 с по умолчанию не хватает.
    testTimeout: 30_000,
  },
});
