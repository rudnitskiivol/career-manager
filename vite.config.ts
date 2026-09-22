import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const resolvePath = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react()],
  // Свой порт и запрет подмены: иначе при занятом порте Vite возьмёт соседний,
  // а Electron откроет чужой dev-сервер вместо этой игры.
  server: {
    port: 5175,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@core': resolvePath('./src/core'),
      '@ui': resolvePath('./src/ui'),
      '@platform': resolvePath('./src/platform'),
    },
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
  },
});
