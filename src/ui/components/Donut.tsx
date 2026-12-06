/** Кольцевая диаграмма финансов: доли частей по кругу, центр — подпись. */
import type { ReactNode } from 'react';

export interface DonutPart {
  readonly value: number;
  readonly color: string;
}

export function Donut({
  parts,
  size,
  children,
}: {
  readonly parts: readonly DonutPart[];
  readonly size: number;
  readonly children?: ReactNode;
}): React.JSX.Element {
  const positive = parts.filter((part) => part.value > 0);
  const total = positive.reduce((sum, part) => sum + part.value, 0);
  let offset = 25;
  return (
    <span className="donut" style={{ width: size, height: size }}>
      <svg viewBox="0 0 42 42" width={size} height={size} aria-hidden="true">
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--color-surface-3)" strokeWidth="5" />
        {total > 0 &&
          positive.map((part, index) => {
            const share = (part.value * 100) / total;
            const circle = (
              <circle
                key={index}
                cx="21"
                cy="21"
                r="15.9"
                fill="none"
                stroke={part.color}
                strokeWidth="5"
                strokeDasharray={`${share} ${100 - share}`}
                strokeDashoffset={offset}
              />
            );
            offset -= share;
            return circle;
          })}
      </svg>
      {children !== undefined && <span className="donut__label">{children}</span>}
    </span>
  );
}
