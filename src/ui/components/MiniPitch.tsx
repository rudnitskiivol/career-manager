/** Мини-поле карточки «Управление командой»: разметка и точки игроков по слотам формации. */
import type { Position } from '@core/index';
import { slotPoints } from '../pitch.ts';

export function MiniPitch({ slots }: { readonly slots: readonly Position[] }): React.JSX.Element {
  const points = slotPoints(slots);
  return (
    <svg className="mini-pitch" viewBox="0 0 280 170" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        <path d="M30 8 H250 L270 162 H10 Z" />
        <path d="M20 85 H260" />
        <ellipse cx="140" cy="85" rx="26" ry="12" />
        <path d="M95 8 V30 H185 V8 M90 162 V138 H190 V162" />
      </g>
      <g className="mini-pitch__dots">
        {points.map((point, index) => {
          const y = 14 + (point.y * 142) / 100;
          // Поле в перспективе: ближе к своим воротам шире.
          const spread = 0.8 + (0.2 * point.y) / 100;
          const x = 140 + ((point.x - 50) * 2.5 * spread);
          return <circle key={index} cx={x} cy={y} r="7" />;
        })}
      </g>
    </svg>
  );
}
