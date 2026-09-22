/**
 * Подсказка первого запуска: коротко о том, чем управляет тренер и как сыграть
 * тур. Показывается один раз — отметка о прочтении живёт в настройках.
 */
import { Button } from './index.tsx';

export interface OnboardingProps {
  readonly clubName: string;
  readonly onDone: () => void;
}

export function Onboarding({ clubName, onDone }: OnboardingProps): React.JSX.Element {
  return (
    <div className="overlay" data-testid="onboarding">
      <div className="overlay__panel" role="dialog" aria-modal="true" aria-label="С чего начать">
        <h2 className="section__title">С чего начать</h2>
        <p className="screen-header__note">{`Вы тренер клуба ${clubName}. Матчи считаются симуляцией: смотрите ленту событий, а не поле.`}</p>
        <ul className="hints">
          <li>Хаб: кнопка «Сыграть тур» двигает сезон на один матч, Пробел делает то же с клавиатуры.</li>
          <li>Состав и тренировки меняют силу линий и влияют на карточки с травмами.</li>
          <li>Трансферы работают только в открытое окно рынка, до и после сезона.</li>
          <li>Совет ставит задачу на сезон: от её выполнения зависит доверие и работа.</li>
          <li>Клавиша «?» показывает все клавиши и кнопки геймпада, «S» — настройки.</li>
        </ul>
        <div className="screen-header__actions">
          <Button variant="primary" onClick={onDone}>
            Начать
          </Button>
        </div>
      </div>
    </div>
  );
}
