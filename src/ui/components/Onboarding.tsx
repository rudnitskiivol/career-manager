/**
 * Подсказка первого запуска: коротко о том, чем управляет тренер, как идёт
 * время и где пауза. Показывается один раз — отметка о прочтении живёт в настройках.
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
          <li>«Продолжить» двигает время по дням до ближайшего события: письма, дедлайна рынка или дня матча. Пробел на клавиатуре, X на геймпаде.</li>
          <li>В день матча хаб показывает предматч: выйдите на матч и ведите его по минутам или выберите быструю симуляцию.</li>
          <li>Почта копит события сезона. Предложения клубов, просьбы игроков и пресса ждут ответа и останавливают время.</li>
          <li>Состав и тренировки меняют силу линий, мораль игроков — их игру. Трансферы работают в открытое окно рынка.</li>
          <li>Совет ставит задачу на сезон: от её выполнения зависят доверие и работа.</li>
          <li>Esc или Menu на геймпаде открывает паузу: сохранения, настройки, выход в меню. Клавиша «?» показывает все клавиши и кнопки.</li>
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
