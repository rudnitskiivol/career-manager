import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@ui/App';
import { initI18n } from '@ui/i18n/index';
// Шрифты интерфейса (OFL) лежат в сборке: игра работает без сети.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
// В Barlow Condensed нет кириллицы: русские буквы берутся из узкого Fira Sans Condensed.
import '@fontsource/fira-sans-condensed/cyrillic-500.css';
import '@fontsource/fira-sans-condensed/cyrillic-600.css';
import '@fontsource/fira-sans-condensed/cyrillic-700.css';
import '@fontsource/fira-sans-condensed/cyrillic-800.css';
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
