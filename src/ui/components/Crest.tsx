/** Эмблема клуба: SVG по процедурному стилю из ui/crest.ts. */
import { useId } from 'react';
import type { CrestPattern, CrestShape } from '../crest.ts';
import { crestStyle } from '../crest.ts';

export interface CrestProps {
  readonly club: { readonly id: string; readonly shortName: string; readonly name: string };
  /** Высота в пикселях; ширина пропорциональна. */
  readonly size?: number;
}

const OUTLINE: Record<CrestShape, string> = {
  shield: 'M3 3 H37 V24 C37 36 28 42 20 46 C12 42 3 36 3 24 Z',
  round: 'M20 3 A21 21 0 1 1 19.99 3 Z',
  diamond: 'M20 2 L38 24 L20 46 L2 24 Z',
  square: 'M8 4 H32 Q37 4 37 9 V39 Q37 44 32 44 H8 Q3 44 3 39 V9 Q3 4 8 4 Z',
};

function patternShapes(pattern: CrestPattern, color: string): React.JSX.Element | null {
  switch (pattern) {
    case 'plain':
      return null;
    case 'stripes':
      return (
        <>
          {[8, 18, 28].map((x) => (
            <rect key={x} x={x} y={0} width={5} height={48} fill={color} />
          ))}
        </>
      );
    case 'hoops':
      return (
        <>
          {[6, 18, 30, 42].map((y) => (
            <rect key={y} x={0} y={y} width={40} height={5} fill={color} />
          ))}
        </>
      );
    case 'sash':
      return <path d="M-4 10 L10 -4 L44 34 L30 48 Z" fill={color} />;
    case 'halves':
      return <rect x={20} y={0} width={20} height={48} fill={color} />;
  }
}

export function Crest({ club, size = 24 }: CrestProps): React.JSX.Element {
  const style = crestStyle(club.id, club.shortName);
  const clip = useId();
  const outline = OUTLINE[style.shape];
  return (
    <svg
      className="crest"
      viewBox="0 0 40 48"
      width={(size * 40) / 48}
      height={size}
      role="img"
      aria-label={`Эмблема ${club.name}`}
    >
      <defs>
        <clipPath id={clip}>
          <path d={outline} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x={0} y={0} width={40} height={48} fill={style.primary} />
        {patternShapes(style.pattern, style.secondary)}
        {/* Подложка под инициалы: узор не мешает читать их на любом размере. */}
        <rect x={4} y={17} width={32} height={14} rx={3} fill={style.primary} opacity={0.92} />
      </g>
      <path d={outline} fill="none" stroke="var(--color-line)" strokeWidth={1.5} />
      <text
        x={20}
        y={27.5}
        textAnchor="middle"
        fontSize={11}
        fontWeight={800}
        fontFamily="system-ui, sans-serif"
        fill={style.ink}
      >
        {style.initials}
      </text>
    </svg>
  );
}
