/** Переключатель дивизиона: таблица и выбор клуба показывают по одному дивизиону. */
import type { Division } from '@core/index';

export interface DivisionTabsProps {
  readonly divisions: readonly Division[];
  readonly value: string;
  readonly onChange: (divisionId: string) => void;
}

export function DivisionTabs({ divisions, value, onChange }: DivisionTabsProps): React.JSX.Element | null {
  // Один дивизион переключать не на что.
  if (divisions.length < 2) {
    return null;
  }
  return (
    <div className="filters" role="group" aria-label="Дивизионы">
      {divisions.map((division) => (
        <button
          key={division.id}
          type="button"
          className="button filters__item"
          aria-pressed={division.id === value}
          onClick={() => onChange(division.id)}
        >
          {division.name}
        </button>
      ))}
    </div>
  );
}
