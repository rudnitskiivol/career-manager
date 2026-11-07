/**
 * Переключатели мира: страна, затем дивизион внутри неё. Таблица и выбор
 * клуба показывают по одному дивизиону; в мире из одной страны переключателя
 * стран нет.
 */
import type { Country, Division } from '@core/index';

export interface ChoiceTabsProps {
  /** Подпись группы для экранного диктора и тестов. */
  readonly label: string;
  readonly items: readonly { readonly id: string; readonly name: string }[];
  readonly value: string;
  readonly onChange: (id: string) => void;
}

export function ChoiceTabs({ label, items, value, onChange }: ChoiceTabsProps): React.JSX.Element | null {
  // Один вариант переключать не на что.
  if (items.length < 2) {
    return null;
  }
  return (
    <div className="filters" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="button filters__item"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
        >
          {item.name}
        </button>
      ))}
    </div>
  );
}

export interface DivisionTabsProps {
  readonly divisions: readonly Division[];
  readonly value: string;
  readonly onChange: (divisionId: string) => void;
}

export function DivisionTabs({ divisions, value, onChange }: DivisionTabsProps): React.JSX.Element | null {
  return <ChoiceTabs label="Дивизионы" items={divisions} value={value} onChange={onChange} />;
}

export interface CountryTabsProps {
  readonly countries: readonly Country[];
  readonly value: string;
  readonly onChange: (countryId: string) => void;
}

export function CountryTabs({ countries, value, onChange }: CountryTabsProps): React.JSX.Element | null {
  return <ChoiceTabs label="Страны" items={countries} value={value} onChange={onChange} />;
}
