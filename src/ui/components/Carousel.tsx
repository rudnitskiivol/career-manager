/**
 * Карусель раздела, как в FC 26: большие карточки с живым содержимым в ряд,
 * выбор стрелками или наведением, одна пилюля «Войти: …» под выбранной и
 * точки-страницы. Нажатие на карточку (A, Enter, клик) открывает её экран.
 */
import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Pill } from './Shell.tsx';

export type CardTone = 'acc' | 'warn' | 'loss' | 'mut';

export interface CarouselCard {
  readonly id: string;
  readonly title: string;
  /** Бирюзовая подпись-статус под заголовком. */
  readonly status?: string;
  readonly tone?: CardTone;
  readonly body: ReactNode;
  /** Подпись пилюли: «Войти: таблица». */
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
  const [selected, setSelected] = useState(0);
  const [pillX, setPillX] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const card = cards[selected] ?? cards[0];

  // Пилюля стоит под выбранной карточкой: её место меряется после прокрутки ряда.
  const place = () => {
    const row = track.current;
    const item = row?.children[selected] as HTMLElement | undefined;
    if (row === null || row === undefined || item === undefined) {
      return;
    }
    const box = item.getBoundingClientRect();
    const frame = row.getBoundingClientRect();
    // Отступ считается от начала строки: справа при письме справа налево.
    setPillX(getComputedStyle(row).direction === 'rtl' ? frame.right - box.right : box.left - frame.left);
  };

  useLayoutEffect(() => {
    const row = track.current;
    const item = row?.children[selected] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    place();
    // place читает только ref и selected.
  }, [selected]);

  return (
    <section className="carousel" aria-label={label}>
      <div className="carousel__track" ref={track} onScroll={place}>
        {cards.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="ccard"
            data-selected={index === selected}
            data-primary={index === selected ? '' : undefined}
            data-testid={`card-${item.id}`}
            aria-label={item.enter}
            onFocus={() => setSelected(index)}
            onMouseEnter={() => setSelected(index)}
            onClick={item.onEnter}
          >
            <span className="ccard__title">{item.title}</span>
            {item.status !== undefined && (
              <span className="ccard__status" data-tone={item.tone ?? 'acc'}>
                {item.status}
              </span>
            )}
            <span className="ccard__body">{item.body}</span>
          </button>
        ))}
      </div>
      <div className="carousel__foot">
        {card !== undefined && (
          <span className="carousel__pill" style={{ insetInlineStart: `${Math.max(0, pillX)}px` }}>
            <Pill pad="A" onClick={card.onEnter} testId="carousel-enter">
              {card.enter}
            </Pill>
          </span>
        )}
        <span className="dots" aria-hidden="true">
          {cards.map((item, index) => (
            <i key={item.id} data-on={index === selected} />
          ))}
        </span>
      </div>
    </section>
  );
}
