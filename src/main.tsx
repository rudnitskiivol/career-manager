import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@ui/App';
import { initI18n } from '@ui/i18n/index';
import './ui/styles/global.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Не найден контейнер #root');
}

// Каталог активного языка загружается до первой отрисовки: ключи на экране не мелькают.
void initI18n().then(() => {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
