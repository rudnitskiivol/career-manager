/**
 * Библиотека компонентов интерфейса. Здесь нет игровых правил: только вёрстка.
 * Классы описаны в src/ui/styles/components.css.
 */
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/index.ts';

export interface ScreenHeaderProps {
  readonly title: string;
  readonly note?: string;
  readonly actions?: ReactNode;
  /** Знак перед заголовком: эмблема клуба на его экранах. */
  readonly icon?: ReactNode;
}

export function ScreenHeader({ title, note, actions, icon }: ScreenHeaderProps): React.JSX.Element {
  return (
    <header className="screen-header">
      <div className={icon === undefined ? undefined : 'screen-header__lead'}>
        {icon}
        <div>
          <h1 className="screen-header__title">{title}</h1>
          {note !== undefined && <p className="screen-header__note">{note}</p>}
        </div>
      </div>
      {actions !== undefined && <div className="screen-header__actions">{actions}</div>}
    </header>
  );
}

export interface ButtonProps {
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly variant?: 'primary' | 'secondary';
  readonly disabled?: boolean;
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled = false,
}: ButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={variant === 'primary' ? 'button button--primary' : 'button'}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export interface SectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function Section({ title, children }: SectionProps): React.JSX.Element {
  return (
    <section className="section">
      <h2 className="section__title">{title}</h2>
      {children}
    </section>
  );
}

export interface TileProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function Tile({ title, children }: TileProps): React.JSX.Element {
  return (
    <section className="tile">
      <h2 className="tile__title">{title}</h2>
      <div className="tile__body">{children}</div>
    </section>
  );
}

export interface StatProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly big?: boolean;
}

export function Stat({ label, value, big = false }: StatProps): React.JSX.Element {
  return (
    <p className={big ? 'stat stat--big' : 'stat'}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
    </p>
  );
}

export type BadgeTone = 'neutral' | 'win' | 'draw' | 'loss';

export interface BadgeProps {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
}

export function Badge({ children, tone = 'neutral' }: BadgeProps): React.JSX.Element {
  return <span className={tone === 'neutral' ? 'badge' : `badge badge--${tone}`}>{children}</span>;
}

export interface Column<T> {
  readonly key: string;
  readonly title: string;
  readonly render: (item: T, index: number) => ReactNode;
  /** Текстовые колонки выравниваются по левому краю, числовые — по правому. */
  readonly text?: boolean;
}

export interface DataTableProps<T> {
  readonly caption: string;
  readonly columns: readonly Column<T>[];
  readonly items: readonly T[];
  readonly rowKey: (item: T) => string;
  readonly highlight?: (item: T) => boolean;
  readonly emptyNote?: string;
}

export function DataTable<T>({
  caption,
  columns,
  items,
  rowKey,
  highlight,
  emptyNote,
}: DataTableProps<T>): React.JSX.Element {
  const { t } = useI18n();
  if (items.length === 0) {
    return <p className="empty">{emptyNote ?? t('common.noData')}</p>;
  }
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.text === true ? 'cell--text' : ''}>
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={rowKey(item)} data-highlight={highlight?.(item) === true}>
              {columns.map((column) => (
                <td key={column.key} className={column.text === true ? 'cell--text' : ''}>
                  {column.render(item, index)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
