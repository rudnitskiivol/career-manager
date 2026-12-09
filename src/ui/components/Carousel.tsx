/**
 * Карусель раздела: большие карточки с живым содержимым в ряд и счётчик
 * «1 / N» со стрелками над ними. Выбранная карточка приподнята, с полосой
 * акцента сверху и полосой «A Открыть» внизу. Нажатие на карточку (A, Enter,
 * клик) открывает её экран.
 */
import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.ts';

export type CardTone = 'acc' | 'warn' | 'loss' | 'mut';

export interface CarouselCard {
  readonly id: string;
  readonly title: string;
  /** Цветная подпись-статус под заголовком. */
  readonly status?: string;
  readonly tone?: CardTone;
  readonly body: ReactNode;
  /** Имя действия для диктора: «Войти: таблица». */
  readonly enter: string;
  readonly onEnter: () => void;
}

export function Carousel({
  label,
  cards,
}: {
  readonly label: string;
  readonly cards: readonly CarouselCard[];
}): React.JSX.Element {
  const { t } = useI18n();
  const [selected, setSelected] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const index = Math.min(selected, cards.length - 1);

  useLayoutEffect(() => {
    const item = track.current?.children[index] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index]);

  // Стрелки счётчика двигают выбор и фокус: A и Enter сразу открывают карточку.
  const step = (delta: number) => {
    const next = Math.max(0, Math.min(cards.length - 1, index + delta));
    setSelected(next);
    (track.current?.children[next] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };

  return (
    <section className="carousel" aria-label={label}>
      <div className="carousel__head">
        <div className="carousel__name" aria-hidden="true">
          <span className="lbl">{t('shell.section')}</span>
          <span className="carousel__title">{label}</span>
        </div>
        {cards.length > 1 && (
          <div className="carousel__counter">
            <button
              type="button"
              className="arr"
              tabIndex={-1}
              aria-label={t('shell.prevCard')}
              disabled={index === 0}
              onClick={() => step(-1)}
            >
              ◄
            </button>
            <span className="carousel__count" data-testid="carousel-count">
              {t('shell.counter', { index: index + 1, total: cards.length })}
            </span>
            <button
              type="button"
              className="arr"
              tabIndex={-1}
              aria-label={t('shell.nextCard')}
              disabled={index === cards.length - 1}
              onClick={() => step(1)}
            >
              ►
            </button>
          </div>
        )}
      </div>
      <div className="carousel__track" ref={track}>
        {cards.map((item, position) => {
          const on = position === index;
          return (
            <button
              key={item.id}
              type="button"
              className="ccard"
              data-selected={on}
              data-primary={on ? '' : undefined}
              data-testid={`card-${item.id}`}
              aria-label={item.enter}
              onFocus={() => setSelected(position)}
              onMouseEnter={() => setSelected(position)}
              onClick={item.onEnter}
            >
              <span className="ccard__title">{item.title}</span>
              {item.status !== undefined && (
                <span className="ccard__status" data-tone={item.tone ?? 'acc'}>
                  {item.status}
                </span>
              )}
              <span className="ccard__body">{item.body}</span>
              <span className="ccard__open" data-testid={on ? 'carousel-open' : undefined}>
                {on && (
                  <>
                    <span className="ccard__key" aria-hidden="true">
                      A
                    </span>
                    {t('shell.open')}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
